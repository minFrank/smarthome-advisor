/**
 * 客户自助引导对话内核 —— 把 observe 串成「客户自己能走完」的流程。
 *
 * 职责边界（重要）：
 *   - 本模块只做「采集 + 呈现」：先给观察、逐题收集、回显确认、确认门、产出需求凭据；
 *   - 不估算、不报价、不评分、不生成 Solution —— 计算一律交给 core.mjs（I7 三档同算）；
 *   - I8：客户点「按这个方向继续」之前，页面上不出现清单 / 价格 / 评分；
 *   - I9：本模块与 advisor / MCP 共用同一份 collectDemand 映射，换出口不改数字。
 *
 * 零依赖纯函数：buildGuide / collectDemand / describeDemand / planFingerprint /
 * makeIntakeToken / validateIntakeToken 均不读 DOM、不发网络、不读全局状态。
 * renderGuidePage 只把同一份数据渲染成自包含 HTML（呈现层）。
 */

import { esc, sha } from './core.mjs';
import { buildObservation } from './observation.mjs';

export const GUIDE_VERSION = 1;

/** 三档只改「怎么问、怎么显示」，不改字段、不改计算（I7）。 */
export const CAPTURE_MODES = [
  { id: 'l1', title: '先帮我看看', desc: '用大白话一问问，不懂可以跳过' },
  { id: 'l2', title: '我大概有想法', desc: '按字段快速选，跳过就按常见值' },
  { id: 'l3', title: '我自己配', desc: '直接展开全部参数，自己拿主意' }
];

/** 需求字段选项：value 与 core.mjs 的 demand 字段取值一致。 */
const FIELD_DEFS = [
  {
    id: 'stage', field: 'stage',
    life: '这套房子现在是什么情况？', label: '装修情况',
    options: [
      { value: 'rough', label: '毛坯 / 还没装', note: '按开关点位预留' },
      { value: 'finished', label: '已经住进来了', note: '尽量不砸墙、走明线更少' }
    ], default: 'rough'
  },
  {
    id: 'family', field: 'family',
    life: '平时家里都住着谁？', label: '常住情况',
    options: [
      { value: 'none', label: '就我自己 / 两个人', note: '' },
      { value: 'elderly', label: '有老人', note: '卧室、玄关会多想夜灯' },
      { value: 'child', label: '有小孩', note: '会想到看护与阳台门窗' },
      { value: 'both', label: '老人小孩都有', note: '两边都照顾到' }
    ], default: 'none'
  },
  {
    id: 'focus', field: 'focus',
    life: '最想让家在哪方面更省心？', label: '最在意',
    options: [
      { value: 'none', label: '都行，您看着配', note: '' },
      { value: 'security', label: '安全 / 看家', note: '门窗传感与门锁更靠前' },
      { value: 'comfort', label: '住着舒服', note: '空调、遮阳联动更靠前' },
      { value: 'lighting', label: '灯光氛围', note: '灯带与场景更靠前' },
      { value: 'energy', label: '省电省心', note: '能耗监测与联动更靠前' },
      { value: 'health', label: '老人照护 / 健康', note: '起夜与应急更靠前' }
    ], default: 'none'
  },
  {
    id: 'tier', field: 'tier',
    life: '预算上大概想什么档位？', label: '预算档位',
    options: [
      { value: 'economy', label: '够用就好', note: '先把基础做齐' },
      { value: 'standard', label: '标准一点', note: '大多数家庭的选择' },
      { value: 'premium', label: '体验更好', note: '氛围与舒适优先' }
    ], default: 'standard'
  },
  {
    id: 'budget', field: 'budget',
    life: '心里有没有一个大概的数？不方便可以说没有。', label: '预算上限（可跳过）',
    options: [
      { value: '', label: '先不说 / 您来估', note: '不影响配置' },
      { value: '8000', label: '8 千左右', note: '' },
      { value: '15000', label: '1.5 万左右', note: '' },
      { value: '30000', label: '3 万左右', note: '' },
      { value: '50000', label: '5 万以上', note: '' }
    ], default: ''
  },
  {
    id: 'eco', field: 'eco',
    life: '有没有已经在用的智能生态？', label: '生态偏好',
    options: [
      { value: 'none', label: '没有 / 都可以', note: '不影响价格' },
      { value: 'xiaomi', label: '米家', note: '只标注兼容待确认，不改价' },
      { value: 'huawei', label: '华为', note: '只标注兼容待确认，不改价' },
      { value: 'apple', label: 'Apple', note: '只标注兼容待确认，不改价' },
      { value: 'tuya', label: '涂鸦', note: '只标注兼容待确认，不改价' }
    ], default: 'none'
  },
  {
    id: 'noCurtain', field: 'noCurtain',
    life: '有没有明确不想装的？', label: '不想装的',
    options: [
      { value: 'false', label: '没有，窗帘电机可以要', note: '' },
      { value: 'true', label: '窗帘电机先不装', note: '窗照图纸保留，只是不装电机' }
    ], default: 'false'
  }
];

const FIELD_BY_ID = Object.fromEntries(FIELD_DEFS.map((f) => [f.id, f]));

const ENUMS = {
  stage: ['rough', 'finished'],
  family: ['none', 'elderly', 'child', 'both'],
  focus: ['none', 'security', 'comfort', 'lighting', 'energy', 'health'],
  tier: ['economy', 'standard', 'premium'],
  eco: ['none', 'xiaomi', 'huawei', 'apple', 'tuya']
};

const NAME_OF = {
  stage: { rough: '毛坯 / 还没装', finished: '已经住进来了' },
  family: { none: '就自己 / 两个人', elderly: '有老人', child: '有小孩', both: '老人小孩都有' },
  focus: { none: '都行', security: '安全看家', comfort: '住着舒服', lighting: '灯光氛围', energy: '省电省心', health: '老人照护' },
  tier: { economy: '够用就好', standard: '标准一点', premium: '体验更好' },
  eco: { none: '无偏好', xiaomi: '米家', huawei: '华为', apple: 'Apple', tuya: '涂鸦' }
};

/** 稳定指纹：只取房间名 + 面积，供凭据标注来自哪套图纸（不泄露图纸文件名）。 */
export function planFingerprint(plan) {
  const rooms = Array.isArray(plan?.rooms) ? plan.rooms : [];
  return sha(rooms.map((r) => `${r.name}|${r.areaM2}`).join('|'));
}

/**
 * 从 plan + diagnostics 构造引导数据。
 * @returns {object} { version, observation, fields, modes, boundary, fingerprint, diagramQuestions }
 */
export function buildGuide(plan, d = {}) {
  const observation = buildObservation(plan, d);
  return {
    version: GUIDE_VERSION,
    observation,
    fields: FIELD_DEFS,
    modes: CAPTURE_MODES,
    diagramQuestions: observation.questions.slice(),
    boundary: [
      '这一页只问「您家怎么用」，不出现设备清单、价格和评分——方向没定就报数字，不负责任。',
      '图纸里能读到的我先讲给您听；图上没有的（住几个人、在不在意安防）得听您说，我不猜。',
      '房间面积是墙线围出来的估算或连通区的权重分配，不是施工图实测；房间分界是示意线，不是隔墙。',
      '图纸只在您本机浏览器里读，不联网、不上传、不留存副本；这段凭据由您自己决定发不发。',
      '生态偏好只做兼容标注、不改价格；预算只用来给您提示，不会偷偷改方案或改价。'
    ],
    fingerprint: planFingerprint(plan)
  };
}

/** 把客户答案映射成 core.mjs 认识的 demand（纯函数，缺省走默认值）。 */
export function collectDemand(answers = {}) {
  const a = answers || {};
  const pick = (key, def) => (ENUMS[key].includes(a[key]) ? a[key] : def);
  const rawBudget = a.budget === '' || a.budget === null || a.budget === undefined ? null : Number(a.budget);
  return {
    captureMode: a.captureMode === 'l2' || a.captureMode === 'l3' ? a.captureMode : 'l1',
    stage: pick('stage', 'rough'),
    family: pick('family', 'none'),
    focus: pick('focus', 'none'),
    tier: pick('tier', 'standard'),
    eco: pick('eco', 'none'),
    budget: rawBudget !== null && isFinite(rawBudget) && rawBudget > 0 ? rawBudget : null,
    noCurtain: a.noCurtain === true || a.noCurtain === 'true' || a.noCurtain === 'yes'
  };
}

/** 客户回显：把答案翻成人话，跳过的标「按常见值」，供客户改口。 */
export function describeDemand(demand, answers = {}) {
  const a = answers || {};
  const line = (key, text) => `${text}：${NAME_OF[key][demand[key]]}${a[key] === undefined || a[key] === '' ? '（按常见值，可改）' : ''}`;
  const out = [
    line('stage', '房子情况'),
    line('family', '常住'),
    line('focus', '最在意'),
    line('tier', '档位')
  ];
  out.push(`窗帘电机：${demand.noCurtain ? '先不装' : '可以要'}${a.noCurtain === undefined ? '（按常见值，可改）' : ''}`);
  if (a.eco !== undefined && a.eco !== '') out.push(`生态：${NAME_OF.eco[demand.eco]}（只标兼容，不改价）`);
  if (demand.budget !== null) out.push(`预算上限：约 ${demand.budget} 元（只做提示，不改方案与价格）`);
  return out;
}

/** 客户点确认门后产出：需求凭据。confirmed=false 时不得被 intake 接受（I8）。 */
export function makeIntakeToken({ demand, answers = {}, diagramConfirms = {}, fingerprint = '', confirmed = false } = {}) {
  return {
    app: 'smarthome-advisor',
    guideVersion: GUIDE_VERSION,
    confirmed: confirmed === true,
    fingerprint,
    demand: collectDemand(demand || answers),
    rawAnswers: answers,
    diagramConfirms,
    capturedAt: new Date().toISOString()
  };
}

/** 校验并抽取凭据里的 demand；未确认 / 版本不符 / 字段非法一律拒绝，绝不静默兜底。 */
export function validateIntakeToken(token) {
  if (!token || typeof token !== 'object') return { ok: false, error: '凭据为空' };
  if (token.app !== 'smarthome-advisor') return { ok: false, error: '凭据不是本顾问生成' };
  if (token.guideVersion !== GUIDE_VERSION) return { ok: false, error: `凭据版本不符（需要 v${GUIDE_VERSION}）` };
  if (token.confirmed !== true) return { ok: false, error: '客户尚未点「按这个方向继续」，不能出方案（确认门 I8）' };
  const d = token.demand;
  if (!d || typeof d !== 'object') return { ok: false, error: '凭据缺少需求字段' };
  for (const [key, values] of Object.entries(ENUMS)) {
    if (d[key] !== undefined && !values.includes(d[key])) return { ok: false, error: `凭据字段 ${key} 取值非法：${d[key]}` };
  }
  if (d.budget !== undefined && d.budget !== null && (!isFinite(Number(d.budget)) || Number(d.budget) <= 0)) {
    return { ok: false, error: '凭据预算必须为正数或空' };
  }
  return {
    ok: true,
    demand: collectDemand(d),
    note: token.fingerprint ? `凭据来自图纸指纹 ${token.fingerprint}` : '凭据未带图纸指纹'
  };
}

const safeJson = (x) => JSON.stringify(x).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/**
 * 渲染自包含引导对话客户页。所有来自图纸的文字经 esc；注入的 JSON 经 safeJson 转义。
 * 页面内 JS 用同一份字段定义与映射口径，Node 与浏览器零漂移（I9）。
 */
export function renderGuidePage(guide, meta = {}) {
  const title = meta.title || '您家的全屋智能 · 3 分钟聊聊怎么用';
  const data = {
    fields: guide.fields,
    modes: guide.modes,
    observation: {
      lead: guide.observation.lead,
      facts: guide.observation.facts,
      lifeNotes: guide.observation.lifeNotes,
      roomCount: guide.observation.roomCount,
      areaM2: guide.observation.areaM2
    },
    diagramQuestions: guide.diagramQuestions,
    boundary: guide.boundary,
    fingerprint: guide.fingerprint,
    version: guide.version
  };
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{font:16px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#26313a;background:#f2f6f5;margin:0;padding:18px 14px 40px}
.wrap{max-width:720px;margin:0 auto}h1{font-size:22px;color:#1d4d47;margin:4px 0 6px}.sub{color:#6b7a80;font-size:14px;margin-bottom:18px}
.card{background:#fff;border:1px solid #e2e9e7;border-radius:16px;padding:20px 18px;box-shadow:0 6px 24px rgba(38,49,58,.05);margin-bottom:14px}
.bubble{background:#eef5f2;border-radius:12px;padding:14px 16px;margin:10px 0;color:#2b3d3f}
.bubble b{color:#1d4d47}.life p{margin:6px 0;color:#41525a}
.q{font-size:17px;font-weight:600;color:#1d4d47;margin:6px 0 12px}
.opts{display:grid;gap:9px}.opt{display:block;width:100%;text-align:left;border:1px solid #d8e3df;background:#fff;border-radius:11px;padding:11px 14px;font-size:15px;color:#33424a;cursor:pointer}
.opt:hover{border-color:#4a9d8e;background:#f6fbf9}.opt .note{display:block;font-size:12.5px;color:#8a989d;margin-top:2px}
.skip{margin-top:10px;background:none;border:none;color:#4a8f83;font-size:14px;cursor:pointer;text-decoration:underline}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.btn{border:none;border-radius:10px;padding:11px 18px;font-size:15px;cursor:pointer}
.btn.primary{background:#1d4d47;color:#fff}.btn.ghost{background:#eef3f1;color:#3a5450}
.modes{display:grid;gap:10px}.mode{border:1px solid #d8e3df;border-radius:12px;padding:12px 14px;background:#fff;cursor:pointer;text-align:left}
.mode b{display:block;color:#1d4d47;font-size:16px}.mode span{font-size:13px;color:#7b8a8f}
.progress{font-size:12.5px;color:#93a0a5;margin:6px 0 12px}
.echo li{margin:7px 0 7px 16px;color:#37464e}.warn{background:#fff8ec;border:1px solid #f0dcb8;border-radius:10px;padding:12px 14px;color:#7a5a22;font-size:13.5px;margin-top:12px}
.boundary li{font-size:13px;color:#6b7a80;margin:5px 0}.gate{background:#1d4d47;color:#fff;border-radius:12px;padding:16px 18px;margin-top:16px}
.token{width:100%;min-height:120px;font:12.5px/1.5 ui-monospace,Menlo,Consolas,monospace;border:1px solid #d8e3df;border-radius:9px;padding:10px;color:#2b3d3f;background:#fafcfb}
.foot{font-size:12px;color:#93a0a5;text-align:center;margin-top:16px}
@media(max-width:520px){h1{font-size:20px}.card{padding:16px 14px}.opt{padding:12px}}
</style></head><body><div class="wrap">
<div class="card"><h1>${esc(title)}</h1><div class="sub">先讲我看到什么，再一问一问听您说；约 3 分钟，随时可以停。</div><div id="app"></div></div>
<div class="foot">观察只来自图纸可读到的事实 · 不预设住户 · 图上没有的不编 · 不联网</div>
</div>
<script id="guideData" type="application/json">${safeJson(data)}</script>
<script>
(function(){
'use strict';
var D=JSON.parse(document.getElementById('guideData').textContent);
var app=document.getElementById('app');
var S={mode:null,step:0,answers:{},confirms:{},phase:'modes'};
var defs=D.fields, byId={};defs.forEach(function(f){byId[f.id]=f;});
function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function esc(s){return h(s);}
function pick(key,def){var en={stage:['rough','finished'],family:['none','elderly','child','both'],focus:['none','security','comfort','lighting','energy','health'],tier:['economy','standard','premium'],eco:['none','xiaomi','huawei','apple','tuya']};var v=S.answers[key];return en[key]&&en[key].indexOf(v)>=0?v:def;}
function collect(){var b=S.answers.budget;var n=(b===''||b==null)?null:Number(b);return {captureMode:S.mode||'l1',stage:pick('stage','rough'),family:pick('family','none'),focus:pick('focus','none'),tier:pick('tier','standard'),eco:pick('eco','none'),budget:(n&&isFinite(n)&&n>0)?n:null,noCurtain:S.answers.noCurtain==='true'||S.answers.noCurtain===true};}
function nameOf(){var m={stage:{rough:'毛坯 / 还没装',finished:'已经住进来了'},family:{none:'就自己 / 两个人',elderly:'有老人',child:'有小孩',both:'老人小孩都有'},focus:{none:'都行',security:'安全看家',comfort:'住着舒服',lighting:'灯光氛围',energy:'省电省心',health:'老人照护'},tier:{economy:'够用就好',standard:'标准一点',premium:'体验更好'},eco:{none:'无偏好',xiaomi:'米家',huawei:'华为',apple:'Apple',tuya:'涂鸦'}};return m;}
function describe(d){var a=S.answers,n=nameOf(),o=[];function line(k,t){o.push(t+'：'+n[k][d[k]]+(a[k]===undefined||a[k]===''?'（按常见值，可改）':''));}line('stage','房子情况');line('family','常住');line('focus','最在意');line('tier','档位');o.push('窗帘电机：'+(d.noCurtain?'先不装':'可以要')+(a.noCurtain===undefined?'（按常见值，可改）':''));if(a.eco!==undefined&&a.eco!=='')o.push('生态：'+n.eco[d.eco]+'（只标兼容，不改价）');if(d.budget!==null)o.push('预算上限：约 '+d.budget+' 元（只做提示，不改方案与价格）');return o;}
function token(confirmed){var d=collect();return {app:'smarthome-advisor',guideVersion:D.version,confirmed:confirmed===true,fingerprint:D.fingerprint,demand:d,rawAnswers:JSON.parse(JSON.stringify(S.answers)),diagramConfirms:JSON.parse(JSON.stringify(S.confirms)),capturedAt:new Date().toISOString()};}
function go(phase){S.phase=phase;S.step=0;render();}
function chooseModes(){var html='<div class="q">先选一种聊法（随时可以换）：</div><div class="modes">';D.modes.forEach(function(m){html+='<button class="mode" data-m="'+h(m.id)+'"><b>'+h(m.title)+'</b><span>'+h(m.desc)+'</span></button>';});html+='</div>';app.innerHTML=html;[].forEach.call(app.querySelectorAll('[data-m]'),function(b){b.onclick=function(){S.mode=b.getAttribute('data-m');go('intro');};});}
function intro(){var o=D.observation;var html='<div class="progress">第 1 步 · 先给后问</div><div class="bubble"><b>我看到的这套房子</b><br>'+h(o.lead)+' 读到 <b>'+h(o.roomCount)+' 个空间、约 '+h(o.areaM2)+' m²</b>。</div>';html+='<div class="bubble life">';o.facts.forEach(function(f){html+='<p>· '+h(f)+'</p>';});html+='</div><div class="bubble life"><b>从布局上我的初步感受</b>';o.lifeNotes.forEach(function(n){html+='<p>'+h(n)+'</p>';});html+='</div>';html+='<div class="row"><button class="btn primary" id="next">嗯，接着问</button></div>';app.innerHTML=html;document.getElementById('next').onclick=function(){go(D.diagramQuestions.length?'diagram':'field');};}
function diagram(){var q=D.diagramQuestions[S.step];var html='<div class="progress">第 2 步 · 图纸确认 '+(S.step+1)+'/'+D.diagramQuestions.length+'</div><div class="q">'+h(q)+'</div>';html+='<div class="opts"><button class="opt" data-c="yes">对，就按这样</button><button class="opt" data-c="no">不太对，顾问跟我核对</button><button class="opt" data-c="unsure">不确定，先按常见值</button></div>';app.innerHTML=html;[].forEach.call(app.querySelectorAll('[data-c]'),function(b){b.onclick=function(){S.confirms[String(S.step)]=b.getAttribute('data-c');S.step++;if(S.step>=D.diagramQuestions.length)go('field');else render();};});}
function fields(){var list=(S.mode==='l3')?defs:[defs[1],defs[2],defs[0],defs[3],defs[5],defs[6]];var f=list[S.step];var title=(S.mode==='l1'?f.life:f.label);var html='<div class="progress">第 '+(D.diagramQuestions.length?3:2)+' 步 · 需求 '+(S.step+1)+'/'+list.length+'</div><div class="q">'+h(title)+(S.mode==='l2'?' <span style="font-size:13px;color:#93a0a5">（'+h(f.label)+'）</span>':'')+'</div><div class="opts">';f.options.forEach(function(op){html+='<button class="opt" data-v="'+h(op.value)+'">'+h(op.label)+(op.note?'　<span class="note">'+h(op.note)+'</span>':'')+'</button>';});html+='</div><button class="skip" id="skip">跳过，按常见值（'+h(f.options.filter(function(op){return op.value===f.default;}).map(function(op){return op.label;})[0]||'默认')+'）</button>';app.innerHTML=html;[].forEach.call(app.querySelectorAll('[data-v]'),function(b){b.onclick=function(){S.answers[f.field]=b.getAttribute('data-v');nextField(list);};});document.getElementById('skip').onclick=function(){delete S.answers[f.field];nextField(list);};}
function nextField(list){S.step++;if(S.step>=list.length){if(S.mode==='l3'&&S.answers.budget===undefined){}go('echo');}else render();}
function echo(){var d=collect(),lines=describe(d);var html='<div class="progress">第 '+(D.diagramQuestions.length?4:3)+' 步 · 回显确认</div><div class="q">我理解成这样，对吗？不对可以点「改」重选。</div><ul class="echo">';lines.forEach(function(x){html+='<li>'+h(x)+'</li>';});html+='</ul>';var extra=D.boundary.slice(0,2).map(function(x){return '<div class="warn">'+h(x)+'</div>';}).join('');html+=extra+'<div class="row"><button class="btn primary" id="ok">对，就按这个方向继续</button><button class="btn ghost" id="back">我要改</button></div>';app.innerHTML=html;document.getElementById('ok').onclick=function(){go('gate');};document.getElementById('back').onclick=function(){S.step=0;go(D.diagramQuestions.length?'diagram':'field');};}
function gate(){var t=token(true);var NL=String.fromCharCode(10);var text='【我家的使用需求 · 请据此出方案】'+NL+collect().tier+NL+describe(collect()).map(function(x){return '- '+x;}).join(NL)+NL+'（图纸确认：'+Object.keys(S.confirms).map(function(k){return '第'+(Number(k)+1)+'点 '+S.confirms[k];}).join('、')+'）'+NL+'确认：按这个方向继续';var json=JSON.stringify(t,null,2);var html='<div class="progress">第 '+(D.diagramQuestions.length?5:4)+' 步 · 确认门</div><div class="gate"><b>方向已确认</b><br>请把下面的<b>结构化凭据</b>复制发给顾问 / 智能体——顾问要凭它才能出方案与 3D 效果，只发上面那段话术是不够的。在那之前不会先报价。您也可以不发，这一段留在您自己手里。</div>';html+='<div class="card" style="margin-top:14px"><div class="q">给智能体的结构化凭据（必复制，顾问据此出方案）</div><textarea class="token" id="json" readonly>'+h(json)+'</textarea><div class="row"><button class="btn primary" id="copy">复制凭据</button></div></div>';html+='<details class="card"><summary>给顾问的话（选填，人读辅助，不能代替凭据）</summary><textarea class="token" id="txt" readonly>'+h(text)+'</textarea><div class="row"><button class="btn ghost" id="copyj">复制这段话</button></div></details>';html+='<h2 style="font-size:16px;color:#1d4d47;margin:18px 0 8px">这一页的边界</h2><ul class="boundary">';D.boundary.forEach(function(b){html+='<li>'+h(b)+'</li>';});html+='</ul><div class="warn">下一步由顾问接手：拿到您的确认后才会出设备清单、方案与 3D 效果。这一步不产生任何价格承诺。</div>';app.innerHTML=html;function cp(id,btn){var el=document.getElementById(id);try{el.select();document.execCommand('copy');btn.textContent='已复制 ✓';}catch(e){btn.textContent='请长按选择复制';}}document.getElementById('copy').onclick=function(){cp('json',this);};document.getElementById('copyj').onclick=function(){cp('txt',this);};}
function render(){if(S.phase==='intro')intro();else if(S.phase==='diagram')diagram();else if(S.phase==='field')fields();else if(S.phase==='echo')echo();else if(S.phase==='gate')gate();else chooseModes();}
render();
})();
</script></body></html>`;
}
