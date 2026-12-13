/**
 * @smarthome/core 的预演版内核（零依赖纯函数）
 * 从 run-flow.mjs 抽出，供「示例 DXF 流程」与「真实图纸流程」共用。
 * 口径与既有预演完全一致：I1 恒等、I2 同源、I7 分档不改价、I8 披露顺序、I9 出口一致。
 * 全部价目为脱敏示例 DEMO-*，不含真实型号 / 单价 / 客户数据。
 */
import zlib from 'node:zlib';
import crypto from 'node:crypto';

/* ── 工具 ── */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const yuan = (n) => '¥' + Math.round(n).toLocaleString('zh-CN');
export const r2 = (n) => Math.round(n * 100) / 100;
export const sha = (o) => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 16);

export function shoelace(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}
export function inPoly([px, py], pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/* ── 房间类型 ── */
export const TYPE_RULES = [
  [/玄关|门厅|入户|过道|走廊/, 'entry'],
  [/客厅|客餐厅|起居室|餐厅|厅/, 'living'],
  [/厨房/, 'kitchen'],
  [/主卧|次卧|儿童房|老人房|卧室|卧/, 'bedroom'],
  [/书房|工作室/, 'study'],
  [/卫|浴室|洗手间|厕所|盥洗/, 'bath'],
  [/阳台|露台|生活阳台/, 'balcony'],
  [/储物|衣帽|储藏/, 'storage']
];
export const TYPE_CN = {
  entry: '玄关 / 过道', living: '客餐厅', kitchen: '厨房', bedroom: '卧室',
  study: '书房', bath: '卫生间', balcony: '阳台', storage: '储物 / 衣帽',
  unknown: '未知（待确认）'
};
/** 非房间文字：说明、材质、图名、图例等 */
export const NOT_ROOM_RE = /瓷砖|洗衣机|为\d|图例|图列|图框|说明|注：|备注|原始尺寸|平面布置|墙体拆除|墙体新建|地面铺贴|顶面布置|插座布置|弱电布置|水路布置|灯位控制|强电|弱电|照明|水路/;

export function guessType(name) {
  if (!name) return 'unknown';
  for (const [re, t] of TYPE_RULES) if (re.test(name)) return t;
  return 'unknown';
}

/* ── 脱敏示例价目 ── */
export const PRICE = {
  'DEMO-GW': ['智能网关', 299], 'DEMO-SW1': ['智能开关·单键', 129], 'DEMO-SW2': ['智能开关·双键', 159],
  'DEMO-SENSOR-M': ['人体存在传感器', 189], 'DEMO-SENSOR-D': ['门窗传感器', 79],
  'DEMO-CURTAIN': ['窗帘电机', 599], 'DEMO-LOCK': ['智能门锁', 899], 'DEMO-CAM': ['室内摄像头', 249],
  'DEMO-SMOKE': ['烟雾报警器', 169], 'DEMO-GAS': ['燃气报警器', 199], 'DEMO-LEAK': ['水浸传感器', 89],
  'DEMO-PLUG': ['智能插座', 99], 'DEMO-PANEL': ['场景面板', 219], 'DEMO-THERMO': ['温控面板', 349],
  'DEMO-SPEAKER': ['智能音箱', 299], 'DEMO-NIGHTLIGHT': ['感应夜灯', 69]
};
export const PACK_FACTOR = 0.72; // 脱敏示例打包系数（对应 28% 优惠）；区间与精确四项共用；填报可覆盖

/* ── 可注入价目表（方案 A：销售填采购价）──
 * 价格上下文只描述「算价输入」，不是业务数据落库：
 *  - 不传 → 全部 DEMO 示例价，priceSource='demo'；
 *  - 传 JSON → 用填报价，priceSource='filled'；priceVersion 由填报方给定。
 * 采购价只在内存 / private 价目表文件中流转，固化进 Solution 的只是「成交口径单价」，
 * 而 publishSnapshot 只取 q（四项汇总）与 devices（sku/room/qty），不含逐件单价 → 不泄露采购价。
 */
export function priceContext(table = null) {
  if (!table) return {
    isDemo: true, priceSource: 'demo', priceVersion: 'DEMO-2026.11-v1',
    prices: Object.fromEntries(Object.entries(PRICE).map(([k, v]) => [k, v[1]])),
    names: Object.fromEntries(Object.entries(PRICE).map(([k, v]) => [k, v[0]])),
    packFactor: PACK_FACTOR, serviceFee: { onsite: 0, remote: 0 }
  };
  const prices = { ...Object.fromEntries(Object.entries(PRICE).map(([k, v]) => [k, v[1]])), ...(table.prices || {}) };
  const bad = Object.entries(prices).filter(([, p]) => !Number.isFinite(p) || p < 0);
  if (bad.length) throw new Error('价目表单价非法：' + bad.map(([k]) => k).join(','));
  const pf = table.packFactor ?? PACK_FACTOR;
  if (!Number.isFinite(pf) || pf <= 0 || pf > 1) throw new Error('打包系数非法：' + pf);
  return {
    isDemo: false, priceSource: 'filled',
    priceVersion: table.version || 'FILLED-unversioned',
    prices,
    names: Object.fromEntries(Object.entries(PRICE).map(([k, v]) => [k, v[0]])),
    packFactor: pf,
    serviceFee: { onsite: 0, remote: 0, ...(table.serviceFee || {}) }
  };
}
export const DEFAULT_PRICE_CTX = priceContext();

export const line = (sku, room, min, max, rule, ctx = DEFAULT_PRICE_CTX) => ({
  sku, name: ctx.names?.[sku] || PRICE[sku][0], room, qtyMin: min, qtyMax: max,
  price: ctx.prices?.[sku] ?? PRICE[sku][1], rule
});

export function roomRules(r) {
  const a = r.areaM2;
  switch (r.type) {
    case 'entry': return [line('DEMO-LOCK', r.name, 1, 1, '入户门 1 樘'), line('DEMO-SW1', r.name, 1, 1, '玄关主灯 1 路'), line('DEMO-SENSOR-M', r.name, 1, 1, '入户感应'), line('DEMO-PANEL', r.name, 1, 1, '离家 / 归家一键')];
    case 'living': { const n = Math.max(1, Math.ceil(a / 15)); return [line('DEMO-SW2', r.name, 1, 2, '主灯 + 氛围灯'), line('DEMO-SENSOR-M', r.name, n, n + 1, `面积 ${a} m² ÷ 15`), line('DEMO-CURTAIN', r.name, 1, 2, '按窗位 1–2 套'), line('DEMO-PANEL', r.name, 1, 1, '场景入口'), line('DEMO-CAM', r.name, 0, 1, '可选：看护 / 安防')]; }
    case 'kitchen': return [line('DEMO-SMOKE', r.name, 1, 1, '烟感必配'), line('DEMO-GAS', r.name, 1, 1, '燃气必配'), line('DEMO-PLUG', r.name, 1, 2, '小家电回路'), line('DEMO-SW1', r.name, 1, 1, '厨房主灯')];
    case 'bedroom': return [line('DEMO-SW2', r.name, 1, 2, '主灯 + 床头双控'), line('DEMO-CURTAIN', r.name, 0, 1, '按窗位，可选'), line('DEMO-SENSOR-M', r.name, 1, 1, '起夜感应'), line('DEMO-NIGHTLIGHT', r.name, 0, 1, '可选：低亮度起夜')];
    case 'study': return [line('DEMO-SW2', r.name, 1, 1, '书房主灯'), line('DEMO-PLUG', r.name, 1, 2, '桌面回路'), line('DEMO-SENSOR-M', r.name, 1, 1, '存在感应')];
    case 'bath': return [line('DEMO-SENSOR-M', r.name, 1, 1, '人来灯亮'), line('DEMO-LEAK', r.name, 1, 1, '防水浸'), line('DEMO-SW1', r.name, 1, 1, '卫浴主灯')];
    case 'balcony': return [line('DEMO-SENSOR-D', r.name, 1, 1, '门窗状态'), line('DEMO-PLUG', r.name, 0, 1, '可选：设备供电'), line('DEMO-CURTAIN', r.name, 0, 1, '可选：遮阳')];
    case 'storage': return []; // 储物 / 衣帽间不配设备，仅计入面积
    default: return [];
  }
}

/* ── R1：客户需求 → 规则补配（确定性 / 可解释 / 可追溯）──
 * 每条调整都写明 reason 与来源，客户能看懂「我填了什么、为什么多了这个设备」。
 * 只影响设备条目的数量与理由；不碰房间几何、不碰价目表、不破坏 I1/I2/I7。
 */
export const FAMILY_RULES = {
  none: [],
  elderly: [
    { sku: 'DEMO-NIGHTLIGHT', type: 'bedroom', qty: 1, reason: '家有老人：卧室补感应夜灯，起夜不刺眼' },
    { sku: 'DEMO-NIGHTLIGHT', type: 'entry', qty: 1, reason: '家有老人：玄关 / 过道补感应夜灯' }
  ],
  child: [
    { sku: 'DEMO-CAM', type: 'living', qty: 1, reason: '家有小孩：公共区补看护摄像头' },
    { sku: 'DEMO-SENSOR-D', type: 'balcony', qty: 1, reason: '家有小孩：阳台补门窗传感，防误开' }
  ],
  both: null // 运行时合并 elderly + child
};
export const FOCUS_RULES = {
  none: [],
  security: [
    { sku: 'DEMO-CAM', type: 'entry', qty: 1, reason: '关注安防：入户补摄像头' },
    { sku: 'DEMO-SENSOR-D', type: 'living', qty: 1, reason: '关注安防：客厅补门窗传感' }
  ],
  comfort: [
    { sku: 'DEMO-THERMO', type: 'living', qty: 1, reason: '关注舒适：客厅补温控面板' },
    { sku: 'DEMO-CURTAIN', type: 'bedroom', qty: 1, reason: '关注舒适：卧室补窗帘电机' }
  ],
  lighting: [
    { sku: 'DEMO-PANEL', type: 'living', qty: 1, reason: '关注照明：客厅补场景面板' }
  ],
  energy: [
    { sku: 'DEMO-PLUG', type: 'living', qty: 2, reason: '关注节能：公共区补可计量插座' }
  ],
  health: [
    { sku: 'DEMO-SMOKE', type: 'living', qty: 1, reason: '关注健康：补烟感' }
  ]
};
export const ECO_CN = { xiaomi: '米家', huawei: '华为鸿蒙', apple: 'Apple HomeKit', tuya: '涂鸦' };

/** 需求补配：返回 [{sku, room, qty, reason, group}]，不改 plan、不改 lines */
export function demandAdjustments(plan, demand) {
  const out = [];
  const usable = (r) => r.type && r.type !== 'unknown' && !(r.confidence === 'low' && !r.fromTemplate && !r.fromGroup);
  const applyRules = (rules, group) => {
    for (const rule of rules || []) {
      if (demand.noCurtain && rule.sku === 'DEMO-CURTAIN') continue;
      for (const r of plan.rooms) {
        if (r.type !== rule.type || !usable(r)) continue;
        out.push({ sku: rule.sku, room: r.name, qty: rule.qty, reason: rule.reason, group });
      }
    }
  };
  const family = demand.family || 'none';
  applyRules(family === 'both' ? [...FAMILY_RULES.elderly, ...FAMILY_RULES.child] : FAMILY_RULES[family], '家庭结构');
  applyRules(FOCUS_RULES[demand.focus || 'none'], '关注重点');
  return out;
}

/** 预算校验：客户填了预算就有可见反馈，但不偷偷改方案 / 改价 */
export function budgetCheckOf(limit, amountMax, ctx = DEFAULT_PRICE_CTX) {
  if (!limit || !isFinite(limit) || limit <= 0) return null;
  const projected = Math.round(amountMax * ctx.packFactor);
  const over = projected > limit;
  return {
    limit, projected, over, gap: projected - limit,
    advice: over
      ? `按高配估算折后约 ${yuan(projected)}，超出您说的预算 ${yuan(limit)} 约 ${yuan(projected - limit)}；可先看标准档区间，或把窗帘 / 摄像头列为可选`
      : `折后估算上限约 ${yuan(projected)}，在您 ${yuan(limit)} 预算内；现场复核后会收敛`
  };
}

/* ── estimate ── */
export function estimate(plan, demand, ctx = DEFAULT_PRICE_CTX) {
  const lines = [line('DEMO-GW', '全屋', 1, 1, '中枢必配'), line('DEMO-SPEAKER', '全屋', 1, 1, '语音入口')];
  const excluded = [];
  const templateUsed = plan.rooms.filter((r) => r.fromTemplate).map((r) => r.name);
  const groupUsed = plan.rooms.filter((r) => r.fromGroup).map((r) => r.name);
  for (const r of plan.rooms) {
    // 图纸里读到的低置信度几何 / 未知房间：不猜测、不估算
    // 方案 B 模板房间、开放连通组内房间虽为 low，但属显式可确认假设，参与估算并标注来源
    if (r.type === 'unknown' || (r.confidence === 'low' && !r.fromTemplate && !r.fromGroup)) {
      excluded.push({ name: r.name, reason: '低置信度 / 未标注房间，按 I8 不猜测、不估算' });
      continue;
    }
    lines.push(...roomRules(r));
  }
  if (demand.noCurtain) {
    for (const l of lines) if (l.sku === 'DEMO-CURTAIN') { l.qtyMin = 0; l.qtyMax = 0; l.rule += ' ← 客户要求「客厅不要窗帘」，已剔除'; }
  }
  // R1：家庭结构 / 关注重点 → 按房间补配，逐条带 reason，可被追溯
  const adjustments = demandAdjustments(plan, demand);
  for (const a of adjustments) {
    lines.push({ ...line(a.sku, a.room, 1, 1, a.reason), source: 'demand:' + a.group, demandReason: a.reason });
  }
  const pick = demand.tier === 'economy' ? (l) => l.qtyMin : demand.tier === 'premium' ? (l) => l.qtyMax : (l) => Math.round((l.qtyMin + l.qtyMax) / 2);
  for (const l of lines) l.qty = pick(l);
  // 统一按价格上下文覆盖：roomRules / demandAdjustments 用默认 line() 生成，这里把填报价落到每条规则行
  for (const l of lines) { l.price = ctx.prices?.[l.sku] ?? PRICE[l.sku]?.[1] ?? 0; l.name = ctx.names?.[l.sku] || l.name; }
  // 生态偏好不改变脱敏价目（无品牌差价），只在假设里标注兼容待确认，避免编造价格
  const ecoNote = demand.eco && demand.eco !== 'none'
    ? `生态偏好「${ECO_CN[demand.eco] || demand.eco}」：网关 / 音箱按该生态选型，脱敏价目不含品牌差价，兼容型号待业务确认`
    : null;
  return {
    kind: 'Estimate', tier: demand.tier, lines, excluded, templateUsed, groupUsed,
    demand: { family: demand.family || 'none', focus: demand.focus || 'none', eco: demand.eco || 'none', budget: demand.budget || null },
    adjustments, ecoNote,
    budgetCheck: budgetCheckOf(demand.budget, lines.reduce((s, l) => s + l.qtyMax * l.price, 0), ctx),
    countMin: lines.reduce((s, l) => s + l.qtyMin, 0),
    countMax: lines.reduce((s, l) => s + l.qtyMax, 0),
    amountMin: lines.reduce((s, l) => s + l.qtyMin * l.price, 0),
    amountMax: lines.reduce((s, l) => s + l.qtyMax * l.price, 0),
    assumptions: [
      '规则 = 房间类型 × 面积 × 档位，点位只到房间级，不追求精确坐标',
      '数量为区间 [下限, 上限]，差异来自窗位、双控、可选件，需现场复核',
      ctx.isDemo ? '价目为脱敏示例（DEMO-*），不是真实采购价；真实口径待业务补齐' : `价目为销售填报口径（${ctx.priceVersion}），采购价属成本机密、不进入客户快照与报价明细`,
      ...(adjustments.length ? [`需求补配 ${adjustments.length} 项（${[...new Set(adjustments.map((a) => a.group))].join(' / ')}），逐条理由见 lines[].demandReason`] : []),
      ...(ecoNote ? [ecoNote] : []),
      ...(templateUsed.length ? [`方案 B 模板房间（${templateUsed.join('、')}）参与估算，但全部为模板假设，需人工框选确认`] : []),
      ...(groupUsed.length ? [`开放连通组内空间（${groupUsed.join('、')}）面积为权重分配值，非实测边界，需客户确认后再作为正式依据`] : [])
    ]
  };
}

/* ── Solution ── */
export function buildSolution(plan, est, demand, confirmed, ctx = DEFAULT_PRICE_CTX) {
  // 价格固化进 Solution：同一 Solution 在任何出口算价一致（I9）；采购价不外泄——快照只取四项汇总与 sku/room/qty
  const priceMap = Object.fromEntries((est.lines || []).map((l) => [l.sku, l.price]));
  const commercial = { packFactor: ctx.packFactor, serviceFee: ctx.serviceFee, priceSource: ctx.priceSource };
  return {
    schemaVersion: '1.0.0', id: 'DEMO-CAD-0001', name: plan.title || '示例图纸 · 全屋智能方案', version: confirmed ? 2 : 1,
    priceVersion: ctx.priceVersion, official: !!confirmed,
    prices: priceMap, commercial,
    demand: { ...demand },
    plan: { roomCount: plan.summary.roomCount, totalAreaM2: plan.summary.totalAreaM2, confidence: plan.summary, fallback: plan.fallback, source: plan.source?.file },
    rooms: plan.rooms.map((r) => ({ id: r.id, name: r.name, type: r.type, areaM2: r.areaM2, confidence: r.confidence, group: r.group || null })),
    devices: est.lines.filter((l) => l.qty > 0).map((l) => ({ sku: l.sku, room: l.room, qty: l.qty })),
    quote: {
      service: demand.stage === 'rough' ? 'onsite' : 'remote',
      rate: (demand.stage === 'rough' ? ctx.serviceFee.onsite : ctx.serviceFee.remote) || 0,
      adjust: 0
    }
  };
}

/* ── diagnose ── */
const SUB = [
  ['lighting', '智能照明', ['DEMO-SW1', 'DEMO-SW2', 'DEMO-PANEL']],
  ['security', '智能安防', ['DEMO-LOCK', 'DEMO-CAM', 'DEMO-SMOKE', 'DEMO-GAS', 'DEMO-LEAK', 'DEMO-SENSOR-D']],
  ['environment', '环境控制', ['DEMO-THERMO', 'DEMO-CURTAIN', 'DEMO-PLUG']],
  ['sensing', '传感覆盖', ['DEMO-SENSOR-M', 'DEMO-NIGHTLIGHT']],
  ['network', '网络中枢', ['DEMO-GW']],
  ['voice', '语音交互', ['DEMO-SPEAKER']]
];
export function diagnose(sol) {
  const nRooms = Math.max(1, sol.rooms.filter((r) => r.type !== 'unknown' && r.type !== 'storage').length);
  const subs = SUB.map(([key, name, skus]) => {
    const actual = sol.devices.filter((d) => skus.includes(d.sku)).reduce((s, d) => s + d.qty, 0);
    const expected = key === 'network' || key === 'voice' ? 1 : Math.max(2, Math.round(nRooms * (key === 'sensing' ? 1.2 : 0.9)));
    const score = Math.min(10, Math.round((actual / expected) * 10));
    return { key, name, actual, expected, score };
  });
  const score = r2(subs.reduce((s, x) => s + x.score, 0) / subs.length);
  const gaps = subs.filter((x) => x.score < 6).map((x) => ({
    subsystem: x.name, detail: `现有 ${x.actual} 件 / 建议 ${x.expected} 件`,
    advice: x.key === 'security' ? '补燃气、水浸与门窗传感' : x.key === 'environment' ? '按窗位补窗帘电机与温控' : '按房间补点位'
  }));
  return { kind: 'GapReport', score, subs, gaps, baseline: '六子系统等权平均（D2 不加权）', note: '只反映设备齐全度，不代表落地 / 施工质量（PRD 已注明易被误读）' };
}

/* ── quote ── */
export function quoteRange(est, ctx = DEFAULT_PRICE_CTX) {
  // 区间按【折后成交价】口径，与确认后四项同源，避免「成交价比区间下限还低」的自相矛盾
  const low = Math.round(est.amountMin * ctx.packFactor * 0.9);
  const high = Math.round(est.amountMax * ctx.packFactor * 1.1);
  return {
    low, mid: Math.round((low + high) / 2), high,
    band: '±10~20%',
    basis: `折后成交价口径（${ctx.isDemo ? '示例打包系数 ' : '填报打包系数 '}${ctx.packFactor}）`,
    disclaimer: '初步沟通资料，不作为施工与采购依据；不承诺 ±10% 保证'
  };
}
export function quoteExact(sol) {
  // 向下兼容：旧 Solution 没有 prices/commercial 时回退 DEMO，数字与改前完全一致
  const priceOf = (sku) => sol.prices?.[sku] ?? PRICE[sku]?.[1] ?? 0;
  const pf = sol.commercial?.packFactor ?? PACK_FACTOR;
  const listTotal = sol.devices.reduce((s, d) => s + d.qty * priceOf(d.sku), 0);
  const discount = Math.round(listTotal * (1 - pf));
  const serviceFee = sol.commercial?.serviceFee
    ? (sol.quote?.service === 'onsite' ? sol.commercial.serviceFee.onsite : sol.commercial.serviceFee.remote) || 0
    : 0;
  const packageTotal = listTotal - discount + serviceFee;
  return {
    listTotal, discount, serviceFee, packageTotal, packFactor: pf,
    priceVersion: sol.priceVersion || 'DEMO-2026.11-v1', priceSource: sol.commercial?.priceSource || 'demo',
    identity: 'listTotal = packageTotal + discount - serviceFee (I1)'
  };
}

/* ── R3：A/B 补配对比 + 客户确认门 ──
 * I3：suggestFixes 只读，绝不改正式方案；只有 applyFixes 在客户勾选后才产出 B 版。
 * A 版 = 原方案；B 版 = A 版 + 客户勾选的补配项（version+1 / official）。
 */
const FIX_BY_SUB = {
  lighting: { sku: 'DEMO-PANEL', reason: '补场景面板，覆盖主要起居动线' },
  security: { sku: 'DEMO-SENSOR-D', reason: '补门窗传感，补齐周界防护' },
  environment: { sku: 'DEMO-THERMO', reason: '补温控面板，纳入环境控制' },
  sensing: { sku: 'DEMO-SENSOR-M', reason: '补人体存在传感，提高覆盖密度' },
  network: { sku: 'DEMO-GW', reason: '补网关，保证中枢冗余' },
  voice: { sku: 'DEMO-SPEAKER', reason: '补语音入口，补齐交互方式' }
};
/** 只读：按 A 版缺口给出可勾选项，不改 sol */
export function suggestFixes(sol, diag) {
  const fixes = (diag.gaps || []).map((g, i) => {
    const sub = SUB.find((s) => s[1] === g.subsystem);
    const pick = FIX_BY_SUB[sub?.[0]] || { sku: 'DEMO-SENSOR-M', reason: '按房间补点位' };
    const s = (diag.subs || []).find((x) => x.key === sub?.[0]);
    const qty = Math.max(1, (s?.expected || 2) - (s?.actual || 0));
    const price = sol.prices?.[pick.sku] ?? PRICE[pick.sku][1];
    return {
      id: 'F' + (i + 1), subsystem: g.subsystem, key: sub?.[0] || 'sensing',
      sku: pick.sku, name: PRICE[pick.sku][0], room: '全屋', qty,
      price, amount: price * qty,
      reason: pick.reason, detail: g.detail, selected: false
    };
  });
  return {
    kind: 'FixSuggestions', baseVersion: sol.version, official: false,
    fixes, addQty: fixes.reduce((s, f) => s + f.qty, 0),
    addAmount: fixes.reduce((s, f) => s + f.amount, 0),
    note: '只读建议，未改动 A 版方案；客户逐项勾选后由 applyFixes 生成 B 版'
  };
}
/** 客户勾选后：生成正式 B 版；未勾选的补配一律不进方案 */
export function applyFixes(solA, suggestions, selectedIds = []) {
  const chosen = new Set(selectedIds);
  const picked = (suggestions.fixes || []).filter((f) => chosen.has(f.id));
  const devices = solA.devices.map((d) => ({ ...d }));
  for (const f of picked) {
    const hit = devices.find((d) => d.sku === f.sku && d.room === f.room);
    if (hit) hit.qty += f.qty; else devices.push({ sku: f.sku, room: f.room, qty: f.qty });
  }
  return {
    ...solA, kind: 'Solution', version: solA.version + 1, official: true,
    devices, baseVersion: solA.version,
    appliedFixes: picked.map((f) => ({ id: f.id, subsystem: f.subsystem, sku: f.sku, qty: f.qty, reason: f.reason })),
    note: `B 版：在原方案基础上补配 ${picked.length} 项，客户已勾选确认`
  };
}
/** A/B 并列对比：两版同口径，客户看得见「加什么、加多少钱、分数怎么变」 */
export function exportQuote(solA, solB, diagA, diagB) {
  const qa = quoteExact(solA), qb = quoteExact(solB);
  const row = (sol, diag, q) => ({
    version: sol.version, official: sol.official,
    devices: sol.devices.reduce((s, d) => s + d.qty, 0),
    score: diag.score, gaps: diag.gaps.length,
    listTotal: q.listTotal, discount: q.discount, serviceFee: q.serviceFee, packageTotal: q.packageTotal,
    appliedFixes: sol.appliedFixes || []
  });
  return {
    kind: 'ABQuote', A: row(solA, diagA, qa), B: row(solB, diagB, qb),
    delta: {
      devices: row(solB, diagB, qb).devices - row(solA, diagA, qa).devices,
      score: r2(diagB.score - diagA.score),
      gaps: diagB.gaps.length - diagA.gaps.length,
      amount: qb.packageTotal - qa.packageTotal
    },
    identityA: qa.identity, identityB: qb.identity,
    note: 'A/B 同一 Solution 口径；B 版仅在客户勾选后生成（I3），未勾选前 A 版为唯一正式方案'
  };
}

/* ── simulateScene ── */
export function simulateScene(sol, scene) {
  const on = (sku) => {
    if (scene === '离家模式') return ['DEMO-LOCK', 'DEMO-SENSOR-D', 'DEMO-SMOKE', 'DEMO-GAS', 'DEMO-LEAK', 'DEMO-CAM'].includes(sku) ? '布防 / 监测' : '关闭';
    if (scene === '起夜模式') return ['DEMO-NIGHTLIGHT', 'DEMO-SENSOR-M'].includes(sku) ? '低亮度联动' : ['DEMO-SW1', 'DEMO-SW2'].includes(sku) ? '保持关闭' : '待机';
    return ['DEMO-GW', 'DEMO-SW1', 'DEMO-SW2', 'DEMO-SENSOR-M', 'DEMO-PANEL', 'DEMO-SPEAKER'].includes(sku) ? '开启 / 联动' : '待机';
  };
  const rows = sol.devices.map((d) => ({ room: d.room, name: PRICE[d.sku][0], qty: d.qty, state: on(d.sku) }));
  const active = rows.filter((r) => !['关闭', '待机', '保持关闭'].includes(r.state)).length;
  return { scene, rows, active, total: rows.reduce((s, r) => s + r.qty, 0), note: '场景与诊断共用同一 Solution（I2），不另写一套状态' };
}

/* ── publishSnapshot ── */
export function publishSnapshot(sol, diag, q, range, meta = {}) {
  const data = {
    v: 1, solutionVersion: sol.version, priceVersion: sol.priceVersion, name: sol.name,
    rooms: sol.rooms, devices: sol.devices, score: diag.score, gaps: diag.gaps.map((g) => g.subsystem),
    quote: q, generatedBy: meta.generatedBy || 'demo-flow / 预演', notice: '只读快照 · 不含身份信息 · 发出后不可撤回'
  };
  const json = JSON.stringify(data);
  const payload = zlib.deflateRawSync(Buffer.from(json, 'utf8')).toString('base64url');
  const url = './out/snapshot.html#' + payload;
  const summaryMarkdown = [
    `**${sol.name}（v${sol.version}）** · 只读快照`, '',
    `- 图纸读到 ${sol.rooms.length} 个房间 / 约 ${sol.plan.totalAreaM2} m²（其中 ${sol.rooms.filter((r) => r.type === 'unknown').length} 个未标注，待确认）`,
    `- 设备 ${sol.devices.reduce((s, d) => s + d.qty, 0)} 件，齐全度评分 ${diag.score} / 10，缺口 ${diag.gaps.length} 项`,
    `- 区间估算 ${yuan(range.low)}–${yuan(range.high)}；确认后成交 ${yuan(q.packageTotal)}`,
    `- 快照链接：${url.slice(0, 60)}…（较长，聊天窗口可能截断，以上摘要为准）`, '',
    '> 初步沟通资料，不作为施工与采购依据。'
  ].join('\n');
  return { url, payload, bytes: payload.length, data, summaryMarkdown, readOnly: true };
}

/* ── I9：任一出口对同一 Solution 结果一致 ── */
export function coreRender(sol) {
  return {
    score: diagnose(sol).score, quote: quoteExact(sol),
    scene: simulateScene(sol, '归家模式').active,
    rooms: sol.rooms.length,
    devices: sol.devices.reduce((s, d) => s + d.qty, 0)
  };
}
