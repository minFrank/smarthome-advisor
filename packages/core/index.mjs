/**
 * @smarthome-advisor/core —— 零依赖纯函数内核统一出口。
 *
 * 全部能力（I1–I9 共用同一 Solution）：
 *   parse-dxf:  parsePlan / readEntities / decodeDxf
 *   parse-real: parseRealPlan（A+ 多图分区 + 墙线栅格）
 *   core:       estimate / buildSolution / diagnose / quoteRange / quoteExact /
 *               suggestFixes / applyFixes / exportQuote / simulateScene / publishSnapshot
 *   设计 3D:    extractDesign / buildDesign / renderFloorplanSVG / renderDesignPage
 *   漫游 3D:    renderWebGLPage
 *   L1 观察卡:  buildObservation / renderObservationPage
 *
 * 隐私：本包不含真实图纸 / 单价 / 客户数据；DWG 转换（GPL）不在本包内，
 *       DXF 解析与全部业务规则为零依赖 JS。
 */
export * from './lib/core.mjs';
export * from './lib/parse-dxf.mjs';
export * from './lib/parse-real.mjs';
export * from './lib/design-3d.mjs';
export * from './lib/design-3d-webgl.mjs';
export * from './lib/observation.mjs';

// 自检：node index.mjs —— 不依赖任何外部文件
import { parsePlan } from './lib/parse-dxf.mjs';
import { estimate, buildSolution, diagnose, quoteExact, PRICE } from './lib/core.mjs';
import { buildObservation, renderObservationPage } from './lib/observation.mjs';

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
  console.log(`内核自检 ${pass}/${pass + fail}`);
  process.exit(fail ? 1 : 0);
}
