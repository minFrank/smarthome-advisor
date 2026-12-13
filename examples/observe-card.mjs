/**
 * 示例：把一张 DXF 户型图生成 L1 观察卡客户页（确认门前，不披露清单/价格/评分）。
 * 用法：node examples/observe-card.mjs <图纸.dxf> [输出.html]
 * 依赖：@smarthome-advisor/core（从 ../packages/core 相对引入，便于未发版时直接跑）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePlan } from '../packages/core/index.mjs';
import { buildObservation, renderObservationPage } from '../packages/core/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const input = process.argv[2];
if (!input) {
  console.error('用法: node examples/observe-card.mjs <图纸.dxf> [输出.html]');
  process.exit(1);
}
const out = process.argv[3] || path.join(HERE, '观察卡-示例.html');
const plan = parsePlan(fs.readFileSync(input, 'utf8'), { file: path.basename(input), title: '示例户型' });
const obs = buildObservation(plan, {});
fs.writeFileSync(out, renderObservationPage(obs), 'utf8');
console.log(`观察卡已生成：${out}`);
console.log(`${obs.roomCount} 个空间 / ${obs.areaM2} m² / ${obs.questions.length} 个待确认问题`);
