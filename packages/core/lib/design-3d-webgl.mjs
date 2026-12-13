/**
 * 真 3D 可漫游渲染（WebGL / Three.js）
 *
 * 与 design-3d.mjs 的关系：
 *   - 共用同一份 design 数据（房间、灯位、灯带、窗帘、空调、六场景）与 roomState 口径
 *   - 本模块只负责「呈现」：墙线拉伸成立体墙、栅格拼真实地板、设备体块、三种视角
 *   - 不参与报价、不改 Solution、不碰公开区
 *
 * 交付形态：单文件自包含 HTML（Three.js r128 UMD 内联，约 1 MB），
 *   file:// 双击可看、零外部请求；WebGL 不可用时回退到内联的 2.5D SVG 户型图。
 *
 * 诚实分层（页面原样保留）：
 *   【图纸实测】墙线、地板栅格轮廓、房间名点位、可识别灯位与灯带线段
 *   【规则示意】层高、门窗位置、家具体块、空调机位、灯具角色与场景联动
 *   【效果示意】光斑 / 光锥 / 出风不是照度或气流计算
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { roomState as roomStateFn } from './design-3d.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const THREE_PATH = path.join(HERE, 'vendor', 'three.min.js');

/** 把函数体安全地注入浏览器端（纯函数，无闭包外部依赖） */
function injectFn(name, fn) {
  return `var ${name} = ${fn.toString()};`;
}

/**
 * 生成自包含 3D 可漫游页面。
 * @param {object} design buildDesign() 的输出
 * @param {object} meta { title, demand } —— demand 为初始客户需求
 */
export function renderWebGLPage(design, meta = {}) {
  const threeSrc = fs.readFileSync(THREE_PATH, 'utf8');
  const data = JSON.stringify({ base: design, demand: meta.demand || design.demand || {} });
  const fallback = meta.fallbackSvg || '';
  const title = meta.title || '全屋智能方案（基于 CAD 图纸）';

  // 浏览器端需要的纯函数，从 Node 端注入，保证口径单一
  const fnsSrc = [
    injectFn('clamp', (n, a, b) => Math.max(a, Math.min(b, n))),
    injectFn('center', (poly) => {
      if (!poly || !poly.length) return [0, 0];
      const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }),
    injectFn('cctColor', (k) => {
      if (!k) return '#3a4250';
      const stops = [[2200, [255, 176, 92]], [2700, [255, 196, 122]], [3000, [255, 210, 148]],
        [3500, [255, 225, 180]], [4000, [240, 236, 224]], [5000, [214, 232, 255]]];
      let a = stops[0], b = stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i++) if (k >= stops[i][0] && k <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
      if (k <= stops[0][0]) { a = b = stops[0]; }
      if (k >= stops[stops.length - 1][0]) { a = b = stops[stops.length - 1]; }
      const t = b[0] === a[0] ? 0 : (k - a[0]) / (b[0] - a[0]);
      const rgb = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * t));
      return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
    }),
    injectFn('normalizeDemand', (raw = {}) => {
      const defs = { tier: ['economy', 'standard', 'premium'], tone: ['warm', 'neutral', 'cool'], focus: ['none', 'elderly', 'child', 'movie', 'sleep'] };
      const pick = (k, def) => (defs[k] || []).includes(raw[k]) ? raw[k] : def;
      return { tier: pick('tier', 'standard'), tone: pick('tone', 'warm'), focus: pick('focus', 'none'), noCurtain: !!raw.noCurtain };
    }),
    injectFn('roomState', roomStateFn),
    injectFn('applyDemandLite', (design, rawDemand = {}) => {
      const d = normalizeDemand(rawDemand);
      const TONE_SHIFT = { warm: -350, neutral: 0, cool: 650 };
      const rooms = design.rooms.map((r0) => {
        const r = { ...r0, lamps: r0.lamps.map((l) => ({ ...l })), strips: r0.strips.map((s) => ({ ...s })) };
        const base = r.lamps[0]?.p || r.box?.center || center(r.polygon);
        if (d.tier === 'economy') {
          r.lamps = r.lamps.filter((l, i) => i === 0 || l.source === 'measured' || l.role === '起夜地脚灯');
          r.curtain = 0;
        } else if (d.tier === 'premium') {
          if (['living', 'bedroom', 'study'].includes(r.type)) {
            r.lamps.push({ p: [base[0] - 1200, base[1] - 900], role: '氛围辅助照明', channel: 'down', approx: true, source: 'rule', kind: 'rule' });
          }
          if (['living', 'bedroom'].includes(r.type)) r.strips.push({ a: null, b: null, approx: true, source: 'rule', note: '高配档增补灯带（示意走向）' });
        }
        if (d.focus === 'elderly' && ['bedroom', 'bath', 'living', 'hall'].includes(r.type)) {
          r.lamps.push({ p: [base[0] + 900, base[1] + 900], role: '起夜地脚灯', channel: 'night', approx: true, source: 'rule', kind: 'rule' });
        }
        if (d.noCurtain) r.curtain = 0;
        return r;
      });
      let scenes = design.scenes.map((s) => ({ ...s, st: { ...s.st, cct: s.st.cct ? clamp(s.st.cct + TONE_SHIFT[d.tone], 2200, 5000) : 0 } }));
      const tune = (id, patch) => { scenes = scenes.map((s) => s.id === id ? { ...s, st: { ...s.st, ...patch } } : s); };
      if (d.focus === 'elderly') { tune('night', { night: .55, strip: .18 }); tune('sleep', { night: .2 }); }
      else if (d.focus === 'child') { scenes = scenes.map((s) => ({ ...s, st: { ...s.st, main: Math.min(s.st.main, .85) } })); tune('sleep', { night: .18, strip: .06 }); }
      else if (d.focus === 'movie') tune('movie', { main: .06, down: 0, strip: .5 });
      else if (d.focus === 'sleep') { tune('sleep', { strip: .02, night: .08 }); tune('home', { main: .7 }); }
      return { ...design, rooms, scenes, demand: d };
    })
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>整屋 3D 漫游 · ${title}</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}body{margin:0;background:#f2f3f1;color:#26333f;font-family:"Microsoft YaHei","PingFang SC",sans-serif;font-size:13px}
.wrap{max-width:1500px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:0 0 4px}.muted{color:#6b7b8c}.tiny{font-size:11px}
.card{background:#fff;border:1px solid #e4e7e5;border-radius:10px;padding:11px 13px;margin-bottom:10px;box-shadow:0 1px 2px rgba(30,40,45,.03)}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
label{font-size:12px;color:#5c6874}select{font:inherit;padding:5px 8px;border:1px solid #d7dddd;border-radius:6px;background:#fafbfa;color:#33404d}
button{font:inherit;cursor:pointer;border:1px solid #d7dddd;background:#fafbfa;color:#435162;border-radius:6px;padding:6px 12px}
button.on{background:#3f6f8c;color:#fff;border-color:#3f6f8c}
button:disabled{opacity:.45;cursor:not-allowed}
.stat{display:inline-flex;flex-direction:column;min-width:82px;padding:5px 9px;background:#f7f8f6;border:1px solid #e9ece9;border-radius:7px}
.stat span{font-size:11px;color:#85909a}.stat b{font-size:16px;color:#33536b}
.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:#6b7885;margin-top:8px}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:4px;vertical-align:-1px}
.grid{display:grid;grid-template-columns:216px 1fr;gap:10px}
#rooms{display:flex;flex-direction:column;gap:4px;max-height:390px;overflow:auto}
.rbtn{text-align:left;padding:7px 9px}.rbtn small{display:block;color:#8a949e;font-size:10px}
.mview{display:none}
#stage{position:relative;background:linear-gradient(180deg,#e9edee,#f5f6f5);border:1px solid #dde3e2;border-radius:10px;overflow:hidden;min-height:520px}
canvas{display:block;width:100%;height:100%;touch-action:none}
#tip{position:absolute;left:12px;bottom:10px;background:rgba(255,255,255,.88);border:1px solid #e0e5e5;border-radius:7px;padding:5px 9px;font-size:11px;color:#5b6a76;pointer-events:none;max-width:66%}
#hud{position:absolute;right:12px;top:10px;background:rgba(255,255,255,.9);border:1px solid #e0e5e5;border-radius:8px;padding:7px 9px;font-size:11px;min-width:136px;line-height:1.6}
#hud b{color:#2c6282}
#compass{position:absolute;left:12px;top:10px;width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.9);border:1px solid #d8e0e0;box-shadow:0 1px 4px rgba(0,0,0,.06);pointer-events:none}
#compass svg{display:block;width:100%;height:100%}
#pad{display:none;position:absolute;right:10px;bottom:10px;grid-template-columns:repeat(3,40px);grid-template-rows:repeat(2,40px);gap:4px}
#pad button{padding:0;font-size:16px;background:rgba(255,255,255,.92);border-radius:8px;touch-action:none;min-height:0}
#pad button[data-k=w]{grid-column:2;grid-row:1}#pad button[data-k=a]{grid-column:1;grid-row:2}#pad button[data-k=s]{grid-column:2;grid-row:2}#pad button[data-k=d]{grid-column:3;grid-row:2}
#fallback{padding:26px;text-align:center;line-height:1.8}
#fallback svg{max-width:100%;height:auto;border:1px solid #e4e7e5;border-radius:8px;background:#fff}
.note{line-height:1.85;font-size:12px}.warn{color:#a76b2a}.ok{color:#26805a}
@media(max-width:760px){
 .wrap{padding:10px}h1{font-size:17px}
 .grid{display:flex;flex-direction:column}
 .grid>div:first-child{order:2}.grid>div:last-child{order:1}
 .mview{display:flex}
 #rooms{flex-direction:row;overflow-x:auto;max-height:none;padding-bottom:4px}
 .rbtn{flex:0 0 auto;min-width:106px;min-height:44px;font-size:12px}
 #stage{min-height:56vh}
 #hud{min-width:0;font-size:10px;padding:5px 7px;right:8px;top:8px}
 #compass{left:8px;top:8px;width:40px;height:40px}
 #tip{font-size:10px;left:8px;bottom:8px}
 #pad{display:none}#stage.walk-mode #pad{display:grid}
 button{min-height:40px;padding:7px 11px}
 select{min-height:36px}
 .stat{min-width:74px}
}
</style></head><body><div class="wrap">
<h1>整屋 3D 漫游 · 从客户需求到全屋效果</h1>
<div class="muted">${title}　·　三种视角看同一套房，六个场景整屋一起变。改需求即时重画，图纸实测的部分不会被动到</div>

<div class="card" style="margin-top:12px">
<div class="row">
<label>预算 <select id="d-tier"><option value="economy">经济档</option><option value="standard">标准档</option><option value="premium">高配档</option></select></label>
<label>色温 <select id="d-tone"><option value="warm">暖光</option><option value="neutral">中性</option><option value="cool">偏冷</option></select></label>
<label>关注 <select id="d-focus"><option value="none">无特别</option><option value="elderly">家有老人</option><option value="child">小孩</option><option value="movie">观影</option><option value="sleep">睡眠</option></select></label>
<label class="chk"><input type="checkbox" id="d-nocurtain">不装窗帘电机</label>
<span style="flex:1"></span>
<button id="play">▶ 自动轮播</button>
</div>
<div class="row" style="margin-top:10px"><div id="stats"></div></div>
<div class="legend">
<span><i class="dot" style="background:#4a90d9"></i>图纸实测墙线 / 地板</span>
<span><i class="dot" style="background:#b9a78f"></i>图纸实测家具平面轮廓（高度为示意）</span>
<span><i class="dot" style="background:#e0a34a"></i>规则示意（门窗 / 空调机位 / 灯位补位）</span>
<span><i class="dot" style="background:#d9685a"></i>灯位：实测实心 / 补位空心</span>
<span><i class="dot" style="background:#c1584a"></i>入户门（红箭头）/ 指北针 N</span>
<span class="muted">上北下南左西右东 · 层高 2.8 m 为示意</span>
</div>
</div>

<div class="grid">
<div class="card" style="margin:0">
<div class="row" style="margin-bottom:8px">
<button id="v-overview" class="on">俯瞰全屋</button><button id="v-room">进入房间</button><button id="v-walk">步行模式</button>
</div>
<div class="muted tiny" style="margin-bottom:8px">俯瞰默认正北朝上 · 拖拽旋转 / 滚轮或双指缩放　·　步行：WASD 或屏幕方向键移动 + 拖拽转头</div>
<div id="rooms"></div>
<div class="row" style="margin-top:10px"><button id="back">返回俯瞰</button></div>
</div>
<div>
<div class="card" style="margin-bottom:8px">
<div class="row" id="scenes"></div>
<div class="row mview" style="margin-top:8px"><button data-v="overview" class="on">俯瞰全屋</button><button data-v="room">进入房间</button><button data-v="walk">步行模式</button><span class="muted tiny">手机：单指拖动旋转 · 双指缩放 · 步行用方向键</span></div>
</div>
<div id="stage">
<div id="hud"></div>
<div id="compass" title="指北针：始终指向图纸北方（CAD +Y）"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="rgba(255,255,255,.92)" stroke="#d8e0e0"/><g id="cneedle" transform="rotate(0 22 22)"><path d="M22 5 L25.5 22 L22 19 L18.5 22 Z" fill="#c1584a"/><text x="22" y="15" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">N</text><path d="M22 39 L18.5 22 L22 25 L25.5 22 Z" fill="#9aa8b2"/></g></svg></div>
<div id="pad"><button data-k="w" aria-label="前进">↑</button><button data-k="a" aria-label="左移">←</button><button data-k="s" aria-label="后退">↓</button><button data-k="d" aria-label="右移">→</button></div>
<div id="tip">俯瞰全屋 · 点击房间可进入</div>
<div id="fallback" style="display:none">${fallback}</div>
</div>
<div class="card" style="margin-top:8px"><div id="desc"></div></div>
</div>
</div>

<div class="card note" style="margin-top:12px">
<b>数据分层，别混着说：</b><br>
<b class="ok">图纸实测</b>：墙线（${design.footprint?.walls?.length || 0} 条）、地板轮廓（${design.footprint?.segCount || 0} 段）、房间名点位、可识别灯位与灯带线段${design.summary?.furnitureShapes ? `、家具平面轮廓（${design.summary.furnitureShapes} 个形状 / ${design.summary.furnitureStrokes || 0} 条线稿，来自 FURNITURE 等图层）` : ''}。<br>
<b class="warn">规则示意</b>：层高 2.8 m、门窗位置、<b>入户门具体位置</b>（图纸无门图层，按南侧外墙缺口推断）、家具的<b>高度与配色</b>（图纸只给平面轮廓）、空调机位、灯具角色、色温亮度与场景联动 —— 图纸没有这些数据，不按实测讲。<br>
<b>方位口径</b>：上北下南 · 左西右东。由图纸中「北次卧 / 南次卧」标注核对 CAD +Y 为北；俯瞰默认正北朝上，指北针随视角实时回正。<br>
<b>效果示意</b>：光斑 / 光锥 / 出风是视觉表达，不是照度或配光计算；房间分界按房间名就近切分，是示意线、不是隔墙。<br>
<b class="warn">必须复核</b>：${(design.provenance?.caveat || '灯位部分为规则补位').replace(/</g, '&lt;')}<br>
<span class="tiny muted">原始 CAD 不进本页、不上传、不联网；单文件自包含，零外部资源，可直接作为附件发送。</span>
</div>
</div>

<script>${threeSrc}</script>
<script>
${fnsSrc}
var D = ${data};
(function(){
'use strict';
// 图纸文字（房间名 / 场景名 / 描述）来自 DXF 标注，拼 innerHTML 前必须转义，防注入。
// 这里用局部函数，避免和 lib/core.mjs 的 esc 重复注入到页面。
function escHTML(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
var host = document.getElementById('stage');
var hud = document.getElementById('hud');
var tip = document.getElementById('tip');
var fb = document.getElementById('fallback');
var cur = null, renderer = null, scene = null, camera = null;
var view = 'overview', sceneId = 'home', rid = 0, timer = null;
var demand = Object.assign({}, D.demand);
var dyn = null, roomPick = [], lampRefs = [], curtainRefs = [], acRefs = [], furRooms = 0, wallRefs = [];
var S = 0.001, ox = 0, oy = 0, gxMin = 0, gyMin = 0, cell = 1, centerPt = [0,0,0];
// 正北朝上：相机位于图纸 +Y(北) 一侧回看，屏幕上方对应 CAD +Y
var inside = new Set(), orbit = { theta:Math.PI/2, phi:1.02, r:20, tx:0, ty:0, tz:0 }, pinching = false;
var walk = { yaw:0, pitch:0, keys:{}, pos:[0,1.6,0] };
var drag = null, desired = { pos:[0,0,0], look:[0,0,0] }, camNow = { pos:[0,0,0], look:[0,0,0] };
var THREE3 = window.THREE;

function wx(x){ return (x - ox) * S; }
// CAD +Y = 北 → 世界 -Z = 北，屏幕上方（-Z）即北方，满足上北下南
function wz(y){ return -(y - oy) * S; }
function key(gx,gy){ return gx + ',' + gy; }
function gridAt(worldX,worldZ){ return [Math.floor(worldX/S/cell), Math.floor(-worldZ/S/cell)]; }

/** 用 canvas 生成始终朝向相机的文字标签（房间名 / 入户门 / 方位） */
function labelSprite(text, color, bg, scale){
  var c=document.createElement('canvas'); c.width=256; c.height=64;
  var x=c.getContext('2d');
  if(bg){ x.fillStyle=bg; x.fillRect(2,6,252,52); }
  x.font='bold 30px "Microsoft YaHei","PingFang SC",sans-serif';
  x.textAlign='center'; x.textBaseline='middle'; x.fillStyle=color||'#4a5b6b';
  x.fillText(text,128,33);
  var tex=new THREE3.CanvasTexture(c); tex.minFilter=THREE3.LinearFilter;
  var sp=new THREE3.Sprite(new THREE3.SpriteMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false}));
  sp.scale.set(scale||2.4,(scale||2.4)/4,1); sp.renderOrder=12;
  return sp;
}

/** 俯瞰时墙降为矮墙（不挡房间/家具），进房间与步行恢复全高 */
function setWallHeight(h){
  wallRefs.forEach(function(o){
    o.mesh.scale.y=h/2.8; o.mesh.position.y=h/2;
    o.cap.position.y=h; o.cap.visible=true; // 矮墙顶盖即清晰户型轮廓线
  });
}

function buildStatic(){
  var fp = D.base.footprint;
  cell = fp?.cell || 1; ox = fp?.origin?.[0] || 0; oy = fp?.origin?.[1] || 0;
  scene = new THREE3.Scene(); scene.background = new THREE3.Color('#eaeeed');
  scene.add(new THREE3.AmbientLight(0xffffff, .74));
  var hemi = new THREE3.HemisphereLight(0xf4f7f6, 0xb6b2aa, .44); scene.add(hemi);
  var sun = new THREE3.DirectionalLight(0xfff6ea, .28); sun.position.set(30,60,20); scene.add(sun);

  camera = new THREE3.PerspectiveCamera(52, 1, .1, 500);
  renderer = new THREE3.WebGLRenderer({ antialias:true, alpha:false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio||1));
  renderer.domElement.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('wheel', onWheel, { passive:false });
  renderer.domElement.addEventListener('touchstart', onTouchStart, { passive:true });
  renderer.domElement.addEventListener('touchmove', onTouchMove, { passive:false });
  renderer.domElement.addEventListener('touchend', onTouchEnd);
  renderer.domElement.addEventListener('touchcancel', onTouchEnd);
  window.addEventListener('resize', resize);
  host.insertBefore(renderer.domElement, hud);
  resize();

  if (!fp || !fp.segs || !fp.segs.length) return;
  gxMin = Infinity; gyMin = Infinity; var gxMax = -Infinity, gyMax = -Infinity;
  fp.segs.forEach(function(s){ gxMin=Math.min(gxMin,s[1]); gxMax=Math.max(gxMax,s[2]); gyMin=Math.min(gyMin,s[0]); gyMax=Math.max(gyMax,s[0]); });
  centerPt = [wx(ox + (gxMin+gxMax)/2*cell), 0, wz(oy + (gyMin+gyMax)/2*cell)];
  orbit.tx=centerPt[0]; orbit.tz=centerPt[2];
  var floorG = new THREE3.Group(); scene.add(floorG); roomPick = [];
  // 收敛为暖灰米色单色系：房间靠文字标签区分，不再靠 10 种颜色拼布
  var roomColor = { living:0xe9e6df, bedroom:0xe5e1d9, kitchen:0xe6e8e4, bath:0xe4e9e8, study:0xe8e5dd, balcony:0xe7ebe3, storage:0xe6e5e0, hall:0xe9e9e6, dining:0xe8e5dd, other:0xe7e8e5 };
  var byRoom = {};
  fp.segs.forEach(function(s){
    var gy=s[0], gx0=s[1], gx1=s[2], rid0=s[3];
    (byRoom[rid0] ||= []).push([gy,gx0,gx1]);
    for (var g=gx0; g<=gx1; g++) inside.add(key(g,gy));
  });
  Object.keys(byRoom).forEach(function(rid0){
    var rooms = D.base.rooms.filter(function(r){ return r.id === +rid0; });
    var r0 = rooms[0];
    if (r0 && r0.box && r0.box.center){
      var lab=labelSprite(r0.name,'#52616f','rgba(255,255,255,.84)',Math.min(2.5,Math.max(1.4,(wx(r0.box.max[0])-wx(r0.box.min[0]))*.42)));
      lab.position.set(wx(r0.box.center[0]),.10,wz(r0.box.center[1])); scene.add(lab);
    }
    var col = roomColor[r0?.type] || 0xe7e8e5;
    var mat = new THREE3.MeshLambertMaterial({ color:col, side:THREE3.DoubleSide });
    byRoom[rid0].forEach(function(s){
      var x0=wx(ox+s[1]*cell), x1=wx(ox+(s[2]+1)*cell), z0=wz(oy+s[0]*cell), z1=wz(oy+(s[0]+1)*cell);
      var geo = new THREE3.PlaneGeometry(x1-x0, z1-z0);
      var m = new THREE3.Mesh(geo, mat); m.rotation.x = -Math.PI/2;
      m.position.set((x0+x1)/2, .02, (z0+z1)/2); m.userData.roomId=+rid0;
      floorG.add(m); roomPick.push(m);
    });
  });
  // 图纸真实墙线：俯瞰降为 0.55m 矮墙（不挡房间与家具），进房间/步行恢复 2.8m
  var wallMat = new THREE3.MeshLambertMaterial({ color:0xdcd9d1 });
  var capMat = new THREE3.MeshBasicMaterial({ color:0x88959c });
  var WH = 2.8, WT = .12;
  wallRefs=[];
  // 墙线已在 parse-real 里按目标图/目标排过滤（含贴边外墙），这里只滤掉过短噪点
  (fp.walls||[]).forEach(function(w){
    var x1=wx(w[0]), z1=wz(w[1]), x2=wx(w[2]), z2=wz(w[3]);
    if (Math.hypot(x2-x1,z2-z1) < .15) return;
    var len=Math.hypot(x2-x1,z2-z1), ang=Math.atan2(z2-z1,x2-x1);
    var g=new THREE3.BoxGeometry(len,WH,WT);
    var m=new THREE3.Mesh(g,wallMat); m.position.set((x1+x2)/2,WH/2,(z1+z2)/2); m.rotation.y=-ang;
    scene.add(m);
    var cap=new THREE3.Mesh(new THREE3.BoxGeometry(len,.05,WT+.05),capMat);
    cap.position.set((x1+x2)/2,WH,(z1+z2)/2); cap.rotation.y=-ang; scene.add(cap);
    wallRefs.push({mesh:m,cap:cap});
  });
  addMarkers(fp);
  setWallHeight(view==='overview'?.55:2.8);
}

/** 入户门、东南西北标记：门位按南侧外墙最大缺口推断，明确标示意 */
function addMarkers(fp){
  var xs=[],zs=[];
  (fp.walls||[]).forEach(function(w){ xs.push(wx(w[0]),wx(w[2])); zs.push(wz(w[1]),wz(w[3])); });
  if(!xs.length) return;
  var minX=Math.min.apply(null,xs),maxX=Math.max.apply(null,xs),minZ=Math.min.apply(null,zs),maxZ=Math.max.apply(null,zs);
  var cx=(minX+maxX)/2, cz=(minZ+maxZ)/2;
  // 北=-Z / 南=+Z / 东=+X / 西=-X
  [['北 N',cx,minZ-1.1,'#b04f43'],['南 S',cx,maxZ+1.1,'#5b6b78'],['东 E',maxX+1.1,cz,'#5b6b78'],['西 W',minX-1.1,cz,'#5b6b78']].forEach(function(a){
    var sp=labelSprite(a[0],'#fff',a[3],1.7); sp.position.set(a[1],.7,a[2]); scene.add(sp);
  });
  // 入户门：南侧外墙最长线段的中点（图纸无门图层，标为示意）
  var south=(fp.walls||[]).map(function(w){return {x1:wx(w[0]),z1:wz(w[1]),x2:wx(w[2]),z2:wz(w[3])};})
    .filter(function(w){ return Math.abs(w.z1-maxZ)<.35 && Math.abs(w.z2-maxZ)<.35 && Math.abs(w.x2-w.x1)>.8; })
    .sort(function(a,b){ return Math.abs(b.x2-b.x1)-Math.abs(a.x2-a.x1); });
  var doorX=south.length?(south[0].x1+south[0].x2)/2:cx;
  var arrow=new THREE3.Mesh(new THREE3.ConeGeometry(.3,.8,3),new THREE3.MeshBasicMaterial({color:0xc1584a}));
  arrow.rotation.x=-Math.PI/2; arrow.position.set(doorX,.14,maxZ+.55); scene.add(arrow);
  var dl=labelSprite('入户门（示意）','#fff','rgba(193,88,74,.92)',2.2); dl.position.set(doorX,1.05,maxZ+.55); scene.add(dl);
}

/** 指北针：把世界北(-Z)投影到相机屏幕平面，旋转指针回正 */
function updateCompass(){
  if(!camera) return;
  camera.updateMatrixWorld();
  var right=new THREE3.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
  var up=new THREE3.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  right.y=0; if(right.lengthSq()<1e-6) right.set(1,0,0); right.normalize();
  up.y=0; if(up.lengthSq()<1e-6) up.set(0,0,-1); up.normalize();
  var sx=-right.z, sy=-up.z; // 世界北 = (0,0,-1)
  var deg=Math.atan2(sx,sy)*180/Math.PI;
  var n=document.getElementById('cneedle'); if(n) n.setAttribute('transform','rotate('+deg.toFixed(1)+' 22 22)');
}

function roomBox(r){
  // 优先用 footprint.segs 算出的真实包围盒；示例图纸无栅格时才退回 polygon 假方块
  var min, max;
  if (r.box && r.box.min && r.box.max) { min=r.box.min; max=r.box.max; }
  else {
    var xs=r.polygon.map(function(p){return p[0];}), ys=r.polygon.map(function(p){return p[1];});
    min=[Math.min.apply(null,xs),Math.min.apply(null,ys)];
    max=[Math.max.apply(null,xs),Math.max.apply(null,ys)];
  }
  var ax0=wx(min[0]), ax1=wx(max[0]);
  // wz 已取反（北=-Z）：CAD Y 最大(北)→世界 Z 最小，故 max[1] 对应 z0
  var azNorth=wz(max[1]), azSouth=wz(min[1]);
  var az0=Math.min(azNorth,azSouth), az1=Math.max(azNorth,azSouth);
  return { x0:ax0, x1:ax1, z0:az0, z1:az1, cx:(ax0+ax1)/2, cz:(az0+az1)/2, w:ax1-ax0, d:az1-az0, real:!!(r.box&&r.box.min) };
}

/** 规则示意家具：只在图纸没有家具图层时用（示例图纸 / 降级路径） */
function addFurnitureRule(g, r, b){
  var furMat=new THREE3.MeshLambertMaterial({ color:0xb7bec4 });
  var woodMat=new THREE3.MeshLambertMaterial({ color:0xc9bdad });
  function box(w,h,d,x,z,mat){
    var m=new THREE3.Mesh(new THREE3.BoxGeometry(w,h,d),mat||furMat);
    m.position.set(x,h/2,z); g.add(m); return m;
  }
  if (r.type==='living'){
    box(b.w*.42,.45,b.d*.16,b.cx,b.z1-b.d*.12,furMat);
    box(b.w*.2,.32,b.d*.1,b.cx,b.cz,woodMat);
    box(b.w*.3,.5,b.d*.1,b.x0+b.w*.2,b.z0+b.d*.12,woodMat);
  } else if (r.type==='bedroom'){
    box(Math.min(b.w*.5,2.2),.5,Math.min(b.d*.42,2),b.cx,b.cz,woodMat);
    box(.4,.4,.4,b.x0+.4,b.z0+.4,furMat);
    box(.5,1.9,b.d*.16,b.x1-.35,b.cz,furMat);
  } else if (r.type==='kitchen'){
    box(b.w*.7,.85,b.d*.14,b.cx,b.z0+b.d*.1,woodMat);
    box(b.d*.16,.85,b.w*.5,b.x0+b.d*.1,b.cz,woodMat);
  } else if (r.type==='bath'){
    box(.7,.8,.5,b.x0+.5,b.z0+.5,furMat);
    box(.45,.7,.6,b.x1-.5,b.z0+.5,woodMat);
  } else if (r.type==='study'){
    box(b.w*.5,.75,b.d*.18,b.cx,b.z0+b.d*.12,woodMat);
    box(b.w*.12,1.8,b.d*.4,b.x1-.4,b.cz,furMat);
  } else if (r.type==='dining'){
    box(b.w*.4,.75,b.d*.3,b.cx,b.cz,woodMat);
  }
}

/** 家具高度：图纸只给平面轮廓，高度按平面尺寸给示意值，不宣称实测 */
function furnitureHeight(w, h){
  var a=Math.max(w,h)/1000, s=Math.min(w,h)/1000;
  if (a>1.7 && s>1.1) return .52;  // 床 / 大件
  if (a>1.2 && s>.5) return .78;   // 桌 / 柜 / 沙发
  if (a<.9 && s<.9) return .45;    // 凳 / 台 / 洁具
  return .65;
}

/** 图纸实测家具轮廓：平面形状来自 FURNITURE 图层，拉伸方向为示意 */
function addFurniture(g, r, b){
  var shapes=r.furniture||[], strokes=r.furnitureStrokes||[];
  if (!shapes.length && !strokes.length){ addFurnitureRule(g,r,b); return false; }
  var woodMat=new THREE3.MeshLambertMaterial({ color:0xc9bdad, side:THREE3.DoubleSide });
  var softMat=new THREE3.MeshLambertMaterial({ color:0xb7bec4, side:THREE3.DoubleSide });
  shapes.forEach(function(f){
    var pts=f.pts||[]; if(pts.length<3)return;
    var sh=new THREE3.Shape();
    pts.forEach(function(p,i){ var X=wx(p[0]), Y=-wz(p[1]); i?sh.lineTo(X,Y):sh.moveTo(X,Y); });
    sh.closePath();
    var geo=new THREE3.ExtrudeGeometry(sh,{depth:furnitureHeight(f.w,f.h),bevelEnabled:false});
    geo.rotateX(-Math.PI/2);
    g.add(new THREE3.Mesh(geo, f.shape==='circle'?softMat:woodMat));
  });
  if (strokes.length){
    var pos=[];
    strokes.forEach(function(s){ pos.push(wx(s[0]),.04,wz(s[1]), wx(s[2]),.04,wz(s[3])); });
    var lg=new THREE3.BufferGeometry();
    lg.setAttribute('position', new THREE3.Float32BufferAttribute(pos,3));
    g.add(new THREE3.LineSegments(lg, new THREE3.LineBasicMaterial({color:0x8f9ca8,transparent:true,opacity:.42})));
  }
  return true;
}

function buildDynamic(){
  if (dyn) scene.remove(dyn);
  dyn = new THREE3.Group(); scene.add(dyn);
  lampRefs=[]; curtainRefs=[]; acRefs=[]; roomPick=roomPick.filter(function(m){return m.parent;});
  var lampGeo=new THREE3.SphereGeometry(.12,10,8);
  furRooms=0;
  cur.rooms.forEach(function(r){
    var b=roomBox(r); if (!isFinite(b.w)) return;
    if (addFurniture(dyn,r,b)) furRooms++;
    // 灯位：实测实心 / 规则补位空心
    r.lamps.forEach(function(l){
      var px=wx(l.p[0]), pz=wz(l.p[1]), color=l.source==='measured'?0x4a90d9:0xe0a34a;
      var mat=new THREE3.MeshBasicMaterial({ color:color, wireframe:l.source!=='measured' });
      var bulb=new THREE3.Mesh(lampGeo,mat); bulb.position.set(px,2.6,pz); dyn.add(bulb);
      var pl=new THREE3.PointLight(0xffd9a0,0,Math.max(4,Math.max(b.w,b.d)*1.2));
      pl.position.set(px,2.5,pz); dyn.add(pl);
      var spot=new THREE3.Mesh(new THREE3.CircleGeometry(.55,20),new THREE3.MeshBasicMaterial({color:0xffd9a0,transparent:true,opacity:0,depthWrite:false}));
      spot.rotation.x=-Math.PI/2; spot.position.set(px,.05,pz); dyn.add(spot);
      lampRefs.push({ roomId:r.id, channel:l.channel||'main', pl:pl, spot:spot, mat:mat, source:l.source });
    });
    // 灯带：沿实测线段 / 规则示意
    (r.strips||[]).forEach(function(sp){
      if (!sp.a || !sp.b) return;
      var x1=wx(sp.a[0]),z1=wz(sp.a[1]),x2=wx(sp.b[0]),z2=wz(sp.b[1]);
      var len=Math.hypot(x2-x1,z2-z1); if (len<.1) return;
      // 灯带走示意走向，但长度/中点严格夹在房间内，避免斜线飘到户型外
      var roomFit=Math.max(.4,Math.min(b.w,b.d)*.5);
      var halfX=Math.min(roomFit/2,b.w/2), halfZ=Math.min(roomFit/2,b.d/2);
      var mx=clamp((x1+x2)/2,b.x0+halfX,b.x1-halfX), mz=clamp((z1+z2)/2,b.z0+halfZ,b.z1-halfZ);
      var m=new THREE3.Mesh(new THREE3.BoxGeometry(Math.min(len,roomFit),.06,.1),
        new THREE3.MeshBasicMaterial({ color:0xffd9a0, transparent:true, opacity:0 }));
      m.position.set(mx,2.68,mz); m.rotation.y=-Math.atan2(z2-z1,x2-x1); m.visible=(view!=='overview'); dyn.add(m);
      lampRefs.push({ roomId:r.id, channel:'strip', strip:m, source:sp.source });
    });
    // 窗帘：窗仍按建筑事实保留，不装电机时只画窗、不画帘布
    if (r.hasWindow){
      var wmat=new THREE3.MeshBasicMaterial({ color:0x9fd4f0, transparent:true, opacity:.55, side:THREE3.DoubleSide });
      var win=new THREE3.Mesh(new THREE3.PlaneGeometry(Math.min(b.w*.7,3),1.2),wmat);
      win.position.set(b.cx,1.5,b.z0+.03); dyn.add(win);
      if (r.curtain>0){
        var cmat=new THREE3.MeshLambertMaterial({ color:0xe8e2d4, side:THREE3.DoubleSide });
        var cloth=new THREE3.Mesh(new THREE3.PlaneGeometry(Math.min(b.w*.66,2.8),1.5),cmat);
        cloth.position.set(b.cx,1.5,b.z0+.06); dyn.add(cloth);
        curtainRefs.push({ roomId:r.id, mesh:cloth });
      }
    }
    // 空调挂机（规则示意）
    if (r.ac){
      var am=new THREE3.Mesh(new THREE3.BoxGeometry(.9,.3,.32),new THREE3.MeshLambertMaterial({color:0xf2f6fa}));
      am.position.set(b.x0+Math.min(b.w*.35,1.2),2.35,b.z0+.25); dyn.add(am);
      var flow=new THREE3.Mesh(new THREE3.ConeGeometry(.22,.7,8,1,true),new THREE3.MeshBasicMaterial({color:0x7fc4ef,transparent:true,opacity:0,side:THREE3.DoubleSide}));
      flow.position.set(b.x0+Math.min(b.w*.35,1.2),1.95,b.z0+.25); flow.rotation.x=Math.PI; dyn.add(flow);
      acRefs.push({ roomId:r.id, mesh:flow });
    }
  });
}

function applyScene(){
  var sc=cur.scenes.find(function(s){return s.id===sceneId;})||cur.scenes[0];
  lampRefs.forEach(function(l){
    var room=cur.rooms.find(function(r){return r.id===l.roomId;});
    var st=roomState(sc,room,cur.demand);
    var lv = l.channel==='night' ? Math.max(st.night||0, st.strip||0) : Math.max(st[l.channel]||0, st.night>0?st.night:0);
    var col=new THREE3.Color(cctColor(st.cct));
    if (l.pl){ l.pl.intensity=lv*1.5; l.pl.color.copy(col); }
    if (l.spot){ l.spot.material.color.copy(col); l.spot.material.opacity=lv*.5; }
    if (l.strip){ l.strip.material.color.copy(col); l.strip.material.opacity=lv*.85; }
    if (l.mat) l.mat.color.copy(col);
  });
  curtainRefs.forEach(function(c){
    var room=cur.rooms.find(function(r){return r.id===c.roomId;});
    var st=roomState(sc,room,cur.demand);
    c.mesh.scale.x=Math.max(.04,1-st.curtain);
  });
  acRefs.forEach(function(a){
    var room=cur.rooms.find(function(r){return r.id===a.roomId;});
    var st=roomState(sc,room,cur.demand);
    a.mesh.material.opacity = (st.ac && st.ac!=='关闭' && st.ac!=='待机' && st.ac!=='—') ? .5 : 0;
  });
  // 状态条：四处共用 roomState，整屋与逐房间不会两套数
  var lit=0,acOn=0,curtainOn=0;
  cur.rooms.forEach(function(r){
    var st=roomState(sc,r,cur.demand);
    if (Math.max(st.main,st.down,st.strip,st.night)>.05) lit++;
    if (st.ac && st.ac!=='关闭' && st.ac!=='待机' && st.ac!=='—') acOn++;
    if (r.curtain>0 && st.curtain>.5) curtainOn++;
  });
  hud.innerHTML='<b>'+escHTML(sc.name)+'</b><br>灯光 '+lit+' / '+cur.rooms.length+'<br>空调 '+acOn+' / '+cur.rooms.filter(function(r){return r.ac;}).length+'<br>窗帘 '+curtainOn+' / '+cur.rooms.filter(function(r){return r.curtain>0;}).length+'<br>安防 '+(sceneId==='away'?'布防':'撤防');
  document.getElementById('desc').innerHTML='<b>'+escHTML(sc.name)+'</b>　'+escHTML(sc.desc)+'　<span class="muted">'+cur.rooms.length+' 房间按类型差异化：公共区亮 / 卧室柔和；离家全灭</span>';
  document.querySelectorAll('[data-s]').forEach(function(b){ b.className='sbtn'+(b.dataset.s===sceneId?' on':''); });
}

function refresh(rebuild){
  cur=applyDemandLite(D.base,demand);
  if (rebuild!==false) buildDynamic();
  applyScene();
  drawStats(); drawRooms();
}

function drawStats(){
  var s=cur.summary;
  document.getElementById('stats').innerHTML=
    '<div class="stat"><span>房间</span><b>'+s.roomCount+'</b></div>'+
    '<div class="stat"><span>实测墙线</span><b>'+(D.base.footprint?.walls?.length||0)+'</b></div>'+
    '<div class="stat"><span>实测灯位</span><b>'+s.lampMeasured+'</b></div>'+
    '<div class="stat"><span>规则灯位</span><b style="color:#a8641a">'+s.lampRule+'</b></div>'+
    '<div class="stat"><span>实测家具轮廓</span><b>'+(s.furnitureShapes||0)+' / '+furRooms+' 间</b></div>'+
    '<div class="stat"><span>灯带</span><b>'+s.stripCount+'</b></div>'+
    '<div class="stat"><span>窗帘 / 空调</span><b>'+s.curtainCount+' / '+s.acCount+'</b></div>';
}
function drawRooms(){
  var el=document.getElementById('rooms');
  el.innerHTML=cur.rooms.map(function(r){ return '<button class="rbtn'+(r.id===rid?' on':'')+'" data-r="'+escHTML(r.id)+'">'+escHTML(r.name)+'<small>'+escHTML(r.areaM2)+' m² · '+r.lamps.length+' 灯位</small></button>'; }).join('');
  el.querySelectorAll('[data-r]').forEach(function(b){ b.onclick=function(){ rid=+b.dataset.r; enterRoom(rid); drawRooms(); }; });
}
function drawScenes(){
  var el=document.getElementById('scenes');
  el.innerHTML=cur.scenes.map(function(s){return '<button class="sbtn'+(s.id===sceneId?' on':'')+'" data-s="'+escHTML(s.id)+'">'+escHTML(s.name)+'</button>';}).join('');
  el.querySelectorAll('[data-s]').forEach(function(b){ b.onclick=function(){ sceneId=b.dataset.s; applyScene(); }; });
}

function setView(v){
  view=v;
  setWallHeight(v==='overview'?.55:2.8);
  lampRefs.forEach(function(l){ if(l.strip) l.strip.visible=(v!=='overview'); }); // 俯瞰隐藏天花板灯带
  host.classList.toggle('walk-mode',v==='walk');
  ['overview','room','walk'].forEach(function(k){ document.getElementById('v-'+k).className=(k===v?'on':''); });
  document.querySelectorAll('[data-v]').forEach(function(b){ b.className=(b.dataset.v===v?'on':''); });
  if (v==='overview'){ desired.pos=[orbit.tx+orbit.r*Math.sin(orbit.phi)*Math.cos(orbit.theta),orbit.r*Math.cos(orbit.phi),orbit.tz+orbit.r*Math.sin(orbit.phi)*Math.sin(orbit.theta)]; desired.look=[orbit.tx,0,orbit.tz]; tip.textContent='俯瞰全屋 · 拖拽旋转 / 滚轮缩放'; }
  else if (v==='room'){ enterRoom(rid); }
  else { walk.pos=[centerPt[0],1.6,centerPt[2]]; tip.textContent='步行模式 · WASD 移动，拖拽转头，点「返回俯瞰」退出'; }
}
function enterRoom(id){
  var r=cur.rooms.find(function(x){return x.id===id;})||cur.rooms[0]; if(!r)return;
  setWallHeight(2.8);
  var b=roomBox(r);
  // 相机进到房间内部、贴一侧墙，眼高 1.6m 看向房间中心：真正的「进入房间」视角，不被外墙挡住
  var p=[b.cx,1.6,b.cz]; walk.pos=p.slice();
  desired.pos=[b.x0+Math.min(.6,b.w*.2), 1.62, b.z1-Math.min(.6,b.d*.2)];
  desired.look=[b.cx,1.0,b.cz];
  view='room'; setViewBtns('room'); tip.textContent=r.name+' · 点其它房间切换，或返回俯瞰';
}
function setViewBtns(v){ ['overview','room','walk'].forEach(function(k){ document.getElementById('v-'+k).className=(k===v?'on':''); }); document.querySelectorAll('[data-v]').forEach(function(b){ b.className=(b.dataset.v===v?'on':''); }); }

function onDown(e){ if(pinching)return; drag={x:e.clientX,y:e.clientY,btn:e.button,id:e.pointerId}; }
function onUp(){ drag=null; }
function onMove(e){
  if(!drag||pinching) return;
  var dx=e.clientX-drag.x, dy=e.clientY-drag.y; drag.x=e.clientX; drag.y=e.clientY;
  if (view==='overview'){ orbit.theta-=dx*.006; orbit.phi=clamp(orbit.phi+dy*.005,.25,1.45); setView('overview'); }
  else { walk.yaw-=dx*.004; walk.pitch=clamp(walk.pitch-dy*.003,-1.2,1.2); }
}
function onWheel(e){ if(view!=='overview')return; e.preventDefault(); orbit.r=clamp(orbit.r*(1+Math.sign(e.deltaY)*.1),4,60); setView('overview'); }
// 双指缩放的状态与处理函数（在 buildStatic 里绑定到 canvas）
var pinchD=0,pinchR=20;
function touchDist(ts){ return Math.hypot(ts[0].clientX-ts[1].clientX,ts[0].clientY-ts[1].clientY); }
function onTouchStart(e){ if(e.touches.length===2){ pinching=true; drag=null; pinchD=touchDist(e.touches); pinchR=orbit.r; } }
function onTouchMove(e){ if(e.touches.length===2&&pinching){ e.preventDefault(); if(view==='overview'){ orbit.r=clamp(pinchR*pinchD/touchDist(e.touches),4,60); setView('overview'); } } }
function onTouchEnd(e){ if(!e.touches||e.touches.length<2)pinching=false; }
window.addEventListener('keydown',function(e){ walk.keys[e.key.toLowerCase()]=true; if(e.key==='Escape')setView('overview'); });
window.addEventListener('keyup',function(e){ walk.keys[e.key.toLowerCase()]=false; });
function resize(){
  if(!renderer)return; var w=host.clientWidth||900,h=host.clientHeight||560;
  renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();
}
function moveWalk(){
  var k=walk.keys, spd=.06, f=Math.sin(walk.yaw), s=Math.cos(walk.yaw);
  var dx=0,dz=0;
  if(k['w']) { dx+=-f*spd; dz+=-s*spd; }
  if(k['s']) { dx+=f*spd; dz+=s*spd; }
  if(k['a']) { dx+=-s*spd; dz+=f*spd; }
  if(k['d']) { dx+=s*spd; dz+=-f*spd; }
  if(!dx&&!dz)return;
  var nx=walk.pos[0]+dx, nz=walk.pos[2]+dz;
  if (inside.size){ var g=gridAt(nx,nz); if(!inside.has(key(g[0],g[1])))return; }
  walk.pos[0]=nx; walk.pos[2]=nz;
}
function frame(){
  requestAnimationFrame(frame);
  if(!renderer)return;
  if(view!=='walk') updateCompass();
  if (view==='walk'){ moveWalk(); camera.position.set(walk.pos[0],walk.pos[1],walk.pos[2]); camera.rotation.set(walk.pitch,walk.yaw,0,'YXZ'); }
  else {
    var a=.12;
    camNow.pos=camNow.pos.map(function(v,i){return v+(desired.pos[i]-v)*a;});
    camNow.look=camNow.look.map(function(v,i){return v+(desired.look[i]-v)*a;});
    camera.position.set(camNow.pos[0],camNow.pos[1],camNow.pos[2]);
    camera.lookAt(camNow.look[0],camNow.look[1],camNow.look[2]);
  }
  renderer.render(scene,camera);
}

function applySceneFallback(){
  var sc=cur.scenes.find(function(s){return s.id===sceneId;})||cur.scenes[0];
  document.getElementById('desc').innerHTML='<b>'+escHTML(sc.name)+'</b>　'+escHTML(sc.desc)+'　<span class="muted">当前环境不支持 WebGL，已回退到 2.5D 户型图；场景文字仍可切换</span>';
  document.querySelectorAll('[data-s]').forEach(function(b){ b.className='sbtn'+(b.dataset.s===sceneId?' on':''); });
}

function init(){
  try {
    if (!window.THREE || !window.THREE.WebGLRenderer) throw new Error('no THREE');
    var probe=document.createElement('canvas');
    if (!(probe.getContext('webgl')||probe.getContext('experimental-webgl'))) throw new Error('no webgl');
    buildStatic();
  } catch(e){
    fb.style.display='block';
    if (renderer&&renderer.domElement) renderer.domElement.style.display='none';
    hud.style.display='none'; tip.textContent='当前环境不支持 WebGL，已回退到 2.5D 户型图';
    document.getElementById('stage').style.background='#fff';
    cur=applyDemandLite(D.base,demand); drawStats(); drawRooms(); drawScenes();
    document.getElementById('scenes').querySelectorAll('[data-s]').forEach(function(b){
      b.onclick=function(){ sceneId=b.dataset.s; cur=applyDemandLite(D.base,demand); applySceneFallback(); };
    });
    applySceneFallback();
    return;
  }
  refresh(); drawScenes(); rid=(cur.rooms.find(function(r){return r.name.indexOf('客厅')>=0;})||cur.rooms[0]).id;
  // URL hash 可指定初始场景 / 视角 / 房间，便于分享与自动化验证：#scene=away&view=room&room=7
  var q={}; (location.hash||'').replace(/^#/,'').split('&').forEach(function(kv){ var p=kv.split('='); if(p[0]&&p[1])q[p[0]]=p[1]; });
  if (q.scene && cur.scenes.some(function(s){return s.id===q.scene;})) sceneId=q.scene;
  if (q.view && ['overview','room','walk'].includes(q.view)) view=q.view;
  if (q.room && cur.rooms.some(function(r){return r.id===+q.room;})) rid=+q.room;
  setView(view); camNow.pos=desired.pos.slice(); camNow.look=desired.look.slice();
  if (q.scene) applyScene();
  frame();
}
document.getElementById('d-tier').onchange=function(){demand.tier=this.value;refresh();};
document.getElementById('d-tone').onchange=function(){demand.tone=this.value;refresh();};
document.getElementById('d-focus').onchange=function(){demand.focus=this.value;refresh();};
document.getElementById('d-nocurtain').onchange=function(){demand.noCurtain=this.checked;refresh();};
document.getElementById('v-overview').onclick=function(){setView('overview');};
document.getElementById('v-room').onclick=function(){setView('room');};
document.getElementById('v-walk').onclick=function(){setView('walk');};
document.querySelectorAll('[data-v]').forEach(function(b){ b.onclick=function(){ setView(b.dataset.v); }; });
document.getElementById('back').onclick=function(){setView('overview');};
// 手机方向键：按下即走，松开即停（pointer 事件兼容触摸与鼠标）
document.querySelectorAll('#pad button').forEach(function(b){
  var k=b.dataset.k;
  b.addEventListener('pointerdown',function(e){ e.preventDefault(); if(view!=='walk')setView('walk'); walk.keys[k]=true; });
  ['pointerup','pointercancel','pointerleave'].forEach(function(ev){ b.addEventListener(ev,function(){ walk.keys[k]=false; }); });
});
document.getElementById('play').onclick=function(){
  var b=this;
  if(timer){ clearInterval(timer); timer=null; b.textContent='▶ 自动轮播'; b.className=''; return; }
  b.textContent='■ 停止轮播'; b.className='on';
  timer=setInterval(function(){ var i=cur.scenes.findIndex(function(s){return s.id===sceneId;}); sceneId=cur.scenes[(i+1)%cur.scenes.length].id; applyScene(); },2000);
};
init();
})();
</script></body></html>`;
  return html;
}
