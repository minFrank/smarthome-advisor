# @smarthome-advisor/core

全屋智能顾问的**零依赖纯函数内核**。一张 DXF 户型图 → 房间级解析 → 规则配单 → 报价 / 齐全度诊断 → 逐房间 3D 灯光设计与漫游页 → L1 观察卡 → 客户自助引导对话。

> 这是整个项目的唯一真相层：CLI、MCP、只读快照、客户页都调用同一份计算结果（I9）。不读 DOM、不读全局状态、不发网络请求。

## 安装

```bash
npm install @smarthome-advisor/core
```

或直接把本目录放进项目，用相对路径 import。要求 Node.js ≥ 18。

## 能做什么 / 不能做什么

**能**：DXF 房间级几何（面积 / 类型 / 置信度）· DWG 本机转换（内置 cadkit-wasm）· 规则配单 · 区间与确认后报价 · 设备齐全度体检 · 场景联动 · 逐房间 3D 灯光设计页 · 整屋 3D 漫游页 · L1 观察卡客户页 · 客户自助引导对话页（确认门凭据）。

**不能**：像素级识别图片 / PDF · 出施工图 · 精确定位点位 · 承诺 ±10% 精度。

## 快速上手

```js
import {
  parsePlan, estimate, buildSolution, diagnose, quoteExact,
  buildObservation, renderObservationPage,
  buildGuide, renderGuidePage, makeIntakeToken, validateIntakeToken
} from '@smarthome-advisor/core';
import fs from 'node:fs';

const plan = parsePlan(fs.readFileSync('plan.dxf', 'utf8'), { file: 'plan.dxf', title: '示例' });
const demand = { captureMode: 'guided', tier: 'standard', stage: 'rough' };

// ① 客户刚给图纸：先给后问（I8 确认门，此阶段不披露清单/价格/评分）
const obs = buildObservation(plan, {});
fs.writeFileSync('观察卡.html', renderObservationPage(obs));

// ①b 或让客户自己走完引导对话页：先给观察 → 逐题采集 → 回显确认 → 确认门
const guide = buildGuide(plan, {});
fs.writeFileSync('引导对话.html', renderGuidePage(guide));
// 客户点「按这个方向继续」后页面产出结构化凭据；未确认的凭据一律拒绝
const token = makeIntakeToken({ demand, confirmed: true, fingerprint: guide.fingerprint });
console.log(validateIntakeToken(token).ok);  // true —— 可据此填 demand 出方案

// ② 客户确认方向后：才出方案与报价
const est = estimate(plan, demand);
const sol = buildSolution(plan, est, demand, true);
console.log(quoteExact(sol));   // { listTotal, discount, serviceFee, packageTotal, priceSource:'demo' }
console.log(diagnose(sol));     // 设备齐全度
```

跑 `node index.mjs` 看内核自检（13 项）。

## 价目与隐私

- 默认价目是**脱敏示例 `DEMO-*`（16 项）+ 打包系数 0.72 + 服务费 0**，不可对外报价。
- 可注入销售填报价目表：给 `estimate / buildSolution / quoteRange` 传第三个 `priceContext(table)` 参数（见 `lib/core.mjs` 的 `priceContext`）。采购价是成本机密，**不进客户快照、不进报价明细**。
- 本包不含任何真实图纸 / 单价 / 客户数据。图纸只在调用方内存里处理，不联网、不上传。

## DWG 转换（内置 cadkit-wasm）

```js
import { dwgAvailable, dwgVersion, dwgToDxf } from '@smarthome-advisor/core';
// dwgAvailable() → true（随包自带 lib/vendor/cadkit/）
const r = await dwgToDxf('plan.dwg', 'plan.dxf'); // 本机转换，不联网
// r = { ok, bytes, warningCount, version, note }
```

DWG → DXF 由随包内置的 **cadkit-wasm** 在本机完成（2.7 MB WASM，`node/` 与 `web/` 保持兄弟目录）。零 npm 依赖、不联网、不上传图纸；转换出的 DXF 再交给 `parsePlan` 解析。真实 R2018 图纸实测：12 房间 / 125.36 m²，与 GPL 基线逐项一致。若仅需 DXF，该 WASM 不会被加载。

## 许可

Apache-2.0。内联的 Three.js r128 为 MIT（`lib/vendor/three.min.js`）；DWG 转换库 cadkit-wasm 为 **MIT OR Apache-2.0** 双许可（`lib/vendor/cadkit/`，保留 NOTICE）。
