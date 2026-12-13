/**
 * 逐房间灯光设计 + 3D 效果呈现
 *
 * 数据来源分层（诚实边界，不许混着说）：
 *   【图纸实测】房间边界/面积、灯具点位、灯带线段、开关编号 —— 从 DWG 转换后的 DXF 实体提取
 *   【规则设计】窗帘套数、空调机位、灯具角色、色温亮度、场景联动 —— 按房间类型规则给出，非图纸实测
 *   【客户需求】预算档位、色温偏好、关注人群、不要窗帘电机 —— 只作用于规则设计层，不改动任何图纸实测数据
 *   【示意】光束/光斑/辉光是视觉效果，不是光度学计算
 *
 * 零依赖；不参与报价计算，不改动 Solution。
 * 页面与 Node 端共用同一份渲染函数（函数体注入），避免两套实现漂移。
 */
import { readEntities, txtOf, layerOf, get, xyOf } from './parse-dxf.mjs';

export const SCENE_DEFS = [
  { id: 'home', name: '归家模式', desc: '玄关渐亮、主灯暖白、窗帘打开、空调回舒适温度',
    st: { main: .9, down: .55, strip: .7, cct: 3000, curtain: 1, ac: '制冷 26℃', night: 0 } },
  { id: 'guest', name: '会客模式', desc: '客厅明亮、筒灯全开、灯带提亮、窗帘全开',
    st: { main: 1, down: .9, strip: .9, cct: 4000, curtain: 1, ac: '制冷 25℃', night: 0 } },
  { id: 'movie', name: '观影模式', desc: '主灯调暗、筒灯关闭、灯带留氛围、窗帘闭合',
    st: { main: .12, down: 0, strip: .35, cct: 2700, curtain: 0, ac: '制冷 26℃', night: 0 } },
  { id: 'sleep', name: '睡眠模式', desc: '主灯关闭、仅留夜灯、窗帘闭合、空调转睡眠',
    st: { main: 0, down: 0, strip: .04, cct: 2200, curtain: 0, ac: '睡眠 27℃', night: .12 } },
  { id: 'night', name: '起夜模式', desc: '低亮度路径照明，不刺眼、不惊醒',
    st: { main: 0, down: 0, strip: .12, cct: 2200, curtain: 0, ac: '待机', night: .38 } },
  { id: 'away', name: '离家模式', desc: '全屋灯光关闭、窗帘闭合、空调关闭、安防布防',
    st: { main: 0, down: 0, strip: 0, cct: 0, curtain: 0, ac: '关闭', night: 0 } }
];

/** 客户需求选项：只驱动规则设计层，不碰图纸实测 */
export const DEMAND_DEFS = {
  tier: [
    { id: 'economy', name: '经济档', desc: '只保留基本照明，减配辅助灯与窗帘电机' },
    { id: 'standard', name: '标准档', desc: '按房间规则配主灯、辅助灯、窗帘与空调' },
    { id: 'premium', name: '高配档', desc: '增补氛围筒灯与灯带，公共区多一层层次光' }
  ],
  tone: [
    { id: 'warm', name: '暖光 3000K 偏暖', desc: '起居放松，夜间不刺眼' },
    { id: 'neutral', name: '中性 3500K', desc: '会客与家务看得更清楚' },
    { id: 'cool', name: '偏冷 4200K', desc: '书房、厨房更提神' }
  ],
  focus: [
    { id: 'none', name: '没有特别偏好', desc: '按常规六场景' },
    { id: 'elderly', name: '家有老人 / 常起夜', desc: '加地脚夜灯、提高起夜路径亮度、夜间压低色温' },
    { id: 'child', name: '家有小孩', desc: '主灯降眩光、睡眠留微弱夜灯' },
    { id: 'movie', name: '常看电影 / 投影', desc: '观影更暗、灯带留氛围' },
    { id: 'sleep', name: '重视睡眠', desc: '睡眠更暗更暖、归家渐亮' }
  ]
};

const SHEET_NAMES = ['平面布置图', '顶面布置图', '插座布置图', '弱电布置图', '灯位控制图'];
const UPPER_Y = -3420000; // 上排图纸内容与下排的分界（本图纸实测）

const r2 = (n) => Math.round(n * 100) / 100;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

/** 需求归一化：未知取值一律回落到默认，不让脏参数改变设计 */
export function normalizeDemand(raw = {}) {
  const pick = (k, def) => (DEMAND_DEFS[k] || []).some((x) => x.id === raw[k]) ? raw[k] : def;
  return {
    tier: pick('tier', 'standard'),
    tone: pick('tone', 'warm'),
    focus: pick('focus', 'none'),
    noCurtain: !!raw.noCurtain
  };
}

function sheetRange(sheets, name) {
  const i = sheets.findIndex((s) => s.name === name);
  if (i < 0) return null;
  const gapL = i > 0 ? (sheets[i].x - sheets[i - 1].x) / 2 : 14396;
  const gapR = i < sheets.length - 1 ? (sheets[i + 1].x - sheets[i].x) / 2 : 14396;
  return { x: sheets[i].x, y: sheets[i].y, x0: sheets[i].x - gapL, x1: sheets[i].x + gapR };
}

/** 从 DXF 文本提取图纸实测的灯具 / 灯带 / 开关点位，平移到平面布置图坐标系 */
export function extractDesign(text, diagnostics) {
  const { ents } = readEntities(text);
  const sheets = (diagnostics?.sheets || []).filter((s) => s.y > UPPER_Y);
  const ref = sheetRange(sheets, '平面布置图');
  // 同一套灯位设计会同时画在「顶面布置图」和「灯位控制图」里，两张都扫、按平移后坐标去重
  const views = ['顶面布置图', '灯位控制图'].map((n) => sheetRange(sheets, n)).filter(Boolean);
  if (!ref || !views.length) return { ok: false, note: '找不到平面布置图 / 顶面布置图 / 灯位控制图的图名分区' };
  const viewsWithDx = views.map((v) => ({ ...v, dx: v.x - ref.x }));
  const inView = (p, v) => p && p[0] >= v.x0 && p[0] <= v.x1 && p[1] > UPPER_Y;
  const shift = (p, v) => [p[0] - v.dx, p[1]];

  // ① 灯具符号：0 图层 r46 内圆（与 LAYER2 r62 外圆配对）+ 1 图层 r580 大圆（疑似吊灯位）
  //    三组视图是同一套设计的重复，按平移后坐标去重；符号未标型号，只记为「灯位」
  const lamps = [];
  const pushLamp = (p, kind) => { if (!lamps.some((q) => dist(q.p, p) < 250)) lamps.push({ p, kind }); };
  for (const v of viewsWithDx) for (const e of ents.filter((q) => q.type === 'CIRCLE' && inView(xyOf(q), v))) {
    const r = Number(get(e, 40) || 0), lay = layerOf(e);
    if (lay === '0' && Math.abs(r - 46) < 3) pushLamp(shift(xyOf(e), v), 'round');
    else if (lay === '1' && Math.abs(r - 580) < 20) pushLamp(shift(xyOf(e), v), 'large');
  }

  // ② 灯带：专用图层的线段（构成回字形吊顶灯带槽）
  const uniqStrips = [];
  for (const v of viewsWithDx) for (const e of ents.filter((q) => q.type === 'LINE' &&
    /顶面灯具|灯带/.test(layerOf(q)) && inView(xyOf(q), v))) {
    const a = xyOf(e), x2 = Number(get(e, 11)), y2 = Number(get(e, 21));
    if (!Number.isFinite(x2) || !Number.isFinite(y2)) continue;
    const s = { a: shift(a, v), b: shift([x2, y2], v), lenMm: Math.round(dist(a, [x2, y2])) };
    if (!uniqStrips.some((q) => dist(q.a, s.a) < 250 && dist(q.b, s.b) < 250)) uniqStrips.push(s);
  }

  // ③ 开关：湘- 图层 MTEXT 的 S1 / T1 编号
  const uniqSw = [];
  for (const v of viewsWithDx) for (const e of ents.filter((q) => (q.type === 'MTEXT' || q.type === 'TEXT') &&
    layerOf(q) === '湘-' && /[ST]1/.test(txtOf(q)) && inView(xyOf(q), v))) {
    const t = txtOf(e);
    const s = { p: shift(xyOf(e), v), tag: /T1/.test(t) ? 'T1' : 'S1' };
    if (!uniqSw.some((q) => dist(q.p, s.p) < 250)) uniqSw.push(s);
  }

  // ④ 图例里出现的灯具类型（用于说明，不当作逐灯型号）
  const legend = [...new Set(ents
    .filter((e) => (e.type === 'TEXT' || e.type === 'MTEXT') && layerOf(e) === '文字尺寸标注')
    .map((e) => txtOf(e))
    .filter((t) => /筒灯|吸顶灯|吊灯|壁灯|荧光灯|双控开关|空调插座/.test(t))
    .map((t) => t.replace(/@.*$/, '')))];

  return {
    ok: true, refX: ref.x, offsetX: viewsWithDx[0]?.dx, views: views.map((v) => v.name || v.x),
    lamps, strips: uniqStrips, switches: uniqSw, legend,
    source: { lamps: '0 图层 r46 同心圆符号（顶面布置图）', strips: '图层 07-C-顶面灯具、灯带 的 LINE', switches: '湘- 图层 S1/T1 编号' }
  };
}

/* ───────────── 家具平面轮廓（图纸实测） ───────────── */
/** 家具类图层：实测四张施工图的图层命名不规范，白名单覆盖全部出现过的名字 */
const FURN_LAYERS = ['FURNITURE', '家具细线', '家具 徂线', '家具轮廓', '004家具中', '窗帘', '家具'];
const approxCircle = (c, r, n = 18) => Array.from({ length: n }, (_, i) => {
  const a = (2 * Math.PI * i) / n;
  return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
});
const approxArc = (c, r, a0, a1) => {
  let sweep = a1 - a0; if (sweep <= 0) sweep += 360;
  const n = Math.max(4, Math.ceil(sweep / 22.5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + (sweep * i) / n) * Math.PI) / 180;
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  });
};
const bboxOf = (pts) => [
  Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])),
  Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))
];

/**
 * 从平面布置图分区内提取家具的平面轮廓。
 * 闭合 LWPOLYLINE / CIRCLE → 可拉伸的体块轮廓；LINE / ARC → 地面线稿。
 * 只取平面几何，高度与材质图纸没有，交给渲染层按尺寸给示意值并明确标注。
 */
export function extractFurniture(text, diagnostics) {
  const { ents } = readEntities(text);
  const sheets = (diagnostics?.sheets || []).filter((s) => s.y > UPPER_Y);
  const ref = sheetRange(sheets, '平面布置图');
  if (!ref) return { ok: false, note: '找不到平面布置图分区', shapes: [], strokes: [], stats: { shapes: 0, strokes: 0 } };
  const inRef = (p) => !!p && p[0] >= ref.x0 && p[0] <= ref.x1 && p[1] > UPPER_Y;
  const shapes = [], strokes = [];
  for (const e of ents) {
    const lay = layerOf(e);
    if (!FURN_LAYERS.includes(lay)) continue;
    if (e.type === 'LWPOLYLINE') {
      const xs = e.g.filter((q) => q[0] === 10).map((q) => Number(q[1]));
      const ys = e.g.filter((q) => q[0] === 20).map((q) => Number(q[1]));
      const pts = xs.map((x, i) => [x, ys[i] ?? 0]);
      if (pts.length < 3 || !pts.every(inRef)) continue;
      const bb = bboxOf(pts), w = bb[2] - bb[0], h = bb[3] - bb[1];
      if (w < 120 || h < 120 || w > 6000 || h > 6000) continue;
      shapes.push({ pts, closed: (Number(get(e, 70) || 0) & 1) === 1, shape: 'poly',
        center: [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], bbox: bb, w, h, layer: lay });
    } else if (e.type === 'CIRCLE') {
      const c = xyOf(e), r = Number(get(e, 40) || 0);
      if (!c || !inRef(c) || r < 80 || r > 1500) continue;
      const pts = approxCircle(c, r);
      shapes.push({ pts, closed: true, shape: 'circle', center: c, bbox: bboxOf(pts), w: 2 * r, h: 2 * r, layer: lay });
    } else if (e.type === 'LINE') {
      const a = xyOf(e), x2 = Number(get(e, 11)), y2 = Number(get(e, 21));
      if (!a || !Number.isFinite(x2) || !Number.isFinite(y2) || !inRef(a) || !inRef([x2, y2])) continue;
      if (Math.hypot(x2 - a[0], y2 - a[1]) < 60) continue;
      strokes.push([a[0], a[1], x2, y2]);
    } else if (e.type === 'ARC') {
      const c = xyOf(e), r = Number(get(e, 40) || 0);
      if (!c || !inRef(c) || r < 60 || r > 1500) continue;
      const pts = approxArc(c, r, Number(get(e, 50) || 0), Number(get(e, 51) || 360));
      for (let i = 0; i + 1 < pts.length; i++) strokes.push([...pts[i], ...pts[i + 1]]);
    }
  }
  return { ok: true, shapes, strokes, stats: {
    shapes: shapes.length, poly: shapes.filter((s) => s.shape === 'poly').length,
    circle: shapes.filter((s) => s.shape === 'circle').length, strokes: strokes.length
  } };
}

/** 把家具轮廓按真实房间包围盒归属；开放组重叠时按最近真实中心归属 */
function assignFurniture(fur, rooms) {
  const shapes = rooms.map(() => []), strokes = rooms.map(() => []);
  if (!fur?.ok) return { shapes, strokes };
  const place = (p) => {
    const inBoxes = rooms.map((r, i) => ({ i, r })).filter(({ r }) => {
      const b = r.box; return b && p[0] >= b.min[0] && p[0] <= b.max[0] && p[1] >= b.min[1] && p[1] <= b.max[1];
    });
    if (inBoxes.length) {
      inBoxes.sort((a, b) => dist(p, a.r.box.center) - dist(p, b.r.box.center));
      return inBoxes[0].i;
    }
    let best = -1, bd = Infinity;
    rooms.forEach((r, i) => { if (!r.box) return; const d = dist(p, r.box.center); if (d < bd) { bd = d; best = i; } });
    return bd < 1200 ? best : -1;
  };
  fur.shapes.forEach((s) => { const i = place(s.center); if (i >= 0) shapes[i].push({ ...s, source: 'measured' }); });
  fur.strokes.forEach((s) => {
    const i = place([(s[0] + s[2]) / 2, (s[1] + s[3]) / 2]);
    if (i >= 0) strokes[i].push(s);
  });
  return { shapes, strokes };
}

function inRect(p, poly) {
  if (!poly || poly.length < 3) return false;
  const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
  return p[0] >= Math.min(...xs) && p[0] <= Math.max(...xs) && p[1] >= Math.min(...ys) && p[1] <= Math.max(...ys);
}
function center(poly) {
  const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/**
 * 按 footprint.segs 里属于该房间的真实格子，算包围盒与质心（CAD 毫米坐标）。
 * 开放连通组的 polygon 是按面积反推的假方块，家具 / 灯位 / 相机不能再用它定位；
 * 这里只产出新的 box / center 字段，polygon 原样保留给点位归属与报价基线。
 */
function geometryFromFootprint(footprint, rid) {
  const segs = footprint?.segs;
  if (!segs || !segs.length) return null;
  let gx0 = Infinity, gx1 = -Infinity, gy0 = Infinity, gy1 = -Infinity, n = 0, sx = 0, sy = 0;
  for (const [gy, a, b, id] of segs) {
    if (id !== rid) continue;
    const count = b - a + 1;
    n += count;
    sx += ((a + b + 1) / 2) * count; // 按格子数加权，不能只加行段中心
    sy += (gy + 0.5) * count;
    if (a < gx0) gx0 = a;
    if (b > gx1) gx1 = b;
    if (gy < gy0) gy0 = gy;
    if (gy > gy1) gy1 = gy;
  }
  if (!n) return null;
  const cell = footprint.cell, ox = footprint.origin[0], oy = footprint.origin[1];
  return {
    min: [ox + gx0 * cell, oy + gy0 * cell],
    max: [ox + (gx1 + 1) * cell, oy + (gy1 + 1) * cell],
    center: [ox + (sx / n) * cell, oy + (sy / n) * cell],
    cells: n
  };
}

/** 把实测点位分配到房间；开放组的虚拟边界重叠时按最近中心归属并标注 */
function assign(items, rooms, getP = (x) => x) {
  const out = rooms.map(() => []);
  let unassigned = 0;
  items.forEach((item) => {
    const p = getP(item);
    const rc = (r) => (r.box ? r.box.center : (r.polygon ? center(r.polygon) : null));
    const hits = rooms.map((r, i) => ({ i, d: rc(r) ? dist(p, rc(r)) : Infinity }))
      .filter((h) => inRect(p, rooms[h.i].polygon)).sort((a, b) => a.d - b.d);
    if (hits.length) out[hits[0].i].push({ item, p, approx: rooms[hits[0].i].fromGroup });
    else {
      const near = rooms.map((r, i) => ({ i, d: rc(r) ? dist(p, rc(r)) : Infinity })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 9000) out[near.i].push({ item, p, approx: true });
      else unassigned++;
    }
  });
  return { out, unassigned };
}

/** 规则设计：窗帘、空调、灯具角色（明确标注非图纸实测） */
function ruleFor(room) {
  const t = room.type;
  // 窗是建筑事实，与「要不要装窗帘电机」无关：不要电机时仍画窗，只是不画帘布
  const hasWindow = ['living', 'bedroom', 'study', 'balcony'].includes(t);
  const curtain = hasWindow ? (room.areaM2 >= 18 ? 2 : 1) : 0;
  const ac = ['living', 'bedroom', 'study'].includes(t) ? 1 : 0;
  return { curtain, ac, hasWindow };
}

/** 建立逐房间设计数据（图纸实测 + 规则设计，来源分开记） */
export function buildDesign(plan, extracted) {
  // 图纸里没有顶面/灯位分区时诚实降级：只保留墙线实测的房间，灯具全部走规则补位
  const ex = extracted?.ok ? extracted : {
    ok: true, lamps: [], strips: [], switches: [], legend: [], degraded: true,
    note: extracted?.note || '图纸未提供顶面布置 / 灯位控制分区，灯具与灯带按房间规则设计'
  };
  const rooms = plan.rooms.filter((r) => r.type !== 'unknown' && r.polygon)
    .map((r) => ({ ...r, _geo: geometryFromFootprint(plan.footprint, r.id), box: null }));
  if (!rooms.length) return { ok: false, note: '没有可用房间几何' };
  // 归属判断也用真实几何中心，避免开放组假方块把实测点位归错房间
  const withBox = rooms.map((r) => ({
    ...r,
    box: r._geo ? { min: r._geo.min, max: r._geo.max, center: r._geo.center, cells: r._geo.cells, source: 'footprint.segs' } : null
  }));
  const L = assign(ex.lamps, withBox, (l) => l.p);
  const S = assign(ex.strips, withBox, (s) => [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]);
  const W = assign(ex.switches, withBox, (s) => s.p);
  const FUR = assignFurniture(ex.furniture, withBox);

  const list = withBox.map((r, i) => {
    const rule = ruleFor(r);
    const geo = r._geo;
    const lamps = L.out[i].map((x, k) => ({
      p: x.p, role: k === 0 ? '主灯' : '辅助照明', channel: k === 0 ? 'main' : 'down',
      approx: x.approx, source: 'measured', kind: x.item.kind,
      fixture: x.item.kind === 'large' ? '大圆灯位符号（疑似吊灯 / 装饰灯，符号未标型号）'
        : k === 0 ? '吸顶灯 / 吊灯（图例类型，符号未标型号）' : '筒灯 / 辅助灯（图例类型，符号未标型号）'
    }));
    // 房间内没有实测灯位时，按真实房间中心补一个规则主灯，明确标注为假设
    if (!lamps.length) lamps.push({
      p: geo ? geo.center : center(r.polygon), role: '主灯', channel: 'main', approx: true, source: 'rule',
      kind: 'rule', fixture: '按房间规则补位（图纸未读到灯位）'
    });
    const strips = S.out[i].map((x) => ({ ...x.item, approx: x.approx, source: 'measured' }));
    return {
      id: r.id, name: r.name, type: r.type, areaM2: r.areaM2, polygon: r.polygon,
      // 真实几何：家具 / 灯位 / 相机按它定位；polygon 保留供报价基线与历史兼容
      box: r.box,
      seed: r.seed || null, // 房间名文字在图纸上的真实位置，整屋户型标签用
      fromGroup: !!r.fromGroup, stripLevel: 1,
      lamps, strips, switches: W.out[i].length,
      furniture: FUR.shapes[i], furnitureStrokes: FUR.strokes[i],
      curtain: rule.curtain, ac: rule.ac, hasWindow: rule.hasWindow
    };
  });

  const allLamps = list.flatMap((r) => r.lamps);
  const measured = allLamps.filter((l) => l.source === 'measured');
  const nStrip = list.reduce((s, r) => s + r.strips.length, 0);
  return {
    ok: true, rooms: list, scenes: SCENE_DEFS,
    footprint: plan.footprint || null, // 真实墙线栅格轮廓，供整屋 3D 户型与逐房间真形状使用
    summary: {
      roomCount: list.length,
      lampMeasured: measured.length, lampRule: allLamps.length - measured.length,
      lampCount: allLamps.length, stripCount: nStrip,
      stripApprox: list.reduce((s, r) => s + r.strips.filter((x) => x.approx).length, 0),
      switchCount: ex.switches.length,
      furnitureShapes: list.reduce((s, r) => s + r.furniture.length, 0),
      furnitureStrokes: list.reduce((s, r) => s + r.furnitureStrokes.length, 0),
      curtainCount: list.reduce((s, r) => s + r.curtain, 0), acCount: list.reduce((s, r) => s + r.ac, 0),
      unassigned: L.unassigned + S.unassigned + W.unassigned, degraded: !!ex.degraded
    },
    legend: ex.legend,
    provenance: {
      measured: [
        '房间边界与面积（墙线栅格）',
        ...(ex.degraded ? [] : ['灯具点位（0 图层同心圆符号）', '灯带线段（07-C-顶面灯具、灯带）', '开关编号（湘- 图层 S1/T1）']),
        ...(ex.furniture?.ok && ex.furniture.stats.shapes ? [`家具平面轮廓（FURNITURE 等图层 ${ex.furniture.stats.shapes} 个形状 / ${ex.furniture.stats.strokes} 条线稿）`] : [])
      ],
      ruleBased: ['灯具角色与型号归属', '窗帘套数与开合', '空调机位与模式', '家具体块高度与材质配色（图纸只给平面轮廓，不给高度/材质）', '色温、亮度、场景联动', '客户需求对规则设计的增减（不改图纸实测）', ...(ex.degraded ? ['本图无顶面/灯位分区：灯位与灯带全部为规则补位'] : [])],
      disclaimer: '光束、光斑与辉光为效果示意，不是照度 / 配光计算；规则设计项需设计师复核后方可施工',
      caveat: ex.degraded
        ? '本图纸未提供顶面布置 / 灯位控制分区，灯位全部为规则补位'
        : `图纸中可识别的灯具符号只有 ${measured.length} 个（双层圆 / 大圆，三组视图重复已去重），其余 ${allLamps.length - measured.length} 个灯位按房间规则补位。施工图灯具常以图块（INSERT）表达，本地 DWG 转换可能丢失块定义；灯位数量需设计师对照原图复核，不可直接用于施工布点`
    }
  };
}

/* ───────────── 客户需求 → 规则设计（纯函数，浏览器与 Node 共用） ───────────── */

const TONE_SHIFT = { warm: -350, neutral: 0, cool: 650 };

/** 按客户需求生成一份新设计；图纸实测的房间几何 / 灯位 / 灯带一律不增不改不删 */
export function applyDemand(design, rawDemand = {}) {
  const d = normalizeDemand(rawDemand);
  const changes = [];
  const rooms = design.rooms.map((r0) => {
    const r = {
      ...r0,
      lamps: r0.lamps.map((l) => ({ ...l })),
      strips: r0.strips.map((s) => ({ ...s })),
      stripLevel: 1
    };
    const base = r.lamps[0]?.p || r.box?.center || center(r.polygon);

    if (d.tier === 'economy') {
      // 只保留主灯与图纸实测灯位；规则补位的辅助灯减配
      r.lamps = r.lamps.filter((l, i) => i === 0 || l.source === 'measured' || l.role === '起夜地脚灯');
      r.curtain = 0;
      r.stripLevel = .75;
    } else if (d.tier === 'premium') {
      if (['living', 'bedroom', 'study'].includes(r.type)) {
        r.lamps.push({
          p: [base[0] - 1200, base[1] - 900], role: '氛围辅助照明', channel: 'down',
          approx: true, source: 'rule', kind: 'rule', fixture: '高配档增补氛围筒灯（规则设计，非图纸实测）'
        });
      }
      if (['living', 'bedroom'].includes(r.type)) {
        r.strips.push({ a: null, b: null, approx: true, source: 'rule', lenMm: 0, note: '高配档增补灯带（规则设计，仅示意走向）' });
      }
    }

    if (d.focus === 'elderly' && ['bedroom', 'bath', 'living', 'hall'].includes(r.type)) {
      r.lamps.push({
        p: [base[0] + 900, base[1] + 900], role: '起夜地脚灯', channel: 'night',
        approx: true, source: 'rule', kind: 'rule', fixture: '按「家有老人 / 常起夜」补的地脚夜灯（规则设计）'
      });
    }
    if (d.noCurtain) r.curtain = 0; // 窗仍在（建筑事实），只是不装电机、不画帘布
    return r;
  });

  let scenes = design.scenes.map((s) => ({
    ...s, st: { ...s.st, cct: s.st.cct ? clamp(s.st.cct + TONE_SHIFT[d.tone], 2200, 5000) : 0 }
  }));
  const tune = (id, patch) => { scenes = scenes.map((s) => s.id === id ? { ...s, st: { ...s.st, ...patch } } : s); };

  if (d.focus === 'elderly') {
    tune('night', { night: .55, strip: .18 });
    tune('sleep', { night: .2 });
    scenes = scenes.map((s) => ['night', 'sleep'].includes(s.id) ? { ...s, st: { ...s.st, cct: Math.min(s.st.cct || 2700, 2700) } } : s);
  } else if (d.focus === 'child') {
    scenes = scenes.map((s) => ({ ...s, st: { ...s.st, main: Math.min(s.st.main, .85) } }));
    tune('sleep', { night: .18, strip: .06 });
  } else if (d.focus === 'movie') {
    tune('movie', { main: .06, down: 0, strip: .5 });
  } else if (d.focus === 'sleep') {
    tune('sleep', { strip: .02, night: .08 });
    tune('home', { main: .7 });
  }

  if (d.tier === 'economy') changes.push('经济档：只保留主灯与图纸实测灯位，减配规则辅助灯与窗帘电机，灯带亮度按 75% 呈现');
  if (d.tier === 'premium') changes.push('高配档：客厅 / 卧室 / 书房各增补 1 个氛围筒灯，客厅与卧室各增补 1 段示意灯带（均为规则设计）');
  if (d.tier === 'standard') changes.push('标准档：按房间规则配主灯、辅助灯、窗帘与空调');
  if (d.tone !== 'warm') changes.push(`色温偏好「${DEMAND_DEFS.tone.find((x) => x.id === d.tone).name}」：六个场景的光色整体${d.tone === 'cool' ? '调冷 650K' : '回到中性'}（暖光档为 -350K 基准）`);
  if (d.focus !== 'none') changes.push(`关注点「${DEMAND_DEFS.focus.find((x) => x.id === d.focus).name}」：${d.focus === 'elderly' ? '卧室 / 卫生间 / 客厅补地脚夜灯，起夜路径更亮、夜间色温压到 2700K 以内' : d.focus === 'child' ? '主灯上限降到 85% 防眩，睡眠留微弱夜灯' : d.focus === 'movie' ? '观影主灯降到 6%、灯带提到 50%' : '睡眠场景更暗更暖、归家渐亮'}`);
  if (d.noCurtain) changes.push('不装窗帘电机：窗仍按建筑事实保留，但不再画帘布、不再参与场景开合');
  const moved = d.tier !== 'standard' || d.tone !== 'warm' || d.focus !== 'none' || d.noCurtain;
  changes.push(moved
    ? '以上改动全部落在「规则设计」层；图纸实测的房间边界、面积、灯位、灯带与开关编号一个都没动'
    : '当前是默认配置；改上面的选项，每个房间的灯光会立刻跟着变');

  const all = rooms.flatMap((r) => r.lamps);
  const measured = all.filter((l) => l.source === 'measured').length;
  const summary = {
    ...design.summary,
    lampMeasured: measured, lampRule: all.length - measured, lampCount: all.length,
    stripCount: rooms.reduce((s, r) => s + r.strips.length, 0),
    stripApprox: rooms.reduce((s, r) => s + r.strips.filter((x) => x.approx).length, 0),
    curtainCount: rooms.reduce((s, r) => s + r.curtain, 0),
    acCount: rooms.reduce((s, r) => s + r.ac, 0)
  };
  return { ...design, rooms, scenes, summary, demand: d, changes };
}

/**
 * 房间级场景状态：同一场景在不同房间不一样（归家公共区全亮、卧室柔和，离家全灭）。
 * 整屋 / 逐房间 / 步行 / 状态条四处共用，避免同一场景出现两套数值。
 * 纯函数，可注入浏览器端执行。
 */
export function roomState(scene, room, demand = {}) {
  const st = { ...scene.st };
  const t = room?.type || 'other';
  const isPublic = ['living', 'dining', 'hall', 'balcony', 'kitchen'].includes(t);
  const isBed = ['bedroom', 'study'].includes(t);
  const scale = (k, v) => { st[k] = Math.max(0, Math.min(1, v)); };
  switch (scene.id) {
    case 'home':
      if (isBed) { scale('main', st.main * .35); scale('down', st.down * .4); }
      else if (!isPublic) { scale('main', st.main * .6); }
      break;
    case 'guest':
      if (isBed) { scale('main', st.main * .3); scale('down', st.down * .35); }
      break;
    case 'movie':
      if (!isPublic) { scale('main', st.main * .5); scale('strip', st.strip * .6); }
      break;
    case 'night':
      if (!['hall', 'bath', 'bedroom'].includes(t)) { scale('night', st.night * .5); scale('strip', st.strip * .5); }
      break;
    case 'away':
      scale('main', 0); scale('down', 0); scale('strip', 0); scale('night', 0);
      st.curtain = 0; st.ac = '关闭';
      break;
    default: break;
  }
  if (demand.noCurtain) st.curtain = 0;
  // 无空调的房间不显示运行态
  if (!room?.ac) st.ac = '—';
  return st;
}

/* ───────────────────────── 3D 渲染 ───────────────────────── */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f = (n) => Number(n).toFixed(1);
const hex = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const mix = (c1, c2, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c1.substr(i, 2), 16) + (parseInt(c2.substr(i, 2), 16) - parseInt(c1.substr(i, 2), 16)) * t).toString(16).padStart(2, '0')).join('');

function cctColor(k) {
  if (!k) return '#ffd9a0';
  // 2200K 暖橙 → 5000K 冷白连续插值：客户改色温必须能看出光色变化，不能用几档把高段压成同一个颜色
  const t = clamp((k - 2200) / 2800, 0, 1);
  const lo = [255, 183, 101], hi = [232, 242, 255];
  return '#' + lo.map((v, i) => Math.round(v + (hi[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** 单个房间的等距 3D 剖视图：地板 + 矮墙 + 家具 + 逐灯光束 + 灯带 + 窗帘 + 空调 */
export function renderRoomSVG(room, scene, opts = {}) {
  const uid = `r${room.id}_${scene.id}`;
  const poly = room.polygon;
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  // 有真实墙线栅格轮廓时，用该房间的真实格子边界替代「按面积反推的假方块」
  const fp = opts.footprint || null;
  const minX = fp ? fp.minX : Math.min(...xs), maxX = fp ? fp.maxX : Math.max(...xs);
  const minY = fp ? fp.minY : Math.min(...ys), maxY = fp ? fp.maxY : Math.max(...ys);
  const Wpx = 500, Hpx = 380;
  const scale = Wpx / Math.max(maxX - minX, maxY - minY, 1);
  const U = (x) => (x - minX) * scale, V = (y) => (y - minY) * scale;
  const WH = 118; // 墙高（示意 2.8 m）
  const OX = 300, OY = 108;
  const iso = (u, v, z) => [OX + (u - v) * .72, OY + (u + v) * .38 - z];
  const P = (pts) => pts.map((q) => f(q[0]) + ',' + f(q[1])).join(' ');
  const polySvg = (pts, fill, extra = '') => `<polygon points="${P(pts)}" fill="${fill}" ${extra}/>`;
  const ln = (a, b, stroke, w, op = 1, extra = '') => `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${stroke}" stroke-width="${w}" opacity="${op}" ${extra}/>`;

  const w = U(maxX) - U(minX), h = V(maxY) - V(minY);
  // 图纸线段 / 近似归属的点位可能略超出房间 bbox，夹到房间内避免画到盒子外面
  const CX = (x) => Math.max(4, Math.min(w - 4, U(x)));
  const CY = (y) => Math.max(4, Math.min(h - 4, V(y)));
  const floor = [iso(0, 0, 0), iso(w, 0, 0), iso(w, h, 0), iso(0, h, 0)];
  const backL = [iso(0, 0, 0), iso(0, h, 0), iso(0, h, WH), iso(0, 0, WH)];
  const backR = [iso(0, 0, 0), iso(w, 0, 0), iso(w, 0, WH), iso(0, 0, WH)];
  const st = scene.st;
  const lightOn = st.main > 0 || st.down > 0 || st.strip > 0 || st.night > 0;
  const lampCol = cctColor(st.cct);

  const defs = `<defs>
    <linearGradient id="fl${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lightOn ? '#e6edf4' : '#dfe6ec'}"/><stop offset="1" stop-color="${lightOn ? '#c9d6e2' : '#c9d3dc'}"/></linearGradient>
    <radialGradient id="pool${uid}"><stop offset="0" stop-color="${lampCol}" stop-opacity="1"/><stop offset=".5" stop-color="${lampCol}" stop-opacity=".5"/><stop offset="1" stop-color="${lampCol}" stop-opacity="0"/></radialGradient>
    <linearGradient id="beam${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lampCol}" stop-opacity=".72"/><stop offset=".65" stop-color="${lampCol}" stop-opacity=".3"/><stop offset="1" stop-color="${lampCol}" stop-opacity="0"/></linearGradient>
    <linearGradient id="strip${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lampCol}" stop-opacity=".9"/><stop offset="1" stop-color="${lampCol}" stop-opacity=".1"/></linearGradient>
    <filter id="glow${uid}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="7"/></filter>
  </defs>`;

  let s = `<svg viewBox="0 0 600 ${Hpx}" width="100%" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" font-family="Microsoft YaHei,sans-serif">${defs}`;
  s += `<rect width="600" height="${Hpx}" fill="${lightOn ? '#eef3f8' : '#e8edf2'}"/>`;
  if (fp) {
    // 真实室内轮廓：按栅格行段拼出地板形状；外框只作剖切定位参考，不代表墙体
    const gu = (gx) => (fp.origin[0] + gx * fp.cell - minX) * scale;
    const gv = (gy) => (fp.origin[1] + gy * fp.cell - minY) * scale;
    for (const [gy, gx0, gx1] of fp.cells) {
      const u0 = gu(gx0), u1 = gu(gx1 + 1), v0 = gv(gy), v1 = gv(gy + 1);
      s += polySvg([iso(u0, v0, 0), iso(u1, v0, 0), iso(u1, v1, 0), iso(u0, v1, 0)],
        `url(#fl${uid})`, 'stroke="#b7c4d0" stroke-width=".35"');
    }
    s += polySvg(backL, '#f1f5f9', 'stroke="#b9c5d0" stroke-width=".8" opacity=".3"');
    s += polySvg(backR, '#e3eaf1', 'stroke="#b9c5d0" stroke-width=".8" opacity=".3"');
  } else {
    // 示例图纸没有墙线栅格：退回包围盒示意，并在页面上标注为示意
    for (let i = 1; i < 5; i++) {
      s += ln(iso(w * i / 5, 0, 0), iso(w * i / 5, h, 0), '#9c8a70', .7, .13);
      s += ln(iso(0, h * i / 5, 0), iso(w, h * i / 5, 0), '#9c8a70', .7, .13);
    }
    s += polySvg(floor, `url(#fl${uid})`, 'stroke="#a9b7c4" stroke-width="1.4"');
    s += polySvg(backL, '#f1f5f9', 'stroke="#b9c5d0" stroke-width="1"');
    s += polySvg(backR, '#e3eaf1', 'stroke="#b9c5d0" stroke-width="1"');
  }

  // 家具（按房间类型给简化体块，让房间可辨认）
  const box = (u, v, bw, bh, z, zh, c) => {
    const lo = [iso(u, v, z), iso(u + bw, v, z), iso(u + bw, v + bh, z), iso(u, v + bh, z)];
    const hi = [iso(u, v, z + zh), iso(u + bw, v, z + zh), iso(u + bw, v + bh, z + zh), iso(u, v + bh, z + zh)];
    return polySvg(hi, c[0]) + polySvg([lo[1], lo[2], hi[2], hi[1]], c[1]) + polySvg([lo[2], lo[3], hi[3], hi[2]], c[2]);
  };
  const CC = ['#f6f2ea', '#ddd3c3', '#c9bda9'];
  const t = room.type;
  if (t === 'bedroom') s += box(w * .28, h * .22, w * .48, h * .55, 0, 34, CC) + box(w * .28, h * .22, w * .48, h * .12, 34, 12, ['#fbf8f1', '#e6ddce', '#d3c6b2']);
  else if (t === 'living') { s += box(w * .18, h * .42, w * .55, h * .22, 0, 28, ['#e8ded0', '#cec2b0', '#b8ab97']); s += box(w * .16, h * .68, w * .2, h * .14, 0, 20, CC); }
  else if (t === 'kitchen') s += box(0, h * .1, w * .22, h * .8, 0, 52, ['#eef1f3', '#d5dde2', '#c0ccd4']) + box(w * .55, h * .3, w * .38, h * .28, 0, 48, CC);
  else if (t === 'bath') { s += box(w * .1, h * .55, w * .3, h * .3, 0, 26, ['#f2f6f8', '#dbe5ea', '#c6d4dc']); s += box(w * .6, h * .1, w * .28, h * .3, 0, 46, CC); }
  else if (t === 'study') s += box(w * .18, h * .3, w * .5, h * .22, 0, 44, CC) + box(w * .25, h * .6, w * .16, h * .16, 0, 26, ['#eee7da', '#d6cbb9', '#bfb2a0']);
  else if (t === 'balcony' || t === 'storage') s += box(w * .1, h * .1, w * .25, h * .3, 0, 40, CC);
  else s += box(w * .34, h * .34, w * .36, h * .3, 0, 42, CC);

  // 窗是建筑事实：有窗就画窗；只有装了窗帘电机（curtain > 0）才画帘布并按场景开合
  if (room.hasWindow) {
    const a = iso(w * .2, 0, WH * .68), b = iso(w * .8, 0, WH * .68);
    const c = iso(w * .8, 0, WH * .3), d = iso(w * .2, 0, WH * .3);
    s += `<polygon points="${P([a, b, c, d])}" fill="${lightOn ? '#f7f2e6' : '#dbe6ef'}" stroke="#aab8c4" stroke-width="1.2" opacity=".9"/><title>窗（建筑事实，与是否安装窗帘电机无关）</title>`;
    if (room.curtain > 0) {
      const open = st.curtain;
      const curtainW = (1 - open) * .5 + .04;
      for (const side of [0, 1]) {
        const u0 = side ? w * .8 - w * .6 * curtainW : w * .2;
        const u1 = side ? w * .8 : w * .2 + w * .6 * curtainW;
        const p1 = iso(u0, 0, WH * .7), p2 = iso(u1, 0, WH * .7), p3 = iso(u1, 0, WH * .28), p4 = iso(u0, 0, WH * .28);
        s += polySvg([p1, p2, p3, p4], open > .5 ? '#b9a892' : '#a89a86', 'opacity=".92"');
        for (let k = 1; k < 4; k++) s += ln(iso(u0 + (u1 - u0) * k / 4, 0, WH * .7), iso(u0 + (u1 - u0) * k / 4, 0, WH * .28), '#8c7f6c', .8, .45);
      }
      s += `<title>窗帘 ×${room.curtain}（规则设计，按场景开合）</title>`;
    }
  }

  // 空调挂机 + 出风（西侧墙）
  if (room.ac) {
    const a = iso(0, h * .18, WH * .82), b = iso(0, h * .48, WH * .82);
    const c = iso(0, h * .48, WH * .68), d = iso(0, h * .18, WH * .68);
    s += polySvg([a, b, c, d], '#f4f7f9', 'stroke="#aebcc8" stroke-width="1.2"');
    const on = st.ac !== '关闭' && st.ac !== '待机';
    s += ln(iso(0, h * .24, WH * .7), iso(0, h * .4, WH * .7), on ? '#4a9fd8' : '#9aa9b6', 2.2, on ? .9 : .5);
    if (on) for (let k = 0; k < 3; k++) s += ln(iso(w * .04, h * (.22 + k * .09), WH * .6), iso(w * .18, h * (.28 + k * .09), WH * .44), '#5aa9de', 1.2, .35);
  }

  // 灯带：实测归属的沿图纸线段落位；规则补位 / 归属近似的只画示意短段，不硬夹成长斜线
  const stripLev = st.strip * (room.stripLevel == null ? 1 : room.stripLevel);
  room.strips.forEach((sp, idx) => {
    let a, b, title;
    if (sp.source === 'rule') {
      const off = .12 + idx * .09;
      a = iso(w * .28, h * off, WH * .84);
      b = iso(w * .66, h * off, WH * .84);
      title = '增补灯带（客户需求驱动的规则设计，仅示意走向，不代表图纸落位）';
    } else if (sp.approx || !sp.a || !sp.b) {
      const off = .07 + idx * .09;
      a = iso(w * .28, h * off, WH * .84);
      b = iso(w * .66, h * off, WH * .84);
      title = '灯带（图纸实测线段，归属开放组为近似；此段仅示意，不表示精确落位）';
    } else {
      a = iso(CX(sp.a[0]), CY(sp.a[1]), WH * .84);
      b = iso(CX(sp.b[0]), CY(sp.b[1]), WH * .84);
      title = '灯带（图纸实测线段）';
    }
    s += ln(a, b, lampCol, 11, Math.max(.05, stripLev * .5), `filter="url(#glow${uid})" stroke-linecap="round"`);
    s += ln(a, b, lampCol, 3.4, Math.max(.12, stripLev), 'stroke-linecap="round"');
    s += `<title>${esc(title)}</title>`;
  });

  // 逐灯光束 + 地面光斑 + 灯具实体；channel 决定跟主灯 / 筒灯 / 夜灯哪一路走
  const hasNightLamp = room.lamps.some((l) => (l.channel || 'down') === 'night');
  room.lamps.forEach((lp, i) => {
    const ch = lp.channel || (i === 0 ? 'main' : 'down');
    const lv = st[ch] == null ? 0 : st[ch];
    // 有独立地脚夜灯时主灯/筒灯在夜间严格关闭；没有夜灯的房间沿用「主灯微光示意夜灯」
    const on = ch === 'night' ? lv : (hasNightLamp ? lv : Math.max(lv, st.night || 0));
    const u = CX(lp.p[0]), v = CY(lp.p[1]);
    const top = iso(u, v, WH - 6), base = iso(u, v, 2);
    if (ch === 'night') {
      // 地脚夜灯是低位贴地光斑，不画从天花板落下来的光锥
      const foot = iso(u, v, 12);
      if (on > 0.01) {
        s += `<ellipse cx="${f(foot[0])}" cy="${f(foot[1] + 3)}" rx="${f(20 + on * 34)}" ry="${f(9 + on * 12)}" fill="url(#pool${uid})" opacity="${f(Math.min(1, on * 1.3))}"/>`;
        s += `<ellipse cx="${f(foot[0])}" cy="${f(foot[1])}" rx="10" ry="5" fill="${lampCol}" opacity="${f(on)}" filter="url(#glow${uid})"/>`;
      }
      s += `<rect x="${f(foot[0] - 5)}" y="${f(foot[1] - 4)}" width="10" height="8" rx="2" fill="${on > .01 ? lampCol : '#c8d0d8'}" stroke="#8d99a5" stroke-width=".8"/>`;
      s += `<title>${esc(lp.role)}｜${esc(lp.fixture)}｜规则补位，低位路径照明</title>`;
      return;
    }
    if (on > 0.01) {
      const rad = 20 + on * 42;
      // 光锥（冷灰房间里的暖光，靠对比度让效果可见）
      s += `<polygon points="${P([[top[0] - 8, top[1]], [top[0] + 8, top[1]], [base[0] + rad, base[1] + 6], [base[0] - rad, base[1] + 6]])}" fill="url(#beam${uid})" opacity="${f(Math.min(1, on * 1.05))}"/>`;
      s += ln([top[0] - 8, top[1]], [base[0] - rad, base[1] + 6], lampCol, 1, on * .35);
      s += ln([top[0] + 8, top[1]], [base[0] + rad, base[1] + 6], lampCol, 1, on * .35);
      s += `<ellipse cx="${f(base[0])}" cy="${f(base[1])}" rx="${f(rad * 1.5)}" ry="${f(rad * .62)}" fill="url(#pool${uid})" opacity="${f(Math.min(1, on * 1.1))}"/>`;
      s += `<ellipse cx="${f(top[0])}" cy="${f(top[1])}" rx="20" ry="9" fill="${lampCol}" opacity="${f(on)}" filter="url(#glow${uid})"/>`;
    }
    // 灯具本体（吸顶灯圆盘 / 筒灯嵌点）
    if (i === 0) {
      s += `<ellipse cx="${f(top[0])}" cy="${f(top[1])}" rx="11" ry="5.5" fill="${on > .01 ? lampCol : '#c8d0d8'}" stroke="#8d99a5" stroke-width="1"/>`;
      s += ln(top, iso(u, v, WH - 22), '#9aa5af', 1.2, .7);
    } else {
      s += `<ellipse cx="${f(top[0])}" cy="${f(top[1])}" rx="4.2" ry="2.2" fill="${on > .01 ? lampCol : '#b9c3cc'}" stroke="#8d99a5" stroke-width=".8"/>`;
    }
    s += `<title>${esc(lp.role)}｜${esc(lp.fixture)}${lp.approx ? '｜位置为规则补位/近似归属' : '｜图纸实测点位'}</title>`;
  });

  // 开关面板（图纸实测编号）
  for (let k = 0; k < Math.min(room.switches, 3); k++) {
    const q = iso(w * .06, h * (.58 + k * .12), WH * .42);
    s += `<rect x="${f(q[0] - 5)}" y="${f(q[1] - 7)}" width="10" height="14" rx="2" fill="#fbfcfd" stroke="#9aa8b4" stroke-width="1"/><title>开关面板（图纸 S1/T1 编号）</title>`;
  }

  // 标注
  s += `<text x="16" y="26" font-size="15" font-weight="700" fill="#1e2c3a">${esc(room.name)}</text>`;
  s += `<text x="16" y="44" font-size="11" fill="#63758a">${room.areaM2} m² · ${room.lamps.length} 灯位 · ${room.strips.length} 段灯带${room.curtain ? ' · 窗帘×' + room.curtain : ''}${room.ac ? ' · 空调' : ''}</text>`;
  s += `<text x="584" y="26" text-anchor="end" font-size="12" font-weight="600" fill="#2b6cb0">${esc(scene.name)}</text>`;
  if (!lightOn) s += `<text x="300" y="205" text-anchor="middle" font-size="13" fill="#8b9bab">全屋灯光已关闭 · 安防布防</text>`;
  s += `</svg>`;
  return s;
}

const ROOM_COLOR = {
  living: '#c6dcf0', bedroom: '#dccfee', kitchen: '#c8e5d2', bath: '#c3e2ea',
  study: '#efd9b6', balcony: '#d5eac8', storage: '#e0d8cd', hall: '#e9ecef'
};

/**
 * 整屋 3D 户型总览 —— 真实户型，不是按面积反推的方块。
 * 地板：墙线栅格 flood fill 的室内格子（footprint.segs）；墙：图纸墙线段（footprint.walls）；
 * 房间名：图纸文字点位（room.seed）；分区：同一连通区域内按房间名就近切分（示意线，不是隔墙）。
 */
export function renderFloorplanSVG(design, scene, opts = {}) {
  const fp = design.footprint;
  const Wpx = 900, Hpx = 560, WH = 24;
  const cell = fp?.cell || 1, ox = fp?.origin?.[0] || 0, oy = fp?.origin?.[1] || 0;
  const iso = (u, v, z) => [450 + (u - v) * .68, 128 + (u + v) * .34 - z];
  const P = (pts) => pts.map((q) => f(q[0]) + ',' + f(q[1])).join(' ');
  const polySvg = (pts, fill, extra = '') => `<polygon points="${P(pts)}" fill="${fill}" ${extra}/>`;
  const st = scene.st;
  const lit = Math.max(st.main, st.strip * .6, st.night);
  const lampCol = cctColor(st.cct);
  let s = `<svg viewBox="0 0 ${Wpx} ${Hpx}" width="100%" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" font-family="Microsoft YaHei,sans-serif">`;
  s += `<rect width="${Wpx}" height="${Hpx}" fill="#eef3f8"/>`;
  if (!fp || !fp.segs?.length) {
    s += `<text x="450" y="270" text-anchor="middle" font-size="15" fill="#6b7b8c">本图纸未提供墙线栅格轮廓，整屋户型视图不可用</text>`;
    s += `<text x="450" y="294" text-anchor="middle" font-size="12" fill="#8b9bab">可切到「逐房间灯光效果」看示意，或换一张带墙线的施工图</text></svg>`;
    return s;
  }
  // 按「真实室内格子」的范围归一化，而不是整张栅格 —— 否则房子会缩成画面中间一小块
  let gxMin = Infinity, gxMax = -Infinity, gyMin = Infinity, gyMax = -Infinity;
  for (const [gy, gx0, gx1] of fp.segs) {
    if (gx0 < gxMin) gxMin = gx0; if (gx1 > gxMax) gxMax = gx1;
    if (gy < gyMin) gyMin = gy; if (gy > gyMax) gyMax = gy;
  }
  const S = 560 / Math.max((gxMax - gxMin + 1) * cell, (gyMax - gyMin + 1) * cell, 1);
  const g2u = (gx) => (gx - gxMin) * cell * S, g2v = (gy) => (gy - gyMin) * cell * S;
  const pu = (x) => (x - ox - gxMin * cell) * S, pv = (y) => (y - oy - gyMin * cell) * S;
  // 墙线里可能混进同一张图纸另一排 / 其他分区的线段，按室内轮廓范围裁掉
  const margin = 70;
  const uMax = (gxMax - gxMin + 1) * cell * S, vMax = (gyMax - gyMin + 1) * cell * S;
  const inPlan = (u, v) => u >= -margin && u <= uMax + margin && v >= -margin && v <= vMax + margin;
  s += `<defs><radialGradient id="fglow"><stop offset="0" stop-color="${lampCol}" stop-opacity=".9"/><stop offset="1" stop-color="${lampCol}" stop-opacity="0"/></radialGradient></defs>`;
  const colorOf = (rid) => ROOM_COLOR[design.rooms.find((r) => r.id === rid)?.type] || '#e6edf3';
  for (const [gy, gx0, gx1, rid] of fp.segs) {
    const u0 = g2u(gx0), u1 = g2u(gx1 + 1), v0 = g2v(gy), v1 = g2v(gy + 1);
    const pts = [iso(u0, v0, 0), iso(u1, v0, 0), iso(u1, v1, 0), iso(u0, v1, 0)];
    s += polySvg(pts, colorOf(rid), 'stroke="#aebcca" stroke-width=".35"');
    if (lit > .01) s += polySvg(pts, lampCol, `opacity="${f(Math.min(.16, lit * .12))}"`);
    if (opts.highlight === rid) s += polySvg(pts, 'none', 'stroke="#185fa5" stroke-width="1" opacity=".7"');
  }
  // 图纸真实墙线：只做矮墙 + 顶边线，透明度压低，不糊住地板
  for (const [x1, y1, x2, y2] of (fp.walls || [])) {
    const u1 = pu(x1), v1 = pv(y1), u2 = pu(x2), v2 = pv(y2);
    if (Math.hypot(u2 - u1, v2 - v1) < 3) continue;
    if (!inPlan(u1, v1) || !inPlan(u2, v2)) continue;
    const a = iso(u1, v1, 0), b = iso(u2, v2, 0), c = iso(u2, v2, WH), d = iso(u1, v1, WH);
    s += polySvg([a, b, c, d], '#b9c9d8', 'opacity=".22"');
    s += `<line x1="${f(c[0])}" y1="${f(c[1])}" x2="${f(d[0])}" y2="${f(d[1])}" stroke="#6f8497" stroke-width="1.1" opacity=".75"/>`;
  }
  if (lit > .01) for (const r of design.rooms) {
    if (!r.seed) continue;
    const p = iso(pu(r.seed[0]), pv(r.seed[1]), 3);
    s += `<ellipse cx="${f(p[0])}" cy="${f(p[1])}" rx="${f(24 + lit * 22)}" ry="${f(11 + lit * 11)}" fill="url(#fglow)" opacity="${f(Math.min(.6, lit * .5))}"/>`;
  }
  for (const r of design.rooms) {
    if (!r.seed) continue;
    const p = iso(pu(r.seed[0]), pv(r.seed[1]), 10);
    const label = esc(r.name);
    const bw = Math.max(40, label.length * 13 + 14);
    s += `<rect x="${f(p[0] - bw / 2)}" y="${f(p[1] - 13)}" width="${f(bw)}" height="30" rx="6" fill="#fff" opacity=".9" stroke="${opts.highlight === r.id ? '#185fa5' : '#c6d2dc'}" stroke-width="1"/>`;
    s += `<text x="${f(p[0])}" y="${f(p[1])}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${opts.highlight === r.id ? '#124b86' : '#1e2c3a'}">${label}</text>`;
    s += `<text x="${f(p[0])}" y="${f(p[1] + 11)}" text-anchor="middle" font-size="9.5" fill="#5b6b7d">${r.areaM2} m²</text>`;
  }
  s += `<text x="16" y="24" font-size="15" font-weight="700" fill="#1e2c3a">整屋 3D 户型 · ${design.rooms.length} 个空间 / ${design.summary.roomCount} 间</text>`;
  s += `<text x="884" y="24" text-anchor="end" font-size="12" font-weight="600" fill="#2b6cb0">${esc(scene.name)}</text>`;
  s += `<text x="16" y="${Hpx - 14}" font-size="11" fill="#6b7b8c">地板轮廓与墙线来自图纸栅格实测（${fp.segCount || fp.segs.length} 段 / ${(fp.walls || []).length} 条墙线）；房间分界按房间名就近切分，是示意线、不是隔墙</text>`;
  s += `</svg>`;
  return s;
}

/**
 * 生成自包含 3D 效果页。
 * 与上一版不同：不再预生成 72 幅 SVG，而是把 Node 端同一份渲染 / 需求函数体注入页面，
 * 客户在页面里改需求即时重画 —— 页面更小，且不存在两套渲染逻辑漂移。
 * 默认展示「整屋 3D 户型」（真实墙线栅格），逐房间剖视作为灯光效果示意。
 */
export function renderDesignPage(design, meta = {}) {
  const demand = normalizeDemand(meta.demand || {});
  const browserFns = { esc, f, clamp, center, cctColor, normalizeDemand, applyDemand, renderRoomSVG, renderFloorplanSVG };
  const fnsSrc = 'const DEMAND_DEFS = ' + JSON.stringify(DEMAND_DEFS) + ';\n' +
    'const TONE_SHIFT = ' + JSON.stringify(TONE_SHIFT) + ';\n' +
    'const ROOM_COLOR = ' + JSON.stringify(ROOM_COLOR) + ';\n' +
    Object.entries(browserFns).map(([k, fn]) => `const ${k} = ${fn.toString()};`).join('\n');
  const data = JSON.stringify({
    base: design, demand, title: meta.title || '全屋智能方案（基于 CAD 图纸）'
  }).replace(/<\/script/gi, '<\\/script').replace(/\u2028|\u2029/g, ' ');
  const safeFns = fnsSrc.replace(/<\/script/gi, '<\\/script');

  const opts = (key) => DEMAND_DEFS[key].map((x) =>
    `<option value="${x.id}"${x.id === demand[key] ? ' selected' : ''}>${esc(x.name)}</option>`).join('');

  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>整屋 3D 户型与逐房间灯光设计 · 客户需求到效果呈现</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f6f9;color:#1b2430;font:14px/1.65 "Microsoft YaHei",system-ui,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:22px 18px 60px}
header,.card{background:#fff;border:1px solid #dfe6ed;border-radius:12px}
header{padding:20px 22px;margin-bottom:16px}
h1{margin:0 0 6px;font-size:21px}h2{font-size:16px;margin:0 0 12px}
.muted{color:#6b7b8c}.tiny{font-size:12px}
.stats{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
.stat{background:#f7f9fc;border:1px solid #e3eaf1;border-radius:9px;padding:9px 14px;min-width:120px}
.stat span{display:block;font-size:11px;color:#6b7b8c}.stat b{font-size:17px;color:#185fa5}
.demand{margin-bottom:16px;padding:16px 20px}
.dgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:12px}
.dgrid label{display:block;font-size:12px;color:#6b7b8c}
select{width:100%;margin-top:5px;padding:8px 9px;border:1px solid #d7e0e9;border-radius:8px;background:#fafcfe;font:inherit;font-size:13px;color:#1b2430}
.chk{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;color:#33465b;cursor:pointer}
.chk input{width:16px;height:16px}
.chg{background:#f2f8ff;border-left:3px solid #185fa5;padding:10px 13px;margin-top:13px;border-radius:0 8px 8px 0;font-size:12.5px}
.chg ul{margin:6px 0 0;padding-left:18px}.chg li{margin:2px 0}
.views{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:14px}
.vbtn{border:1px solid #dfe6ed;background:#fff;border-radius:20px;padding:8px 15px;cursor:pointer;font:inherit;font-size:13px;color:#33465b}
.vbtn:hover{border-color:#8fb6dc}.vbtn.on{background:#185fa5;color:#fff;border-color:#185fa5;font-weight:600}
.grid{display:grid;grid-template-columns:250px 1fr;gap:16px}
@media(max-width:820px){.grid{grid-template-columns:1fr}}
.card{padding:16px}
.rooms{display:flex;flex-direction:column;gap:6px;max-height:570px;overflow:auto;padding-bottom:4px}
.rbtn{text-align:left;border:1px solid #e3eaf1;background:#fafcfe;border-radius:8px;padding:9px 11px;cursor:pointer;font:inherit;color:#1b2430}
.rbtn:hover{border-color:#8fb6dc}.rbtn.on{background:#e8f2fc;border-color:#185fa5;color:#124b86;font-weight:600}
.rbtn small{display:block;color:#6b7b8c;font-size:11px;font-weight:400;margin-top:2px}
.scenes{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:14px}
.sbtn{border:1px solid #dfe6ed;background:#fafcfe;border-radius:20px;padding:7px 14px;cursor:pointer;font:inherit;font-size:13px;color:#33465b}
.sbtn:hover{border-color:#8fb6dc}.sbtn.on{background:#185fa5;color:#fff;border-color:#185fa5}
#stage{background:#fff;border:1px solid #e3eaf1;border-radius:10px;min-height:380px}
.desc{background:#f7f9fc;border-left:3px solid #185fa5;padding:10px 13px;margin-top:12px;border-radius:0 8px 8px 0;font-size:13px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:8px 10px;border-bottom:1px solid #e8edf3;text-align:left}th{color:#6b7b8c;font-weight:600;background:#f7f9fc}
.note{background:#fff8e8;border:1px solid #f0dca8;border-radius:9px;padding:12px 14px;font-size:13px;margin-top:14px}
.ok{color:#1a7f52;font-weight:600}.warn{color:#a8641a}
.legend{display:flex;gap:16px;flex-wrap:wrap;font-size:12px;color:#4a5c6e;margin-top:10px}
.legend i{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:5px}
</style></head><body><div class="wrap">
<header>
<h1>整屋 3D 户型 + 逐房间灯光设计 · 从客户需求到效果呈现</h1>
<div class="muted">${esc(meta.title || '全屋智能方案（基于 CAD 图纸）')}　·　先看真实墙线围出来的整套户型，再看每个房间的灯光 / 灯带 / 窗帘 / 空调；改下面的需求，效果立刻跟着变，图纸实测部分不会被动到</div>
<div class="stats" id="stats"></div>
</header>
<div class="card demand">
<h2>① 先定客户需求</h2>
<div class="dgrid">
<label>预算档位<select id="d-tier">${opts('tier')}</select></label>
<label>色温偏好<select id="d-tone">${opts('tone')}</select></label>
<label>家里更关心什么<select id="d-focus">${opts('focus')}</select></label>
<div><label class="chk"><input type="checkbox" id="d-nocurtain"${demand.noCurtain ? ' checked' : ''}>不装窗帘电机</label><div class="tiny muted" style="margin-top:6px">窗仍按图纸事实保留，只是不做电动开合</div></div>
</div>
<div class="chg" id="changes"></div>
</div>
<div class="views">
<button id="v-floor" class="vbtn on">整屋 3D 户型（墙线实测）</button>
<button id="v-room" class="vbtn">逐房间灯光效果（示意）</button>
<span class="tiny muted" id="vnote"></span>
</div>
<div class="grid">
<div class="card"><h2>② 选房间</h2><div class="rooms" id="rooms"></div>
<div style="margin-top:13px;border-top:1px solid #eef2f6;padding-top:11px" class="tiny muted">点房间看该房间的灯光设计。<br>带 <span class="warn">◇</span> 的是开放连通空间，面积为组内分配值。</div></div>
<div class="card"><h2>③ 选场景 · ④ 看效果</h2>
<div class="scenes" id="scenes"></div>
<div id="stage"></div>
<div class="desc" id="desc"></div>
<div class="legend">
<span><i style="background:#ffd08a"></i>主灯光束</span>
<span><i style="background:#ffe0ad"></i>灯带辉光</span>
<span><i style="background:#a89a86"></i>窗帘（宽度随开合）</span>
<span><i style="background:#5aa9de"></i>空调出风</span>
</div>
</div></div>
<div class="card" style="margin-top:16px"><h2>逐房间设计清单（随需求变化）</h2>
<table><thead><tr><th>房间</th><th>面积</th><th>灯位（实测 / 规则）</th><th>灯带</th><th>开关</th><th>窗帘</th><th>空调</th></tr></thead><tbody id="tbody"></tbody></table></div>
<div class="note"><b>数据来源，分五层说清楚：</b><br>
<b class="ok">整屋户型（图纸实测）</b>：地板轮廓来自墙线栅格 ${design.footprint?.segCount || 0} 段、墙体来自 ${design.footprint?.walls?.length || 0} 条图纸墙线、房间名在图纸文字点位。<b>房间之间的分界按房间名就近切分，是示意线、不是隔墙</b>；逐房间剖视的外框只作定位参考，不代表户型。<br>
<b class="ok">灯具与房间（图纸实测）</b>：${design.provenance.measured.map(esc).join('、')}。<br>
<b class="warn">规则设计（非图纸实测）</b>：${design.provenance.ruleBased.map(esc).join('、')}。<br>
<b>客户需求</b>：预算档位、色温偏好、关注人群、是否装窗帘电机 —— <b>只改规则设计层</b>，不新增也不修改任何图纸实测数据。<br>
<b>示意</b>：${esc(design.provenance.disclaimer)}<br>
<b class="warn">必须复核</b>：${esc(design.provenance.caveat)}<br>
${design.legend.length ? `<span class="tiny muted">图纸图例出现的灯具类型：${design.legend.map(esc).join('、')}；符号未标逐灯型号，角色按房间用途赋予。</span>` : ''}
</div>
<div class="tiny muted" style="margin-top:14px">原始 CAD 图纸不进本页、不上传、不联网；本页数据内联、零外部资源，可直接作为附件发送。页面里的效果由与顾问出口同一份渲染函数实时生成。</div>
</div>
<script>
${safeFns}
const D=${data};
let demand=Object.assign({},D.demand),rid=0,sid=D.base.scenes[0].id,view='floor';
const el=(id)=>document.getElementById(id);
function current(){return applyDemand(D.base,demand);}
function roomFoot(rid0){var fp=D.base.footprint;if(!fp||!fp.segs)return null;
var minX=1e18,minY=1e18,maxX=-1e18,maxY=-1e18,cells=[];
for(var i=0;i<fp.segs.length;i++){var s=fp.segs[i];if(s[3]!==rid0)continue;cells.push([s[0],s[1],s[2]]);
var ax0=fp.origin[0]+s[1]*fp.cell,ax1=fp.origin[0]+(s[2]+1)*fp.cell;
var ay0=fp.origin[1]+s[0]*fp.cell,ay1=fp.origin[1]+(s[0]+1)*fp.cell;
if(ax0<minX)minX=ax0;if(ax1>maxX)maxX=ax1;if(ay0<minY)minY=ay0;if(ay1>maxY)maxY=ay1;}
if(!cells.length)return null;
return {origin:fp.origin,cell:fp.cell,minX:minX,minY:minY,maxX:maxX,maxY:maxY,cells:cells};}
function drawViewBtns(){el('v-floor').className='vbtn'+(view==='floor'?' on':'');el('v-room').className='vbtn'+(view==='room'?' on':'');}
function drawStats(c){const s=c.summary;el('stats').innerHTML=
 '<div class="stat"><span>房间</span><b>'+s.roomCount+'</b></div>'+
 '<div class="stat"><span>图纸实测灯位</span><b>'+s.lampMeasured+'</b></div>'+
 '<div class="stat"><span>规则灯位</span><b style="color:#a8641a">'+s.lampRule+'</b></div>'+
 '<div class="stat"><span>灯带</span><b>'+s.stripCount+' 段</b></div>'+
 '<div class="stat"><span>开关编号</span><b>'+s.switchCount+'</b></div>'+
 '<div class="stat"><span>窗帘 / 空调</span><b>'+s.curtainCount+' / '+s.acCount+'</b></div>'+
 '<div class="stat"><span>场景</span><b>'+c.scenes.length+'</b></div>';}
function drawRooms(c){el('rooms').innerHTML=c.rooms.map(function(r){return '<button class="rbtn'+(r.id===rid?' on':'')+'" data-r="'+r.id+'">'+esc(r.name)+(r.fromGroup?' ◇':'')+'<small>'+r.areaM2+' m² · '+r.lamps.length+' 灯 · '+r.strips.length+' 灯带</small></button>';}).join('');
document.querySelectorAll('[data-r]').forEach(function(b){b.onclick=function(){rid=+b.dataset.r;refresh();};});}
function drawScenes(c){el('scenes').innerHTML=c.scenes.map(function(s){return '<button class="sbtn'+(s.id===sid?' on':'')+'" data-s="'+s.id+'">'+esc(s.name)+'</button>';}).join('');
document.querySelectorAll('[data-s]').forEach(function(b){b.onclick=function(){sid=b.dataset.s;refresh();};});}
function drawTable(c){el('tbody').innerHTML=c.rooms.map(function(r){var m=r.lamps.filter(function(x){return x.source==='measured';}).length;
return '<tr><td>'+esc(r.name)+(r.fromGroup?' <span class="warn tiny">◇</span>':'')+'</td><td>'+r.areaM2+' m²</td><td>'+(m?'<b>'+m+' 实测</b>':'')+(r.lamps.length-m?(m?' + ':'')+'<span class="warn">'+(r.lamps.length-m)+' 规则</span>':'')+'</td><td>'+r.strips.length+' 段'+(r.strips.some(function(x){return x.approx;})?' <span class="tiny muted">(含近似/规则)</span>':'')+'</td><td>'+r.switches+'</td><td>'+(r.curtain?r.curtain+' 套':'—')+'</td><td>'+(r.ac?'1 台':'—')+'</td></tr>';}).join('');}
function drawChanges(c){el('changes').innerHTML='<b>因为你的选择，效果发生了这些变化</b><ul>'+c.changes.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul>';}
function draw(c){var sc=c.scenes.find(function(s){return s.id===sid;})||c.scenes[0];
var room=c.rooms.find(function(r){return r.id===rid;})||c.rooms[0];
if(view==='floor'){el('stage').innerHTML=renderFloorplanSVG(c,sc,{highlight:rid});
el('vnote').innerHTML='地板与墙线来自图纸栅格实测；房间分界按房间名就近切分，是示意线、不是隔墙。点左侧房间可高亮。';}
else{el('stage').innerHTML=renderRoomSVG(room,sc,{footprint:roomFoot(rid)});
el('vnote').innerHTML='地板形状已用真实栅格轮廓；剖视外框仅作定位参考，真实户型请看「整屋 3D 户型」。';}
el('desc').innerHTML='<b>'+esc(sc.name)+'</b>　'+esc(sc.desc)+'　<span class="muted">主灯 '+Math.round(sc.st.main*100)+'% · 筒灯 '+Math.round(sc.st.down*100)+'% · 灯带 '+Math.round(sc.st.strip*100)+'% · 色温 '+(sc.st.cct||'—')+'K · 窗帘 '+(sc.st.curtain?'开启':'闭合')+' · 空调 '+esc(sc.st.ac)+'</span>';}
function refresh(){var c=current();if(!c.rooms.some(function(r){return r.id===rid;}))rid=c.rooms[0].id;drawStats(c);drawRooms(c);drawScenes(c);drawTable(c);drawChanges(c);draw(c);}
['tier','tone','focus'].forEach(function(k){el('d-'+k).onchange=function(){demand[k]=this.value;refresh();};});
el('d-nocurtain').onchange=function(){demand.noCurtain=this.checked;refresh();};
el('v-floor').onclick=function(){view='floor';drawViewBtns();refresh();};
el('v-room').onclick=function(){view='room';drawViewBtns();refresh();};
rid=(D.base.rooms.find(function(r){return r.name.indexOf('客厅')>=0;})||D.base.rooms.slice().sort(function(a,b){return b.strips.length-a.strips.length;})[0]||D.base.rooms[0]).id;
drawViewBtns();
refresh();
</script></body></html>`;
}
