/**
 * @smarthome-advisor/core —— 零依赖纯函数内核统一出口。
 *
 * 全部能力（I1–I9 共用同一 Solution）：
 *   parse-dxf:  parsePlan / readEntities / decodeDxf
 *   parse-real: parseRealPlan（A+ 多图分区 + 墙线栅格）
 *   dwg2dxf:    dwgAvailable / dwgVersion / dwgToDxf（内置 cadkit-wasm，MIT OR Apache-2.0）
 *   core:       estimate / buildSolution / diagnose / quoteRange / quoteExact /
 *               suggestFixes / applyFixes / exportQuote / simulateScene / publishSnapshot
 *   设计 3D:    extractDesign / buildDesign / renderFloorplanSVG / renderDesignPage
 *   漫游 3D:    renderWebGLPage
 *   L1 观察卡:  buildObservation / renderObservationPage
 *   自助引导:    buildGuide / collectDemand / describeDemand / makeIntakeToken /
 *               validateIntakeToken / planFingerprint / renderGuidePage
 *
 * 隐私：本包不含真实图纸 / 单价 / 客户数据；DXF 解析与全部业务规则为零依赖 JS，
 *       DWG 转换由随包内置的 cadkit-wasm 在本机完成（MIT OR Apache-2.0，不联网）。
 */
export * from './lib/core.mjs';
export * from './lib/parse-dxf.mjs';
export * from './lib/parse-real.mjs';
export * from './lib/dwg2dxf.mjs';
export * from './lib/design-3d.mjs';
export * from './lib/design-3d-webgl.mjs';
export * from './lib/observation.mjs';
export * from './lib/guide.mjs';

// 自检：node index.mjs —— 不依赖任何外部文件
import { parsePlan } from './lib/parse-dxf.mjs';
import { estimate, buildSolution, diagnose, quoteExact, PRICE } from './lib/core.mjs';
import { buildObservation, renderObservationPage } from './lib/observation.mjs';
import { buildGuide, collectDemand, makeIntakeToken, validateIntakeToken, renderGuidePage } from './lib/guide.mjs';

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  let pass = 0, fail = 0;
  const ck = (n, c) => { c ? pass++ : fail++; console.log((c ? '✓' : '✗') + ' ' + n); };
  const dxf = '0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n';
  const plan = parsePlan(dxf, { file: 'demo.dxf', title: '示例户型' });
  const demand = { captureMode: 'guided', tier: 'standard', stage: 'rough' };
  const est = estimate(plan, demand);
  const sol = buildSolution(plan, est, demand, true);
  const q = quoteExact(sol);
  ck('DEMO 价目 16 项', Object.keys(PRICE).length === 16);
  ck('I1 报价恒等', q.listTotal === q.packageTotal + q.discount - q.serviceFee);
  ck('报价来源标注 demo', q.priceSource === 'demo');
  ck('诊断可运行', typeof diagnose(sol).score === 'number');
  const obs = buildObservation(plan, {});
  // I8：不出现具体金额 / 设备型号 / 评分数字（边界声明里「不给价格」是话术，允许）
  ck('L1 观察不披露报价', !JSON.stringify(obs).match(/¥\s*\d|DEMO-[A-Z]|packageTotal|score\s*[:：]/));
  ck('L1 问题 ≤5', obs.questions.length <= 5);
  ck('L1 客户页自包含', renderObservationPage(obs).includes('<!doctype html>'));
  const guide = buildGuide(plan, {});
  ck('引导页字段 7 项', guide.fields.length === 7);
  const dem = collectDemand({ stage: 'finished', family: 'elderly', focus: 'security', tier: 'economy', noCurtain: 'true', budget: '15000' });
  ck('引导映射家庭/关注', dem.family === 'elderly' && dem.focus === 'security' && dem.noCurtain === true);
  ck('引导映射预算', dem.budget === 15000);
  const tokYes = makeIntakeToken({ demand: dem, confirmed: true, fingerprint: guide.fingerprint });
  const tokNo = makeIntakeToken({ demand: dem, confirmed: false });
  ck('凭据未确认被拒（I8）', validateIntakeToken(tokNo).ok === false && validateIntakeToken(tokYes).ok === true);
  const page = renderGuidePage(guide);
  ck('引导页自包含', page.includes('<!doctype html>') && page.includes('guideData'));
  ck('引导页不披露清单/价格/评分', !page.match(/¥\s*\d|DEMO-[A-Z]|packageTotal|score\s*[:：]/));
  console.log(`内核自检 ${pass}/${pass + fail}`);
  process.exit(fail ? 1 : 0);
}
