# 全屋智能方案顾问 · smarthome-advisor

> 从**业主客户视角**出发的全屋智能方案顾问内核：需求采集 → 顾问诊断 → 补配确认 → 报价 → 场景演示 → 只读快照。
> 同一份 Solution JSON、同一个纯函数内核，可被网页、CLI、REST、WorkBuddy Skill / MCP、以及豆包 / 扣子插件共用。

**English:** An owner-facing advisor kernel for smart-home proposals. One `Solution` document and one dependency-free core power every surface: web, CLI, REST, and agent/Skill/MCP integrations.

---

## 当前状态（请先看这一条）

| 阶段 | 内容 | 状态 |
|---|---|---|
| ① 高保真交互原型 | 单文件 HTML 原型，A1–A19 自检 19/19、浏览器端到端 12/12 | ✅ 已完成，因含真实报价数据**尚未公开发布**（隔离在 `private/`） |
| ② 落到智能体 / Skill | 零依赖 ESM 内核 `packages/core/`、Skill 模板、MCP server（10 工具）、CLI 出口 | ✅ 已落地（内核自检 13/13）；可分发骨架由 `scripts/build-dist.mjs` 生成 |
| ③ WorkBuddy 联动调试 | `scripts/link-workbuddy.mjs` 接线器自动探测内核、渲染 Skill 与 `mcp.json` | ✅ 本机已接并实测；Expert 集成形态未做 |

> ⚠️ **公开区现状**：含可运行的零依赖内核（`packages/core/`，含内置 cadkit-wasm DWG 转换器）、接线器与 Skill 模板；**不含** flow 入口壳、真实图纸与任何客户数据。
> 从 clone 得到可直接运行的完整工具，执行 `node scripts/build-dist.mjs` 生成 `dist/`（不入库），再用 `scripts/link-workbuddy.mjs` 接线。
> 现有的 8 份 HTML 产物、2 份 PDF 输入资料与全部截图，原样归档在 `private/`（已被 `.gitignore` 排除，**不会出现在 clone 结果里**）。
> 它们内含**真实报价单的型号、单价与客户资料**，按既定口径不得进入公开仓库。
> 把这些产物迁入公开区之前，必须逐项完成 [`docs/01-open-source-checklist.md`](docs/01-open-source-checklist.md)，其中 5 项为 **P0 阻塞**。
> 远端当前为 **public** 仓库；公开区仅骨架与文档、经扫描确认零真实数据，风险可控。请勿对 `private/` 使用 `git add -f`。

---

## 获取代码

```bash
git clone git@github.com:minFrank/smarthome-advisor.git
cd smarthome-advisor
```

> `private/` 不纳入版本控制：clone 下来只有骨架、文档与调研报告，**没有原型 HTML、PDF 与截图**。原型需从本地私有归档单独取得。

---

## 它解决什么问题

普通业主拿到一张全屋智能报价单，通常只有三个问题：*这够用吗？还会加多少钱？我能不能先不决定？* 现有工具大多从「画图 / 布点 / 出报价」的设计师视角出发，把答案直接推给客户。

本项目的顺序相反：

1. **先分档聊需求** —— L1「先帮我看看」（生活复述，先给后问）／L2「我大概有想法」（结构化需求单）／L3「我自己配」（直接改清单）。三档只改「怎么问、怎么呈现」，**不改「怎么算」**。
2. **诊断与场景同源** —— 评分卡、可增强项、场景判定读同一份设备清单；补齐后「离家模式」当场改为可自动落地。
3. **客户确认前不改方案** —— 补配默认不选、只做 A/B 预览，客户逐项确认后才写进正式方案；有回退。
4. **报价四项齐备** —— 官网合计 / 打包合计 / 优惠 / 服务费恒等可复算，价目表版本贯穿报价单与快照。
5. **只读快照** —— 方案完全编码进 URL fragment（deflate-raw → base64url），无数据库、无状态、不含身份信息，适合智能体在对话里返回。

对应流程不变量 I1–I8、验收用例 A1–A19、已拍板决策 D1–D13，见 [`docs/02-roadmap.md`](docs/02-roadmap.md)。

---

## 快速看原型

原型当前在隔离区，本地直接双击打开即可，**零依赖、可离线运行**：

```
private/design-archive/全屋智能-高保真交互原型-v1.html
```

右上角「需求自检」可一键跑 A1–A19；场景页支持 2D 户型施工图与 3D 轴测立体视图切换、四方位旋转、上传自家图纸叠加、放大看全图。

> 内核已落在 `packages/core/`，可直接 `node packages/core/index.mjs` 跑 13 项自检；`examples/` 有脱敏示例。目前**不要**照着原型里的价格去采购——它是脱敏前的真实报价口径，仅供需求验证。

---

## 目录结构

```
smarthome-advisor/
├── README.md  LICENSE  CONTRIBUTING.md  CHANGELOG.md  SECURITY.md  .gitignore
├── .github/                 # Issue / PR 模板
├── docs/                    # 可公开文档
│   ├── 00-repository-plan.md        # 目录规划与分区原则
│   ├── 01-open-source-checklist.md  # 脱敏与发布检查清单（P0）
│   ├── 02-roadmap.md                # 三阶段路线与不变量
│   ├── research/                    # 本轮两份调研报告
│   │   ├── 01-github-landscape.md   # GitHub 同类仓库
│   │   └── 02-wechat-articles.md    # 公众号同类文章
│   ├── product/  architecture/  design/  decisions/   # 设计文档迁入位
│   └── README.md
├── prototype/               # 脱敏原型迁入位
├── packages/core/           # ✅ 已落地：零依赖纯函数内核（13 项自检）
├── examples/                # 脱敏示例 Solution / 价目表 / 引导流程
├── scripts/
│   ├── link-workbuddy.mjs           # WorkBuddy 接线器（Skill + MCP，路径自动探测）
│   ├── build-dist.mjs               # 干净分发骨架构建器（build-dist 产物在 dist/，不入库）
│   ├── smarthome-advisor.SKILL.template.md
│   └── scan-secrets.mjs             # 公开区敏感词扫描
├── dist/                    # ⛔ 不入库：构建生成的可直接外发骨架（32 文件 / 905 KB）
└── private/                 # ⛔ 不纳入版本控制：真实资料隔离区
    ├── design-archive/      # 8 份 HTML（已含 12-08 最新版）
    ├── inputs/              # 2 份 PDF（真实报价单、客户沟通稿）
    └── demo-flow/           # 开发内核入口 + 真实图纸缓存 + 运行产物
```

## 第一版 Skill 分发

```bash
node scripts/build-dist.mjs          # 生成 dist/（纯代码 + 公开内核，含内置 cadkit-wasm，无客户数据 / 无 GPL 依赖）
# 把 dist/ 整个目录发给对方，对方执行：
node scripts/link-workbuddy.mjs      # 自动写好 Skill 与 MCP，路径按本机探测
node scripts/link-workbuddy.mjs --check
```

DXF 与 DWG 均开箱可用：DWG 由内核内置的 cadkit-wasm（MIT/Apache-2.0）在本机转换，无 npm 安装、无 GPL 依赖。报价默认 DEMO 示例价，真实采购价由销售填报后注入。

完整的分区理由、命名约定与迁入规则见 [`docs/00-repository-plan.md`](docs/00-repository-plan.md)。

---

## 与同类项目的区别

调研了 GitHub 上 15+ 个同类与相邻仓库，结论写在 [`docs/research/01-github-landscape.md`](docs/research/01-github-landscape.md)：

- **户型 3D / 可视化赛道已经很拥挤**（Home Assistant 生态的 floorplan、neonplan3d、NextFloor、栖居等），渲染不是本项目的护城河。
- **有一个几乎同赛道的中文项目**：[`lewistouchtech/Smart-Home-Automator`](https://github.com/lewistouchtech/Smart-Home-Automator)（MIT，户型图 → AI 识别 → 自动布点 → 报价 → 方案书），它从设计师 / 图纸侧出发、需要数据库与多模态 LLM；本项目从业主决策侧出发、纯内核无状态。
- **暂未发现**同时做「需求采集分层 + 客户确认门 + 诊断/场景同源 + 无状态只读快照 + Skill/MCP 多出口」的仓库，这是空位。

---

## 参与贡献

见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。最需要社区帮助的方向：脱敏示例价目表、户型模板、验收用例、各平台 Skill / 插件适配、中英双语文档。

## 许可证

[Apache-2.0](LICENSE)。第三方素材若有引入，将单独维护 `assets/LICENSES.md` 与 `NOTICE`。

---

*初步沟通资料，不作为施工与采购依据。仓库内所有价目数据在公开发布前必须替换为脱敏示例。*
