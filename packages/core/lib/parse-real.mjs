/**
 * A+ 方案：真实施工图解析（针对多图分区的施工图纸实测后新增）
 *
 * 真实施工图与示例图纸的差异（全部来自本次实测，见 diagnostics.issues）：
 *  1. 一张 DWG 里并排多张图纸（原始尺寸 / 平面布置 / 墙体拆除 / 插座 / 弱电 / 灯位…）
 *  2. 同一列上下两排是同一户型的两个版本，必须择一，否则面积翻倍
 *  3. 房间轮廓不是闭合多段线，而是墙体线段围合；HATCH 是整屋地面填充，不是逐房间
 *  4. 门洞处墙线中断，直接填充会泄漏到全屋
 *  5. 客餐厅 / 厨房 / 阳台等本就是开放连通空间，不能当成泄漏
 *  6. 房间名会重名（两个卫生间），图层命名不规范（含错别字），坐标带大偏移
 *
 * 做法：图名分区 → 选目标图与排 → 墙线栅格化 → 房间名种子 flood fill → 连通域分组
 *      → 独立房间取实测面积；开放连通组取实测总面积，组内按类型权重分配并标 low。
 * 仍是房间级估算口径：不出施工图、不做像素级识别、不追求精确点位。
 */
import { r2, guessType, NOT_ROOM_RE } from './core.mjs';
import { readEntities, layerOf, get, txtOf, UNIT_DIVISOR } from './parse-dxf.mjs';

const TITLE_RE = /^(.{2,10}图)$/;
const TITLE_BLOCK = /图例|图列|图框|图签|图纸/;
const DEFAULT_WALL_LAYERS = ['1', '墙体', 'WALL', '墙'];
/** 开放连通组内的面积权重（仅用于组内分配，组总面积是实测值） */
const GROUP_WEIGHT = { living: 0.34, kitchen: 0.14, balcony: 0.12, entry: 0.08, bath: 0.08, storage: 0.06, bedroom: 0.2, study: 0.12, unknown: 0.1 };

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];

function segsOf(e) {
  const out = [];
  if (e.type === 'LINE') {
    const x1 = Number(get(e, 10)), y1 = Number(get(e, 20)), x2 = Number(get(e, 11)), y2 = Number(get(e, 21));
    if ([x1, y1, x2, y2].every(Number.isFinite)) out.push([x1, y1, x2, y2]);
  } else if (e.type === 'LWPOLYLINE') {
    const xs = e.g.filter((q) => q[0] === 10).map((q) => Number(q[1]));
    const ys = e.g.filter((q) => q[0] === 20).map((q) => Number(q[1]));
    const closed = (Number(get(e, 70) || 0) & 1) === 1;
    for (let i = 0; i + 1 < xs.length; i++) out.push([xs[i], ys[i], xs[i + 1], ys[i + 1]]);
    if (closed && xs.length > 2) out.push([xs[xs.length - 1], ys[ys.length - 1], xs[0], ys[0]]);
  }
  return out;
}

export function parseRealPlan(text, meta = {}) {
  const cell = meta.cell ?? 50;
  const ext = meta.ext ?? 500;
  const cap = meta.cap ?? 300;
  const wallLayers = meta.wallLayers ?? DEFAULT_WALL_LAYERS;
  const issues = [];
  const add = (severity, title, detail, fix) => issues.push({ severity, title, detail, fix });

  const { ents, insunits, acadver, codepage } = readEntities(text);
  const divisor = UNIT_DIVISOR[insunits] ?? 1e6;
  const unitName = ({ 1: 'inch', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' })[insunits] ?? 'mm(假定)';

  /* ── 1. 图名分区 ── */
  // 图框级图名与图例区标题（强电图 / 弱电图 / 照明图…）都叫「XX图」，靠图层区分：
  // 实测图名在图层 0，图例标题在「文字尺寸标注」，后者必须排除，否则分区数虚高
  const titleTexts = ents.filter((e) => (e.type === 'TEXT' || e.type === 'MTEXT') && TITLE_RE.test(txtOf(e)) && !TITLE_BLOCK.test(txtOf(e)) && !/标注|文字/.test(layerOf(e)))
    .map((e) => ({ t: txtOf(e), x: Number(get(e, 10)), y: Number(get(e, 20)), layer: layerOf(e) }))
    .filter((t) => Number.isFinite(t.x) && Number.isFinite(t.y));

  const ysSorted = [...new Set(titleTexts.map((t) => Math.round(t.y)))].sort((a, b) => a - b);
  const rowSplits = [];
  for (let i = 1; i < ysSorted.length; i++) if (ysSorted[i] - ysSorted[i - 1] > 10000) rowSplits.push((ysSorted[i] + ysSorted[i - 1]) / 2);
  const rowOf = (y) => rowSplits.filter((s) => y < s).length; // 0 = upper（y 大）

  const sheetsByRow = new Map();
  for (const t of titleTexts) {
    const row = rowOf(t.y);
    const m = sheetsByRow.get(row) ?? new Map();
    if (!m.has(t.t) || t.x < m.get(t.t).x) m.set(t.t, t);
    sheetsByRow.set(row, m);
  }
  const rowsInfo = [...sheetsByRow.entries()].map(([row, m]) => ({
    row, name: row === 0 ? 'upper' : `lower${row}`,
    sheets: [...m.values()].sort((a, b) => a.x - b.x).map((s) => ({ name: s.t, x: s.x, y: s.y }))
  })).sort((a, b) => a.row - b.row);

  if (rowsInfo.length > 1) add('high', '一张图纸里有上下多排', `检测到 ${rowsInfo.length} 排图名（${rowsInfo.map((r) => r.name).join(' / ')}），内容为同一户型的不同版本`, '解析时必须指定「排」，否则面积与设备翻倍；已默认取 upper 并在结果里标注');
  if (rowsInfo[0] && rowsInfo[0].sheets.length > 1) add('high', '一张 DWG 并排多张图纸', `共 ${rowsInfo[0].sheets.length} 张：${rowsInfo[0].sheets.map((s) => s.name).join('、')}`, '按图名分区后只取目标图（默认「平面布置图」）；插座 / 弱电 / 灯位图留作点位增强，本轮未用');

  /* ── 2. 选目标图 + 排 ── */
  const wantSheet = meta.sheet || '平面布置图';
  let rowInfo = rowsInfo.find((r) => r.sheets.some((s) => s.name === wantSheet)) ?? rowsInfo[0];
  if (!rowInfo) {
    add('blocker', '找不到图名', 'DXF 中没有可识别的图名文字，无法分区', '需人工指定分析区域，或让设计师补图名');
    return { kind: 'PlanGeometry', rooms: [], walls: [], summary: { roomCount: 0, knownCount: 0, unknownCount: 0, totalAreaM2: 0, highConfidence: 0, lowConfidence: 0 }, assumptions: [], fallback: 'template-B', diagnostics: { route: 'A+ · 真实施工图解析', issues } };
  }
  const rowName = rowInfo.name;
  const sheets = rowInfo.sheets;
  const idx = Math.max(0, sheets.findIndex((s) => s.name === wantSheet));
  const gap = sheets.length > 1 ? (sheets[1].x - sheets[0].x) : 28793;
  const x0 = idx === 0 ? sheets[0].x - gap / 2 : (sheets[idx - 1].x + sheets[idx].x) / 2;
  const x1 = idx === sheets.length - 1 ? sheets[idx].x + gap / 2 : (sheets[idx].x + sheets[idx + 1].x) / 2;
  const rowSplitY = rowSplits.length ? (rowName === 'upper' ? Math.max(...rowSplits) : Math.min(...rowSplits)) : null;
  const inRow = (y) => rowSplitY === null ? true : (rowName === 'upper' ? y > rowSplitY : y < rowSplitY);
  const targetSheet = sheets[idx].name;

  /* ── 3. 房间名种子 ── */
  const ROOM_RE = /玄关|门厅|入户|过道|走廊|客厅|客餐厅|起居室|餐厅|厨房|主卧|次卧|儿童房|老人房|卧室|书房|工作室|卫生间|浴室|洗手间|厕所|盥洗|阳台|露台|储物|衣帽|储藏/;
  let seeds = ents.filter((e) => (e.type === 'TEXT' || e.type === 'MTEXT') && ROOM_RE.test(txtOf(e)))
    .map((e) => ({ t: txtOf(e), x: Number(get(e, 10)), y: Number(get(e, 20)) }))
    .filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y) && s.x >= x0 && s.x <= x1 && inRow(s.y) && !NOT_ROOM_RE.test(s.t));
  if (!seeds.length) {
    add('blocker', '目标图内没有房间名', `「${targetSheet} / ${rowName}」范围内未找到房间名文字`, '换一张图，或让设计师补房间名标注');
    return { kind: 'PlanGeometry', rooms: [], walls: [], summary: { roomCount: 0, knownCount: 0, unknownCount: 0, totalAreaM2: 0, highConfidence: 0, lowConfidence: 0 }, assumptions: [], fallback: 'template-B', diagnostics: { route: 'A+ · 真实施工图解析', target: { sheet: targetSheet, row: rowName }, issues } };
  }

  /* ── 4. 墙线 ── */
  const allSegs = [];
  ents.forEach((e) => {
    if (!wallLayers.includes(layerOf(e))) return;
    allSegs.push(...segsOf(e));
  });
  const wallSegs = allSegs.filter((s) => Math.max(s[0], s[2]) >= x0 && Math.min(s[0], s[2]) <= x1 &&
    (inRow(s[1]) || inRow(s[3]) || inRow((s[1] + s[3]) / 2)));
  if (!wallSegs.length) add('blocker', '找不到墙线', `图层白名单 ${wallLayers.join(' / ')} 在目标图内没有线段`, '调整 wallLayers 白名单，或展开块参照（INSERT）里的墙');

  const sx0 = Math.min(...seeds.map((s) => s.x)), sx1 = Math.max(...seeds.map((s) => s.x));
  const sy0 = Math.min(...seeds.map((s) => s.y)), sy1 = Math.max(...seeds.map((s) => s.y));
  const minX = Math.min(Math.min(...wallSegs.map((s) => Math.min(s[0], s[2]))), sx0) - 1500;
  const maxX = Math.max(Math.max(...wallSegs.map((s) => Math.max(s[0], s[2]))), sx1) + 1500;
  const minY = Math.min(Math.min(...wallSegs.map((s) => Math.min(s[1], s[3]))), sy0) - 1500;
  const maxY = Math.max(Math.max(...wallSegs.map((s) => Math.max(s[1], s[3]))), sy1) + 1500;

  /* ── 5. 栅格化 ── */
  const W = Math.ceil((maxX - minX) / cell), H = Math.ceil((maxY - minY) / cell);
  const grid = new Uint8Array(W * H);
  const plot = (x, y) => { const cx = Math.floor((x - minX) / cell), cy = Math.floor((y - minY) / cell); if (cx >= 0 && cx < W && cy >= 0 && cy < H) grid[cy * W + cx] = 1; };
  for (const [x1_, y1_, x2_, y2_] of wallSegs) {
    let ax = x1_, ay = y1_, bx = x2_, by = y2_;
    const L0 = Math.hypot(bx - ax, by - ay);
    if (ext > 0 && L0 > 1) { const ux = (bx - ax) / L0, uy = (by - ay) / L0; ax -= ux * ext; ay -= uy * ext; bx += ux * ext; by += uy * ext; }
    const L = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(L / (cell * 0.5)));
    for (let i = 0; i <= steps; i++) { const t = i / steps; plot(ax + (bx - ax) * t, ay + (by - ay) * t); }
  }

  /* ── 6. flood fill ── */
  function flood(px, py) {
    const cx = Math.floor((px - minX) / cell), cy = Math.floor((py - minY) / cell);
    if (cx < 0 || cx >= W || cy < 0 || cy >= H) return { bad: '种子越界' };
    if (grid[cy * W + cx] === 1) return { bad: '种子落在墙线上' };
    const seen = new Uint8Array(W * H);
    const stack = [cy * W + cx];
    seen[cy * W + cx] = 1;
    let n = 0, bx0 = cx, bx1 = cx, by0 = cy, by1 = cy, border = false;
    const capCells = cap / (cell * cell / 1e6);
    while (stack.length) {
      const i = stack.pop(); n++;
      const x = i % W, y = (i - x) / W;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
      if (n > capCells) return { bad: `超过上限 ${cap} m²` };
      for (const q of [i - 1, i + 1, i - W, i + W]) {
        if (q < 0 || q >= W * H) continue;
        if (Math.abs((q % W) - x) > 1) continue;
        if (seen[q] || grid[q] === 1) continue;
        seen[q] = 1; stack.push(q);
      }
    }
    return {
      areaM2: (n * cell * cell) / 1e6, border, seen,
      bbox: [minX + bx0 * cell, minY + by0 * cell, minX + (bx1 + 1) * cell, minY + (by1 + 1) * cell],
      key: `${bx0},${by0},${bx1},${by1},${n}`
    };
  }

  const seedRes = seeds.map((s) => ({ ...s, f: flood(s.x, s.y) }));
  const good = seedRes.filter((s) => s.f && s.f.areaM2);
  const bad = seedRes.filter((s) => !s.f || s.f.bad);
  if (bad.length) add('medium', '部分房间名取不到面积', bad.map((b) => `${b.t}(${b.f?.bad || '异常'})`).join('、'), '这些空间按未知处理，不参与估算；需人工框选或确认');

  /* ── 6b. 真实室内轮廓 ──
   * 把各 flood 区域的格子合并成整屋室内位图，并记录每个格子属于哪个连通区域。
   * 这是墙线围合出来的真实户型形状，专供 3D 建模；不参与面积 / 报价口径，
   * 也不替换 rooms[].polygon（那个仍只用于点位归属，改它会动到既有验收基线）。
   */
  const inside = new Uint8Array(W * H);
  const regionOf = new Int16Array(W * H).fill(-1);
  const uniqRegions = new Map();
  for (const s of good) if (!uniqRegions.has(s.f.key)) uniqRegions.set(s.f.key, s.f.seen);
  const regionSeeds = [];
  let ri = 0;
  for (const [key, seen] of uniqRegions) {
    regionSeeds.push(good.filter((s) => s.f.key === key).map((s) => ({ x: s.x, y: s.y, t: s.t })));
    for (let i = 0; i < seen.length; i++) if (seen[i]) { inside[i] = 1; regionOf[i] = ri; }
    ri++;
  }
  const spans = [];
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      const reg = regionOf[y * W + x];
      if (reg < 0) { x++; continue; }
      const x0 = x;
      while (x < W && regionOf[y * W + x] === reg) x++;
      spans.push([y, x0, x - 1, reg]);
    }
  }
  const footprint = {
    origin: [minX, minY], cell, W, H, spans,
    source: '墙线栅格 flood fill 合并区域（真实室内轮廓，非面积反推矩形）'
  };

  /* ── 7. 连通域分组 ── */
  const groups = new Map();
  good.forEach((s) => { const k = s.f.key; (groups.get(k) ?? groups.set(k, []).get(k)).push(s); });
  const groupList = [...groups.entries()].map(([key, members], i) => ({
    id: 'g' + (i + 1), key, areaM2: r2(members[0].f.areaM2), border: members[0].f.border,
    bbox: members[0].f.bbox, members
  }));
  const openGroups = groupList.filter((g) => g.members.length > 1);
  if (openGroups.length) {
    add('high', '开放连通空间', openGroups.map((g) => `${g.members.map((m) => m.t).join('+')}（合计 ${g.areaM2} m²）`).join('；'), '这些空间之间没有隔断门，flood fill 会连成一片。组总面积是实测值；组内各空间面积按类型权重分配，标 low 并请客户确认');
  }
  if (groupList.some((g) => g.border)) add('high', '有填充区域触及分析边界', '可能真实泄漏到图外，或墙线缺失', '已按 low 处理并提示人工复核；必要时展开块参照里的墙线');

  /* ── 8. 房间列表 ── */
  const rooms = [];
  const nameCount = {};
  seeds.forEach((s) => { nameCount[s.t] = (nameCount[s.t] || 0) + 1; });
  const dupNames = Object.entries(nameCount).filter(([, n]) => n > 1).map(([k]) => k);
  if (dupNames.length) add('medium', '房间名重名', `同名空间：${dupNames.join('、')}`, '按位置加序号区分（如 卫生间① / ②），避免清单与估算里无法区分');

  const dupIdx = {};
  for (const g of groupList) {
    const isOpen = g.members.length > 1;
    if (!isOpen) {
      const m = g.members[0];
      const base = m.t;
      const name = nameCount[base] > 1 ? base + CIRCLED[(dupIdx[base] = (dupIdx[base] ?? -1) + 1)] : base;
      const type = guessType(base);
      const conf = g.areaM2 >= 1.5 && g.areaM2 <= 45 ? 'high' : 'medium';
      rooms.push({
        id: rooms.length + 1, name, type, areaM2: r2(g.areaM2), group: null, fromGroup: false,
        seed: [m.x, m.y], // 房间名文字在图纸上的真实位置，供 3D 户型标注 / 区域归属
        polygon: [[g.bbox[0], g.bbox[1]], [g.bbox[2], g.bbox[1]], [g.bbox[2], g.bbox[3]], [g.bbox[0], g.bbox[3]]],
        layer: 'FLOOD', closed: true, confidence: conf,
        warnings: g.border ? ['填充区域触及分析边界，面积可能偏大，需人工复核'] : (conf === 'medium' ? ['面积超出常见房间区间，请确认'] : []),
        source: `墙线栅格 flood fill（${cell} mm 网格，端点延伸 ${ext} mm）`
      });
      continue;
    }
    // 开放组：按类型权重分配
    const weights = g.members.map((m) => GROUP_WEIGHT[guessType(m.t)] ?? 0.1);
    const sumW = weights.reduce((a, b) => a + b, 0);
    g.members.forEach((m, i) => {
      const base = m.t;
      const name = nameCount[base] > 1 ? base + CIRCLED[(dupIdx[base] = (dupIdx[base] ?? -1) + 1)] : base;
      const area = r2(g.areaM2 * weights[i] / sumW);
      const cx = m.x, cy = m.y, half = Math.sqrt(area * 1e6) / 2;
      rooms.push({
        id: rooms.length + 1, name, type: guessType(base), areaM2: area, group: g.id, fromGroup: true,
        seed: [m.x, m.y],
        polygon: [[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half]],
        layer: 'FLOOD-GROUP', closed: true, confidence: 'low',
        warnings: [`开放连通组 ${g.id}（${g.members.map((x) => x.t).join('+')}）实测合计 ${g.areaM2} m²；本空间面积按类型权重 ${(weights[i] / sumW * 100).toFixed(0)}% 分配，需客户确认`],
        source: '连通组权重分配（非实测边界）'
      });
    });
  }
  // 取不到面积的种子 → 未知房间
  bad.forEach((b, i) => {
    rooms.push({
      id: rooms.length + 1, name: b.t, type: 'unknown', areaM2: 0, group: null,
      seed: [b.x, b.y],
      polygon: null, layer: 'SEED-FAIL', closed: false, confidence: 'low',
      warnings: [b.f?.bad || '取不到面积'], source: '种子点 flood fill 失败'
    });
  });

  /* ── 8b. 把真实轮廓按房间名就近切分，输出 3D 可绘制段 ──
   * 只在同一个 flood 连通区域内部按「离哪个房间名文字最近」分配格子，
   * 避免隔着墙把邻居房间的面积抢过来。段格式 [行, 起始列, 结束列, roomId]。
   * 分界是按房间名就近切出的示意线，不是图纸上的真实隔墙，必须如实标注。
   */
  const roomAt = (x, y) => rooms.find((r) => r.seed && Math.abs(r.seed[0] - x) < 1 && Math.abs(r.seed[1] - y) < 1);
  footprint.segs = [];
  for (const [y, xa, xb, reg] of spans) {
    const pts = (regionSeeds[reg] || [])
      .map((s) => ({ id: roomAt(s.x, s.y)?.id, x: s.x, y: s.y }))
      .filter((p) => p.id != null);
    if (!pts.length) continue;
    let cur = null, start = xa;
    for (let x = xa; x <= xb; x++) {
      const px = minX + (x + .5) * cell, py = minY + (y + .5) * cell;
      let best = null, bd = Infinity;
      for (const p of pts) {
        const d = (px - p.x) ** 2 + (py - p.y) ** 2;
        if (d < bd) { bd = d; best = p.id; }
      }
      if (best !== cur) {
        if (cur != null) footprint.segs.push([y, start, x - 1, cur]);
        start = x; cur = best;
      }
    }
    if (cur != null) footprint.segs.push([y, start, xb, cur]);
  }
  footprint.segCount = footprint.segs.length;
  // 3D 专用墙线：只按「目标图 + 目标排」过滤，不再按地板栅格覆盖裁。
  // 原做法要求墙线两端都落在 flood 室内格子里，会把贴着轮廓边界的外墙整条裁掉。
  // 地板真实包围盒：墙线必须贴着房子，不能是同排里另一张图纸的墙
  const fminX = Math.min(...footprint.segs.map((s) => s[1])), fmaxX = Math.max(...footprint.segs.map((s) => s[2]));
  const fminY = Math.min(...footprint.segs.map((s) => s[0])), fmaxY = Math.max(...footprint.segs.map((s) => s[0]));
  const pad = 2000; // 2 m 容差：贴边外墙保留，远处其它图纸的墙挡掉
  const nearHouse = (x, y) => x >= minX + fminX * cell - pad && x <= minX + (fmaxX + 1) * cell + pad
    && y >= minY + fminY * cell - pad && y <= minY + (fmaxY + 1) * cell + pad;
  const wallInSheet = (s) => {
    if (s[0] < x0 || s[2] > x1) return false; // 越出目标图 x 分区
    if (rowSplitY !== null) {                  // 整条墙在目标排内
      if (rowName === 'upper' ? !(s[1] > rowSplitY && s[3] > rowSplitY) : !(s[1] < rowSplitY && s[3] < rowSplitY)) return false;
    }
    // 按墙的中点判断：外墙中点在房子轮廓上或边上，远处其它图纸的墙中点在外
    return nearHouse((s[0] + s[2]) / 2, (s[1] + s[3]) / 2);
  };
  footprint.walls = wallSegs.filter(wallInSheet).map((s) => [s[0], s[1], s[2], s[3]]);
  footprint.wallsNote = `墙线按目标图「${targetSheet}/${rowName}」范围过滤（x [${Math.round(x0)},${Math.round(x1)}]），保留贴边外墙；另一排 / 其它分区的墙在源头挡掉`;
  footprint.splitNote = '房间分区按同一连通区域内离房间名文字最近切分；分界为示意，不是图纸隔墙';

  /* ── 9. 重复户型检测（对比另一排）── */
  let duplicate = null;
  const otherRow = rowsInfo.find((r) => r.name !== rowName);
  if (otherRow) {
    const oSeeds = ents.filter((e) => (e.type === 'TEXT' || e.type === 'MTEXT') && ROOM_RE.test(txtOf(e)))
      .map((e) => ({ t: txtOf(e), x: Number(get(e, 10)), y: Number(get(e, 20)) }))
      .filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y) && s.x >= x0 && s.x <= x1 && !NOT_ROOM_RE.test(s.t) &&
        (rowName === 'upper' ? s.y < Math.max(...rowSplits) : s.y > Math.min(...rowSplits)));
    const sameNames = oSeeds.length === seeds.length && oSeeds.every((s) => seeds.some((t) => t.t === s.t));
    duplicate = { otherRow: otherRow.name, otherSeedCount: oSeeds.length, sameNames, note: sameNames ? '两排房间名完全一致，判定为同一户型的两个版本，已只取一排' : '两排房间名不一致，可能是不同方案，需人工确认用哪一版' };
  }

  /* ── 10. 机会点（本轮未用）── */
  const opportunities = [
    { title: '插座 / 弱电 / 灯位布置图可做点位级增强', detail: '同文件内含「插座布置图」「弱电布置图」「灯位控制图」，可给出开关、面板、网关的实际点位与回路数，取代纯面积估算', why: '本轮定位是轻量估算；点位级会显著提高精度但增加解析与复核成本，建议作为 P2 可选增强' },
    { title: '903 个 DIMENSION 可校验开间进深', detail: '尺寸标注能交叉验证 flood fill 得到的房间宽高', why: '可作为面积置信度的自动交叉校验，成本低，建议下轮接入' },
    { title: '门块 / 门弧可定位门窗', detail: '门弧半径集中在 900–1200 mm，INSERT 含 90 个块参照，可用于窗帘电机与门锁点位', why: '需要解析块定义与变换矩阵，本轮未展开' }
  ];

  if (codepage && /936|GBK/i.test(codepage)) add('low', '图纸代码页为 ANSI_936', `DXF 声明 $DWGCODEPAGE=${codepage}`, '中文在部分工具里会乱码；本次读取正常，已做 UTF-8 / GBK 自动识别');

  const known = rooms.filter((r) => r.type !== 'unknown');
  return {
    kind: 'PlanGeometry', title: `${meta.title || meta.file || '图纸'} · ${targetSheet}`,
    source: { file: meta.file, encoding: meta.encoding, acadver, insunits, unit: unitName, areaDivisor: divisor, route: 'A+ · 真实施工图解析（墙线栅格 flood fill）' },
    rooms, walls: wallSegs.map((s) => ({ from: [s[0], s[1]], to: [s[2], s[3]], layer: wallLayers[0] })),
    footprint,
    summary: {
      roomCount: rooms.length, knownCount: known.length, unknownCount: rooms.length - known.length,
      totalAreaM2: r2(rooms.reduce((s, r) => s + r.areaM2, 0)),
      highConfidence: rooms.filter((r) => r.confidence === 'high').length,
      lowConfidence: rooms.filter((r) => r.confidence === 'low').length
    },
    assumptions: [
      `房间面积来自墙线栅格 flood fill（网格 ${cell} mm，墙线端点延伸 ${ext} mm 以封门洞），不是施工图面积`,
      `墙线图层白名单：${wallLayers.join(' / ')}；家具、填充、标注图层不参与`,
      '开放连通空间（无隔断门）按组实测总面积 + 组内类型权重分配，标 low 并需客户确认',
      '储物 / 衣帽间计入面积但不配设备；取不到面积的空间按未知处理，不猜测',
      '只做房间级估算：不出施工图、不做像素级识别、不追求精确点位'
    ],
    fallback: null,
    diagnostics: {
      route: 'A+ · 真实施工图解析',
      sheets: sheets.map((s) => ({ name: s.name, x: s.x, y: s.y })),
      rows: rowsInfo.map((r) => ({ name: r.name, sheetCount: r.sheets.length })),
      target: { sheet: targetSheet, row: rowName, xRange: [Math.round(x0), Math.round(x1)] },
      wallLayers, wallSegCount: wallSegs.length,
      grid: { cell, ext, cap, W, H, cells: W * H, footprintSpans: spans.length },
      groups: groupList.map((g) => ({ id: g.id, areaM2: g.areaM2, kind: g.members.length > 1 ? 'open' : 'room', members: g.members.map((m) => m.t), border: g.border })),
      seeds: { total: seeds.length, ok: good.length, failed: bad.map((b) => ({ name: b.t, reason: b.f?.bad || '异常' })) },
      duplicate, issues, opportunities
    }
  };
}
