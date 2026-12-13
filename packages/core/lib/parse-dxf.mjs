/**
 * A 方案：ASCII DXF 房间级解析（示例图纸 / 规范图纸路径）
 * 口径：每间房一条闭合多段线 + 房内 TEXT 房间名。不做墙线识别、不做像素级识别、不出施工图。
 * 真实施工图往往不满足这个假设 → 见 parse-real.mjs。
 */
import { r2, shoelace, inPoly, guessType } from './core.mjs';

export const UNIT_DIVISOR = { 0: 1e6, 1: 1550.0031, 2: 10.7639, 4: 1e6, 5: 1e4, 6: 1, 14: 1e12 };
const UNIT_NAME = { 1: 'inch', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };

export function decodeDxf(buf) {
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), enc: 'UTF-8' }; } catch { /* 真实 CAD 常见 GBK */ }
  try { return { text: new TextDecoder('gbk').decode(buf), enc: 'GBK（自动识别）' }; } catch { /* 无 ICU */ }
  return { text: buf.toString('latin1'), enc: 'latin1（降级，中文可能不可读）' };
}

export function toPairs(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const c = Number(lines[i].trim());
    if (Number.isFinite(c)) out.push([c, lines[i + 1].trim()]);
  }
  return out;
}

/** 读 ENTITIES 段，返回实体（含完整 group 序列）、HEADER 变量 */
export function readEntities(text) {
  const P = toPairs(text);
  const ents = [];
  let section = '', cur = null, insunits = 0, acadver = '', codepage = '';
  for (let i = 0; i < P.length; i++) {
    const [c, v] = P[i];
    if (c === 0 && v === 'SECTION') { section = P[i + 1]?.[0] === 2 ? P[i + 1][1] : ''; continue; }
    if (c === 0 && v === 'ENDSEC') { if (cur) { ents.push(cur); cur = null; } section = ''; continue; }
    if (section === 'HEADER') {
      if (c === 9 && v === '$INSUNITS') insunits = Number(P[i + 1]?.[1] ?? 0);
      if (c === 9 && v === '$ACADVER') acadver = '$ACADVER-pending';
      if (c === 9 && v === '$DWGCODEPAGE') codepage = String(P[i + 1]?.[1] ?? '');
      if (c === 1 && acadver === '$ACADVER-pending') acadver = v;
      continue;
    }
    if (section !== 'ENTITIES') continue;
    if (c === 0) { if (cur) ents.push(cur); cur = { type: v, layer: '', g: [] }; continue; }
    if (!cur) continue;
    if (c === 8) cur.layer = v;
    cur.g.push([c, v]);
  }
  if (cur) ents.push(cur);
  return { ents, insunits, acadver: acadver.startsWith('$') ? '' : acadver, codepage };
}

export const layerOf = (e) => (e.g.find((x) => x[0] === 8) || [, ''])[1];
export const get = (e, code) => { const x = e.g.find((q) => q[0] === code); return x ? x[1] : undefined; };
export const txtOf = (e) => e.g.filter((x) => x[0] === 1 || x[0] === 3).map((x) => x[1]).join('').trim();
export const xyOf = (e) => { const x = e.g.find((q) => q[0] === 10), y = e.g.find((q) => q[0] === 20); return x && y ? [Number(x[1]), Number(y[1])] : null; };

export function parsePlan(text, meta = {}) {
  const { ents, insunits, acadver } = readEntities(text);
  const divisor = UNIT_DIVISOR[insunits] ?? 1e6;
  const unitName = UNIT_NAME[insunits] ?? 'mm(假定)';
  const polys = [], texts = [], walls = [];
  for (const e of ents) {
    if (e.type === 'LWPOLYLINE') {
      const xs = e.g.filter((q) => q[0] === 10).map((q) => Number(q[1]));
      const ys = e.g.filter((q) => q[0] === 20).map((q) => Number(q[1]));
      const pts = xs.map((x, i) => [x, ys[i] ?? 0]);
      if (pts.length >= 3) {
        const f70 = get(e, 70);
        polys.push({ pts, closed: f70 === undefined ? true : (Number(f70) & 1) === 1, layer: e.layer });
      }
    } else if (e.type === 'TEXT' || e.type === 'MTEXT') {
      const xy = xyOf(e); const label = txtOf(e);
      if (xy && label) texts.push({ label, at: xy, layer: e.layer });
    } else if (e.type === 'LINE') {
      walls.push({ from: [Number(get(e, 10)), Number(get(e, 20))], to: [Number(get(e, 11)), Number(get(e, 21))], layer: e.layer });
    }
  }

  const rooms = [];
  polys.forEach((p, i) => {
    const hit = texts.find((t) => inPoly(t.at, p.pts));
    const name = hit?.label ?? '';
    const type = guessType(name);
    const area = shoelace(p.pts) / divisor;
    const warnings = [];
    if (!p.closed) warnings.push('多段线未闭合，面积按首尾相连估算');
    if (!name) warnings.push('未找到房间名文字，类型与名称不猜测，需客户确认');
    else if (type === 'unknown') warnings.push('房间名未命中类型规则，按未知处理');
    const confidence = !p.closed || !name || type === 'unknown' ? 'low' : area < 1.5 || area > 80 ? 'medium' : 'high';
    rooms.push({
      id: 'r' + (i + 1), name: name || `未知房间 ${i + 1}`, type,
      areaM2: r2(area), polygon: p.pts, layer: p.layer,
      closed: p.closed, confidence, warnings,
      source: hit ? 'TEXT 落在闭合多段线内' : '仅几何，无文字标注'
    });
  });

  const empty = rooms.length === 0;
  const fallback = empty ? 'template-B' : null;
  if (empty) {
    [['玄关', 'entry', 5], ['客餐厅', 'living', 30], ['厨房', 'kitchen', 9],
     ['主卧', 'bedroom', 16], ['次卧', 'bedroom', 12], ['卫生间', 'bath', 6]].forEach(([name, type, areaM2], i) => {
      rooms.push({ id: 'b' + (i + 1), name, type, areaM2, polygon: null, layer: 'TEMPLATE', closed: true, confidence: 'low', fromTemplate: true, warnings: ['来自内置模板，非图纸实测；待人工框选确认'], source: '方案 B 模板' });
    });
  }

  const known = rooms.filter((r) => r.type !== 'unknown');
  return {
    kind: 'PlanGeometry', title: meta.title,
    source: { file: meta.file, encoding: meta.encoding, acadver, insunits, unit: unitName, areaDivisor: divisor, route: 'A · DXF 房间级解析' },
    rooms, walls,
    summary: {
      roomCount: rooms.length, knownCount: known.length, unknownCount: rooms.length - known.length,
      totalAreaM2: r2(rooms.reduce((s, r) => s + r.areaM2, 0)),
      highConfidence: rooms.filter((r) => r.confidence === 'high').length,
      lowConfidence: rooms.filter((r) => r.confidence === 'low').length
    },
    assumptions: [
      '只读取房间级几何（闭合多段线 + 房间名文字），不做墙线识别、不做像素级识别、不出施工图',
      '面积按 DXF 坐标单位换算，未扣除墙体厚度，属房间级估算口径',
      '房间名文字以「插入点落在哪个多边形内」判定，不依赖图层命名规范',
      '置信度为 low 的房间不参与设备估算，需客户先确认'
    ],
    fallback
  };
}
