# GitHub 同类与相邻仓库调研

> 调研日期：2026-11-29 · 方法：多组中英文关键词检索 + 逐个打开仓库页核实定位、技术栈、License 与现状
> **Star 数说明**：下列数字来自检索时 GitHub 页面或第三方榜单快照，会变动，仅用于判断量级，不作为精确值；标注「页面未显示」的请以仓库页为准。

---

## 结论先行

1. **有一个几乎同赛道的中文项目**：[`lewistouchtech/Smart-Home-Automator`](https://github.com/lewistouchtech/Smart-Home-Automator)（华居，MIT）——户型图/PDF/DWG → AI 识别 → 自动布点 → 报价 → 方案书。它和本项目都瞄准「消费者搞不清全屋智能要花多少钱」，但**出发轴不同**：它从图纸识别与设计师效率出发，本项目从业主需求采集与决策权出发。
2. **户型 2D/3D 可视化赛道极度拥挤**，主要在 Home Assistant 生态（floorplan / neonplan3d / NextFloor / 栖居等）。**渲染不是本项目的护城河**，把精力投在 3D 效果上会陷入无底洞。
3. **AI / MCP / 智能体方向已有先行者**（3d-new-era-ai 内置 MCP、OpenCalque 的 JSON + CLI + MCP、ha-spatial-context 给 AI 空间上下文）。阶段②的四条集成路线并非空白，但**「业务规则内核（诊断/报价/场景/快照）作为可调用能力」**仍少见。
4. **未发现**同时做「需求采集三档分层 + 客户确认门 + 诊断与场景同源 + 无状态只读快照 + Skill/MCP/REST/CLI 多出口」的仓库。这是可占的空位。
5. 同类项目普遍把 **i18n 未完成、报价链路没打通、真实数据处理**列为公开卡点，且都采用 MIT。这三点直接影响本项目的开源设计（见第六节）。

---

## 一、直接同赛道

### 1. 华居 Smart Home Automator ⭐ 最需要关注

- 仓库：<https://github.com/lewistouchtech/Smart-Home-Automator> · **MIT** · Star：页面摘要未显示，请自行核对
- 定位（原文）：「户型图（图片 / PDF / DWG / DXF）→ AI 识别 → 自动布点 → 报价 → 方案书，智能家居设计全流程开源工具链」，让消费者快速估算花费（±10~20%）。
- 技术栈：React 18 + Vite + Tailwind + Radix / Express + TypeScript / PostgreSQL + Drizzle（50+ 表）/ OpenAI 兼容多模态 API / `server/cad/` 处理 DWG→DXF。
- 现状（README 有「诚实版」一节）：全流程骨架跑通、600+ 测试全绿；**报价链路卡在点位图准确性**（AI 初稿 + 人工拖拽微调后才能进报价）；CAD 出图与人工图差异较大；英文版未做完。
- 最需要社区帮助：图纸几何识别（建议改用 CubiCasa5k 类房间分割模型）、CAD 出图、布点规则库、i18n、评测数据集。
- 与本项目对照：

| 维度 | 华居 | 本项目 |
|---|---|---|
| 起点 | 上传图纸 → AI 识别 → 自动布点 | 业主口述需求 → 分档采集 → 诊断 |
| 主要用户 | 设计师 / 集成商（兼顾客） | 业主客户（被演示、做决策者） |
| 重资产 | 数据库、多模态 LLM、CAD 转换 | 零依赖纯内核、无状态、无数据库 |
| 报价 | 链路尚未端到端打通 | 四项恒等、已可复算并进快照 |
| 客户决策权 | 未强调 | 补配默认不选、A/B 预览、确认前不改方案、可回退 |
| 出口 | Web 应用 | Web / CLI / REST / Skill / MCP / OpenAPI 插件 / 只读快照 |

> 判断：**不要做「另一个华居」**。可在 README 里明确分工——它解决「图纸怎么变成点位」，本项目解决「客户怎么看懂并同意一份方案」；甚至可以在文档里互相引用，避免社区误认为重复造轮子。

### 2. 纯报价管理类（说明「报价表」本身不是壁垒）

- [`albahri10/smart-home-system`](https://github.com/albahri10/smart-home-system)：Laravel 12 的智能家居报价单 CRUD，客户 / 产品 / 报价行 / 单位换算，0 star、2 次提交，作者自述为阿曼本地项目。
- 华居仓库内 `replit.md` 还保留了更早的「智能家居报价系统」设计：产品知识库、品牌偏好、basic/standard/advanced/luxury 档位、AI 配置规则、设计费/安装费/调试费/项目管理费自动计算、方案书 PDF 导出。
- 结论：把「能算钱」当作卖点站不住；**算得可复算、且客户能拒绝**才是差异。

---

## 二、户型可视化 / 2D-3D 赛道（拥挤，建议只借鉴不竞争）

| 仓库 | 定位 | 量级 / License | 可借鉴 |
|---|---|---|---|
| [`pkozul/ha-floorplan`](https://github.com/pkozul/ha-floorplan) | HA 经典 2D SVG 平面图，实体状态映射到图形 | ≈1.7k（榜单） | 状态→SVG 映射的经典范式 |
| [`ExperienceLovelace/ha-floorplan`](https://github.com/ExperienceLovelace/ha-floorplan) | 同上，TypeScript 活跃分支 | ≈1.65k（榜单） | 社区维护与 HACS 分发 |
| [`Mastershort/neonplan3d`](https://github.com/Mastershort/neonplan3d) | HA 内置编辑器画户型，实时 3D 控制灯光/窗帘/温控/摄像头，Three.js，11 种风格，老平板可跑 | ≈0.9k–1.3k（榜单差异大、增长快） | 「画完即所见」、按需渲染、100% 本地无云 |
| [`nicosandller/easy-floorplan`](https://github.com/nicosandller/easy-floorplan) | HA 交互式平面图卡片 + 墙/门/家具/设备拖拽编辑器 | ≈675–696（榜单） | 拖拽编辑器的交互设计 |
| [`adizanni/floor3d-card`](https://github.com/adizanni/floor3d-card) | HA「Your Home Digital Twin」3D 卡片，Three.js + OBJ 模型 | 中等 | 数字孪生叙事 |
| [`therealMRBK/NextFloor`](https://github.com/therealMRBK/NextFloor) | HA 里画户型、实时 3D，承诺无 Pro / 无商店 / 无云 / 无账号 | 新兴 | 免费与本地优先的社区承诺写法 |
| [`CottonChou/qiju`](https://github.com/CottonChou/qiju)（栖居） | Android 原生 3D 户型面板，**自写软件渲染器**（Canvas 透视 + 画家算法 + Lambert 光照），无第三方 3D 库；`plan.json` 户型模型 | **MIT** | ⭐ 与本项目原型技术路线最接近：零依赖 SVG/Canvas 轴测、低墙剖视、暖光光晕、昼夜切换；`plan.json` 的矩形房间 + 门窗挂边 + 设备绑定值得对照 Solution schema |
| [`0xProbabillity/house-control`](https://github.com/0xProbabillity/house-control) | Mac 菜单栏 3D 户型控制 | 小 | 栖居 `plan.json` 数据模型的来源 |
| [`egmalt/house-planner`](https://github.com/egmalt/house-planner) | 自建房屋规划：真实比例 2D + 3D + 管网计算 + **带价 BOM**；React 19 + PHP、无数据库 | **MIT**，272（2026-10-17 快照） | ⭐ 见下 |
| [`Greminn/ha-spatial-context`](https://github.com/Greminn/ha-spatial-context) | 在户型图上放真实设备，可视化 Zigbee/Wi-Fi/Matter/Thread/Bluetooth 链路，**给 AI 助手真实空间上下文** | 新兴 | 阶段②智能体集成的邻接思路 |
| [Sweet Home 3D](http://www.sweethome3d.com/) | 老牌开源室内设计工具 | — | 「轴对齐矩形房间、L 形拆分」建模约定 |

**egmalt/house-planner 值得单独看**（[作者在 HelloGitHub 的自述](https://github.com/521xueweihan/HelloGitHub/issues/3819)）：

- 一份 JSON 文档（整数毫米）是唯一真相，`zod` schema 在 `src/model/schema.ts` 校验；
- 每次保存是编号版本 + 命名快照，乐观并发 `If-Match` / `409`，冲突时落 `*.conflict.json` 而不是覆盖；
- 因为 plan 是严格 schema 的纯 JSON，**任何 LLM 助手都能编辑**，配套 `plan-pull.sh` / `plan-validate.mts` / `plan-push.sh`；
- 数量从平面与管网算出，价格来自 JSON catalog，导出 A4 / CSV；第三方贴图与家具模型单独维护 LICENSE 文件。

> 这与本项目已定的「Solution JSON 唯一真相 + 纯内核 + 快照版本固定 + CLI/MCP」几乎同构。建议阶段②直接借鉴它的 **schema 校验 + 版本化 + 给 LLM 读的 guide 文档**三件套。

---

## 三、AI / Agent / MCP 赛道（阶段②的邻接竞争）

| 仓库 | 定位 | License / 量级 | 与本项目关系 |
|---|---|---|---|
| [`leandrodaf/3d-new-era-ai`](https://github.com/leandrodaf/3d-new-era-ai) | Rust 写的开源户型/室内设计编辑器，**内置 MCP server**（本地 127.0.0.1:7878 + 托管 connector），Claude/ChatGPT/Cursor 直接画墙、摆家具、查采光、渲染 | Apache-2.0，≈270（2026-11 快照） | 「AI 直接改户型」已有人做；本项目不要往编辑器方向扩 |
| [`laurent512/opencalque`](https://github.com/laurent512/opencalque) | 纯 JSON 户型图 + 公开 JSON Schema；`npx opencalque mcp` 起 MCP，`new/apply/check/validate/quantities/svg/pdf/guide` 命令行齐全，专门写了 `llms-full.txt` 给模型读 | **MIT** | ⭐ 最值得抄的工程形态：schema + CLI + MCP + 给 LLM 的 guide + `check`/`validate` 校验命令 |
| [`Fullive-AI/Anima`](https://github.com/Fullive-AI/Anima) | 开源智能家居 Agent OS（LangGraph / FastAPI / React / MIoT，pnpm workspace + uv） | **Apache-2.0**；二手报道称近 400 star，仓库页未核实 | 设备侧 Agent OS，与方案顾问不冲突，可作为下游生态提及 |
| [`U-C4N/Autocad-MCP`](https://github.com/U-C4N/Autocad-MCP) | AutoCAD 的 MCP server，240+ 工具读写 DWG/DXF | 榜单显示新兴 | 若未来要接 CAD，优先接它而不是自研 |
| [`Greminn/ha-spatial-context`](https://github.com/Greminn/ha-spatial-context) | 给 AI 助手真实空间上下文 | 新兴 | 见上 |

---

## 四、横向对比（本项目该站哪一格）

| 能力 | 华居 | HA floorplan 系 | house-planner | OpenCalque / 3d-new-era | **本项目** |
|---|:--:|:--:|:--:|:--:|:--:|
| 图纸 / 户型建模 | ✅ AI 识别 | ✅ 编辑器 | ✅ | ✅ | ⚠️ 4 种预设模板 + 底图叠加（原型） |
| 2D/3D 可视化 | 点位图 | ✅ 强 | ✅ 强 | ✅ 强 | ⚠️ SVG 轴测 + 户型平面（够演示） |
| 设备布点规则 | ✅ 20+ 子系统 | 手动 | 电气/管网 | 家具 | ⚠️ 按房间语义落位（原型） |
| 报价 / BOM | 🚧 链路未通 | — | ✅ 带价 BOM | — | ✅ 四项恒等、可复算 |
| 需求采集分层 | — | — | — | — | ✅ L1/L2/L3 |
| 客户确认门 / A-B / 回退 | — | — | — | — | ✅ |
| 诊断与场景同源 | — | 状态映射 | — | — | ✅ |
| 无状态只读快照 | — | — | 版本化存储 | — | ✅ URL fragment |
| Skill / MCP / OpenAPI / CLI | — | HACS 集成 | CLI 脚本 | MCP | ✅ 规划四条全做 |
| 部署重量 | 重（DB + LLM） | 中（需 HA） | 中（PHP 主机） | 中 | **轻（纯内核 + 静态页）** |

---

## 五、可直接借鉴的具体做法

1. **「现状与卡点（诚实版）」章节** —— 华居 README 明说报价链路没打通、CAD 出图不行、i18n 没做完，反而更可信。本项目 README 应写清「阶段②③未开工、不上传真实图纸自动识别、评分基准暂不随户型缩放」。
2. **「我们最需要你的帮助」清单** —— 华居列 5 项具体贡献点。本项目可列：脱敏价目表、户型模板、验收用例、各平台 Skill 适配、中英双语。
3. **严格 schema + 版本化 + 给 LLM 的 guide** —— house-planner 与 OpenCalque 都这么做，直接对应 Solution JSON 与阶段②。
4. **第三方素材单独 LICENSE 文件** —— house-planner 的 `public/textures/LICENSE.txt`、`models/furniture/LICENSES.md`。
5. **本地优先 / 无账号承诺** —— neonplan3d、NextFloor 都把「100% local、no cloud、no account」写进首屏，和本项目「快照完全无状态」是同一套叙事。
6. **双语 + i18n 覆盖度** —— 华居把「英文版没做完」列为吸引海外贡献者的最大障碍，本项目 README 至少要有完整英文版，不要只放摘要。

---

## 六、对本项目的开源设计建议（10 条）

1. **一句话定位别写「全屋智能设计工具」**，会直接撞华居和一堆 HA 面板。建议：
   > 一个业主能看懂的方案顾问内核：把需求、诊断、补配确认、报价和无状态快照做成可被 Skill / MCP / CLI / REST 共用的纯函数。
2. **核心资产排序**：① `@smarthome/core` + Solution JSON Schema + I1–I8 / A1–A19 的可执行测试；② 脱敏示例价目表；③ 原型；④ 文档。**首屏放一次调用示例与三个数字口径**，不要放大段愿景。
3. **仓库名** `smarthome-advisor`（本轮已按此落地）；备选 `smarthome-solution-kernel` / `home-advisor-kernel`。
4. **License：以仓库实际 LICENSE 为准（当前 Apache-2.0）**。调研里多数同类仓库用 MIT，采用门槛低；但本项目核心是可被商业系统集成的业务规则内核，Apache-2.0 的明确专利授权与 NOTICE 要求更稳妥。无论选哪个，README / 路线图 / 包说明 / 第三方素材 LICENSES 必须口径一致——**最忌讳 LICENSE 文件与 README 写的不是同一个**。
5. **脱敏是 P0 阻塞**，不是发布前的顺手活 —— 见 [`../01-open-source-checklist.md`](../01-open-source-checklist.md)。原型里 `SKUS` 目前仍是真实型号与单价。
6. **明确「不做」清单**：不做 CAD 自动识别、不做通用 3D 编辑器、不做设备控制中枢、不接真实采购价。把边界写进 README，能挡掉大量错位 Issue。
7. **CI 只跑三件事**：类型检查、`core` 单测（A1–A19 全绿）、敏感词扫描（防止 `private/` 内容误入）。轻量就够了。
8. **贡献入口具体化**：`good first issue` 直接给 3–5 个可独立完成的小任务，附验收方式。
9. **与华居互相引用**：在 README「相关项目」里说明分工，避免被当成重复造轮子；也便于后续考虑规则库层面的互补。
10. **文档先行、代码后动**：本轮只落骨架与文档，符合「方案设计先给、确认后再执行」；阶段②开工指令到达后再写 `packages/` 里的代码。

---

## 七、尚待核实的点

- 华居的 Star / 活跃度、Anima 的 Star：仓库页摘要未给出，需以页面实时数据为准。
- neonplan3d、NextFloor 的 License：页面内容截断未确认，若要引用其代码或素材需单独核对。
- 上述第三方榜单（gitread / gitcn / githubrepo.cloud / gitnova / HelloGitHub）对同一仓库的 Star 快照差异较大，本报告只用它们判断量级。
- 本轮未检索 npm / PyPI 上的同类包与国内 Gitee 镜像，若要做正式竞品分析可补一轮。
