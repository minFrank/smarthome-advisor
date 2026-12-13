/**
 * 示例：从 DXF 生成「客户自助引导对话页」，并演示确认门凭据的受理校验。
 * 用法：node examples/guide-flow.mjs <图纸.dxf> [输出.html]
 *
 * 这是零依赖演示：客户在页面里先给观察、逐题回答、回显确认、点确认门，
 * 产出话术 + 结构化凭据；未点确认门的凭据会被 validateIntakeToken 拒绝（I8）。
 * 真实闭环：把客户发回的凭据交给 advisor 的 intake 模式出方案（见 SKILL 模板）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parsePlan, buildGuide, renderGuidePage, collectDemand, describeDemand,
  makeIntakeToken, validateIntakeToken
} from '../packages/core/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const input = process.argv[2];
if (!input) {
  console.error('用法: node examples/guide-flow.mjs <图纸.dxf> [输出.html]');
  process.exit(1);
}
const out = process.argv[3] || path.join(HERE, '引导对话-示例.html');
const plan = parsePlan(fs.readFileSync(input, 'utf8'), { file: path.basename(input), title: '示例户型' });
const guide = buildGuide(plan, {});
fs.writeFileSync(out, renderGuidePage(guide), 'utf8');

// 模拟客户在页面上的选择（选了「有老人 / 最在意安防 / 不装窗帘 / 预算 1.5 万」）
const answers = { stage: 'rough', family: 'elderly', focus: 'security', tier: 'standard', budget: '15000', eco: 'none', noCurtain: 'true' };
const demand = collectDemand(answers);
const unconfirmed = makeIntakeToken({ demand, answers, fingerprint: guide.fingerprint, confirmed: false });
const confirmed = makeIntakeToken({ demand, answers, fingerprint: guide.fingerprint, confirmed: true });

console.log(`引导对话页已生成：${out}`);
console.log(`${guide.observation.roomCount} 个空间 / ${guide.observation.areaM2} m² / ${guide.fields.length} 个需求问题 / 三档采集`);
console.log('客户回显：\n  - ' + describeDemand(demand, answers).join('\n  - '));
console.log(`确认门校验：未确认=${validateIntakeToken(unconfirmed).ok}（应为 false） / 已确认=${validateIntakeToken(confirmed).ok}（应为 true）`);
