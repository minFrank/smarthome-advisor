/**
 * L1 观察卡内核 —— 「我看到的这套房子」纯函数。
 *
 * 用途：客户刚给图纸、还没确认方向时，先给后问（PRD 的 L1 生活复述范式）。
 * 约束（I8 确认门）：
 *   - 只输出从图纸可追溯到的事实 + 待确认问题 + 边界；
 *   - 绝不输出设备清单 / 单价 / 评分 / 方案；
 *   - 观察只写「可能」，不预设住户、不编造图上读不出的信息。
 *
 * 本模块零依赖纯函数：buildObservation 不读 DOM / 不发网络 / 不读全局状态。
 * renderObservationPage 只是把同一份观察数据渲染成自包含 HTML（呈现层，I9 允许差异只在呈现）。
 */

import { esc, r2 } from './core.mjs';

const TYPE_LIFE = {
  living: '起居', dining: '用餐', kitchen: '做饭', bedroom: '睡觉休息',
  bath: '洗漱', balcony: '晾晒 / 观景', entry: '入户过渡', storage: '收纳',
  study: '书桌工作', unknown: ''
};

const areaText = (rooms) => rooms.map((r) => `${r.name} ${r.areaM2} m²`).join('、');

/**
 * 从 plan + diagnostics 生成观察数据（纯函数，可追溯）。
 * @param {object} plan  parsePlan / parseRealPlan 的输出（含 rooms / summary / source）
 * @param {object} [d]   diagnostics（可选，含 sheets / rows / target / duplicate）
 * @returns {object} { lead, facts, lifeNotes, grouped, independent, unknown, questions, boundary, warnings, traceable }
 */
export function buildObservation(plan, d = {}) {
  const rooms = Array.isArray(plan?.rooms) ? plan.rooms : [];
  const summary = plan?.summary || {
    roomCount: rooms.length,
    totalAreaM2: r2(rooms.reduce((s, r) => s + (r.areaM2 || 0), 0))
  };
  const unknown = rooms.filter((r) => r.type === 'unknown' || !r.type);
  const grouped = rooms.filter((r) => r.fromGroup);
  const independent = rooms.filter((r) => !r.fromGroup && r.type && r.type !== 'unknown');
  const lowConf = rooms.filter((r) => r.confidence === 'low');

  const facts = [];
  facts.push(`读到 ${summary.roomCount} 个空间、约 ${summary.totalAreaM2} m²。`);
  if (independent.length) facts.push(`能分开的房间：${areaText(independent)}。`);
  if (grouped.length) {
    const total = r2(grouped.reduce((s, r) => s + (r.areaM2 || 0), 0));
    facts.push(`连成一片的公共区：${areaText(grouped)}，合计 ${total} m²。这部分没有隔断门，我没硬切成几间。`);
  }
  if (unknown.length) facts.push(`没标名字的：${areaText(unknown)}，先留着不猜。`);

  // 图名分区可追溯：没有 sheets 的规范图纸不得编造「并排几张图」
  const hasSheets = Array.isArray(d.sheets) && d.sheets.length > 0;
  const lead = hasSheets
    ? `图纸里并排有 ${d.sheets.length} 张图，我取的是「${d.target?.sheet || '平面布置图'}」${d.rows?.length > 1 ? `（${d.target?.row === 'lower' ? '下' : '上'}排版本）` : ''}。`
    : '图上每个房间都有闭合轮廓和名字，我按轮廓逐个读了面积。';

  // 生活复述：空间事实 → 可能的生活含义（只写「可能」，不预设住户）
  const lifeNotes = [];
  if (grouped.length) lifeNotes.push('公共区连成一整片，起居、做饭和阳台之间走动大概不经过门。');
  const bedrooms = independent.filter((r) => r.type === 'bedroom');
  if (bedrooms.length >= 3) lifeNotes.push('卧室不少，夜里走动和起夜照明可能值得单独想一下。');
  if (unknown.length) lifeNotes.push('有几处没写名字，用途得听您说，我不猜。');
  if (!lifeNotes.length) lifeNotes.push('从布局上我还说不好您平时怎么用，得听您讲。');

  // ≤5 个问题：只问图纸替客户决定不了的
  const questions = [];
  if (grouped.length) questions.push(`${grouped.map((r) => r.name).join('、')}之间没有隔断门，我按一整片算了总面积、组内按用途估了比例——能帮我确认大致分界吗？`);
  if (d.duplicate) questions.push(`这张图里有同一户型的不同版本，我取了其中一版，对吗？`);
  if (unknown.length) questions.push(`有 ${unknown.length} 处没写房间名（${unknown.map((r) => r.name).join('、')}），我没猜，您说说做什么用？`);
  questions.push('这套是毛坯还是已经入住？会影响开关点位和要不要上门布线。');
  questions.push('常住几个人、有没有老人小孩起夜？另外有没有明确不想做的（比如窗帘电机、摄像头）？');
  const picked = questions.slice(0, 5);

  const boundary = [
    `上面写的都是图纸里能读到的事实；面积来自${plan?.source?.kind === 'real' || hasSheets ? '墙线围合的栅格估算' : '房间轮廓顶点'}，不是施工图实测面积。`,
    '这个阶段不给设备清单、不给价格、不给评分——方向没定就报数字，对您不负责任。',
    '不做像素级识别、不出施工图、不承诺零风险；图上读不出来的我不编。',
    '图纸只在您本机内存里处理，不联网、不上传、不留存副本。'
  ];

  const warnings = [];
  if (lowConf.length) warnings.push(`${lowConf.length} 个空间归属置信度偏低，面积是估值，需您确认。`);
  if (plan?.fallback) warnings.push('这份图纸未完全按标准解析，用了模板兜底，房间信息仅供参考。');

  return {
    roomCount: summary.roomCount,
    areaM2: summary.totalAreaM2,
    lead, facts, lifeNotes,
    grouped: grouped.map((r) => ({ name: r.name, areaM2: r.areaM2 })),
    independent: independent.map((r) => ({ name: r.name, areaM2: r.areaM2, type: r.type })),
    unknown: unknown.map((r) => ({ name: r.name, areaM2: r.areaM2 })),
    questions: picked,
    boundary, warnings,
    traceable: independent.every((r) => typeof r.areaM2 === 'number' && r.seed)
      || grouped.every((r) => typeof r.areaM2 === 'number')
  };
}

/** 把观察数据渲染成自包含 HTML 客户页（确认门前，只有事实 / 问题 / 边界）。 */
export function renderObservationPage(obs, meta = {}) {
  const title = meta.title || '我看到的这套房子';
  const sub = meta.subtitle || '先讲我看到什么，再听您说怎么用';
  const factsHtml = obs.facts.map((f) => `<li>${esc(f)}</li>`).join('');
  const lifeHtml = obs.lifeNotes.map((n) => `<p>${esc(n)}</p>`).join('');
  const qHtml = obs.questions.map((q, i) => `<li><span class="qn">${i + 1}</span>${esc(q)}</li>`).join('');
  const bHtml = obs.boundary.map((b) => `<li>${esc(b)}</li>`).join('');
  const wHtml = obs.warnings.length
    ? `<div class="warn"><b>要先跟您说明</b><ul>${obs.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>`
    : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:16px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#26313a;background:#f4f7f6;padding:24px 16px}
.wrap{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e2e9e7;border-radius:16px;padding:32px 28px;box-shadow:0 6px 24px rgba(38,49,58,.06)}
h1{font-size:25px;color:#1d4d47;margin-bottom:6px}
.sub{color:#6b7a80;font-size:15px;margin-bottom:24px}
.big{background:#eef5f2;border-radius:12px;padding:18px 20px;margin-bottom:22px;font-size:17px}
.big b{color:#1d4d47}
h2{font-size:18px;color:#1d4d47;margin:26px 0 12px;padding-left:10px;border-left:3px solid #4a9d8e}
ul{padding-left:0;list-style:none}
.facts li{padding:7px 0 7px 18px;position:relative;color:#37464e}
.facts li:before{content:"";position:absolute;left:2px;top:16px;width:6px;height:6px;border-radius:50%;background:#8fbfb4}
.life p{padding:8px 14px;background:#fafcfb;border:1px solid #edf2f0;border-radius:8px;margin-bottom:8px;color:#41525a}
.questions li{padding:11px 12px;border:1px solid #e2e9e7;border-radius:10px;margin-bottom:10px;color:#33424a;background:#fff}
.qn{display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;background:#4a9d8e;color:#fff;border-radius:50%;font-size:13px;margin-right:10px;font-weight:700}
.boundary li{font-size:14px;color:#6b7a80;padding:5px 0 5px 16px;position:relative}
.boundary li:before{content:"·";position:absolute;left:3px;color:#a9b8bd}
.warn{background:#fff8ec;border:1px solid #f0dcb8;border-radius:10px;padding:14px 16px;margin:18px 0;color:#7a5a22;font-size:14px}
.warn ul{padding-left:18px;list-style:disc;margin-top:6px}
.gate{margin-top:28px;background:#1d4d47;color:#fff;border-radius:12px;padding:18px 20px;font-size:15px}
.gate b{font-size:16px}
.foot{margin-top:14px;font-size:12px;color:#93a0a5;text-align:center}
@media(max-width:520px){.wrap{padding:22px 18px}h1{font-size:22px}}
</style></head><body><div class="wrap">
<h1>${esc(title)}</h1><div class="sub">${esc(sub)}</div>
<div class="big"><b>先说在前面：</b>${esc(obs.lead)} 这套房子我读到 <b>${obs.roomCount} 个空间、约 ${obs.areaM2} m²</b>。</div>
${wHtml}
<h2>我看到的</h2><ul class="facts">${factsHtml}</ul>
<h2>从布局上，我的初步感受</h2><div class="life">${lifeHtml}</div>
<h2>想先问您 ${obs.questions.length} 个问题</h2><ul class="questions">${qHtml}</ul>
<h2>这个阶段的边界</h2><ul class="boundary">${bHtml}</ul>
<div class="gate"><b>下一步</b><br>这一页只帮您看清房子，还不能出方案。顾问会再发一份「引导对话页」，您在里面回答几个关于家里怎么用的问题、点「按这个方向继续」并复制回凭据，顾问才能出设备清单和方案。在那之前不会生成正式方案、不谈价格。</div>
<div class="foot">观察只来自图纸可读到的事实 · 不预设住户 · 图上没有的不编</div>
</div></body></html>`;
}
