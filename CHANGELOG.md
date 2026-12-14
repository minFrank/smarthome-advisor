# 更新日志

所有重要变更记录在此，格式参考 Keep a Changelog。版本语义：`0.x` 表示尚未公开发布完整应用。

## [Unreleased]

### 待完成（P0，公开发布阻塞）
- 原型 `SKUS` 替换为脱敏示例价目表，同步基准数字与 A1–A19 断言
- 设计文档脱敏复核后迁入 `docs/product/`、`docs/architecture/`、`docs/design/`
- 原型脱敏后迁入 `prototype/`
- 补英文 README 全文与 `assets/LICENSES.md`

详见 [`docs/01-open-source-checklist.md`](docs/01-open-source-checklist.md)。

## [0.3.0] - 2026-12-14 · DWG 转换内置，摆脱 GPL 依赖

把 DWG → DXF 转换器从 GPL-3.0 的 libredwg 换成 **cadkit-wasm（MIT OR Apache-2.0）**，随内核分发。DXF / DWG 现在都开箱可用，接收方无需自行安装任何依赖或评估 GPL 合规。

### 决策依据（数据实测）

用同一张真实图纸「同曦艺术家园19-111」（AC1032 / R2018）跑三引擎对比，同一套内核解析：

| 引擎 | 许可证 / 体积 | 房间 | 面积 | 完整业务链路 |
|---|---|---|---|---|
| libredwg（原基线） | GPL-3.0 / 9.8 MB | 12 | 125.34 m² | 基准 |
| **cadkit-wasm** | MIT/Apache-2.0 / 2.9 MB | 12 | 125.36 m² | 逐项一致（43 规则行 / 齐全度 7.67 / 成交价 ¥3,958 / 12 房 6 场景） |
| nasjidwg | MIT / 3.0 MB | 0 | — | DXF 版本头写错，解析失败，不可用 |

cadkit 转换耗时 491ms（libredwg 753ms），更快且许可证与本项目同源。

### 变更

- `packages/core/lib/dwg2dxf.mjs`（新）：内置 cadkit-wasm 转换，保持 `dwgAvailable/dwgVersion/dwgToDxf` 签名；从模块自身路径定位 wasm，任意 cwd 可用。`private/demo-flow/lib/dwg2dxf.mjs` 改为薄转发，单一真相在公开内核。
- `packages/core/lib/vendor/cadkit/`：随包内置 `node/`（glue 3 文件）+ `web/cadkit_wasm_bg.wasm`（2.68 MB）+ NOTICE；`node/` 与 `web/` 必须保持兄弟目录（glue 用 `__dirname/../web/` 定位）。
- 全仓口径统一：core/README、SKILL 模板、顶层 README、SKILL 故障处理、MCP `health`、构建器 README 模板，全部从「自装 GPL / 只支持 DXF」改为「内置 cadkit / DXF+DWG 开箱」。
- 构建器：`build-dist.mjs` 放行 `.wasm` 二进制（仅校验体积）、`--check` 增 cadkit 齐全断言；技能包构建器同步放行 `.wasm` 并删掉 GPL 自装提示改写。
- **破坏性变更**：旧版本里依赖 `.tools/node_modules/@mlightcad/libredwg-web` 的本地链路不再使用；`readError`（libredwg 告警码）字段保留为 0，实际告警改用 `warningCount`。CLI 用法不变。

### 验证

内核自检 13/13；真实 R2018 图纸经内置 cadkit 转换后 A+ 路线 12 房间 / 125.36 m² / C1–C15 全通过，与 GPL 基线零回归；两个分发包从任意 cwd 开箱转换成功。

### 已知边界

仅验证一张 R2018 图纸；其它 DWG 版本、以及天正 / 浩辰 / CAXA 的自定义代理对象可能解析不完整，需人工看图复核。wasm 使两个包体积从约 274 KB 增至约 3 MB。

## [0.2.2] - 2026-12-13 · 发布门禁文档修复

发布演练（仓库外独立目录 + 隔离用户目录，模拟接收方从零安装并走完客户流程）发现两处会让第一版卡住的**文档阻塞**。本版只修文档与构建器，内核与确认门代码零改动。

### 修复

- **分发包 README 的 CLI 示例与确认门冲突**：示例里 `node flow/advisor.mjs <图纸.dxf> quote` 缺 `--token`，照抄必被 I8 拒绝。改为 `observe`（可选）→ `guide` → 客户复制结构化凭据 → `intake` → `quote` 的正确顺序，写明 `quote`/`compare`/`confirm`/`publish` 四个出口都必须带 `--token`、凭据绑定图纸指纹，并提示用 `@文件` 传凭据更稳妥。
- **漏掉 MCP 信任步骤**：分发包 README 原本只写「重启 WorkBuddy」，补上连接器管理页对 `smarthome-advisor` 点「信任」的第 ③ 步与漏掉的后果（Skill 能触发但 10 个 MCP 工具不出现，顾问退回 CLI 兜底）。SKILL 模板里原本已有该提示，属 README 与模板口径不一致。
- 顶层 `README.md` 状态表与「不含可运行的应用代码」警告、`packages/README.md` 的「只有占位」口径同步为第一版现状；`dist/flow/package.json` 版本与 CHANGELOG 对齐为 `0.2.1`。
- 构建器 `--check` 增加 README 门禁说明断言，防止后续重建把这两处说明回退掉。

### 验证

分发包重建后 `--check` 通过；zip 解压到独立目录、用隔离用户目录复测：接线安装与体检双 ✓、内核自检 13/13、`guide` 指纹一致、无凭据 `quote` 被拒、带凭据 `intake`/`quote` 同源（36 件 / ¥4,589）、MCP 10 工具且 `quote` 仍强制 `token`，均不回退。

## [0.2.1] - 2026-12-13 · 流程断点修复

对整体产品流程做了一次端到端评审（产品口径 + 代码链路 + 实测），修掉三处会让第一版卡住客户的断点。

### 修复

- **客户页与出价铁律口径冲突**：引导页原本把结构化凭据标为「选填」、主推「给顾问的话」，但出价铁律要求凭据必填，客户按主提示只发话术必被拒、要回去再复制一次。现把凭据提为**主卡片「必复制」+ 主按钮**，话术降为折叠的「选填，人读辅助，不能代替凭据」；确认门说明与边界文案同步。无头浏览器全流程复测：主按钮指向凭据、`confirmed=true`、零 JS 错误。
- **观察卡路径走不到报价**：SKILL 阶段一要求「客户刚给图纸必须先跑 observe」，但观察卡不产出凭据，正文也没写之后必须转 guide。现 SKILL 阶段一加「**下一步（必走）**」、guide 段改称「确认凭据的唯一来源」；观察卡客户页与 observe 话术里「说一句按这个方向继续我就出清单」这类过时承诺，改为「顾问会再发引导页，您在里面点确认并复制回凭据」；MCP `instructions`、guide 的 hint 与终端输出同步。
- **凭据未绑定图纸**：`validateIntakeToken` 原本只把 `fingerprint` 作 note 标注，实测示例图纸凭据可给真实图纸出价。现 advisor 在五个出价出口统一校验 `token.fingerprint === planFingerprint(PLAN)`，不符直接拒绝并提示客户针对当前图纸重走引导页；`guide --json` 增 `fingerprint` 便于核对。

### 文档与回归

- SKILL「当前状态」段原为「隔离区 dry-run，D14–D18 待拍板」「阶段③未开工」等过时叙述，重写为第一版状态、回归基线与已知边界；CLI 模式列表补 `design3d`；新增凭据 `diagramConfirms` 为 `no` / `unsure` 时须先与客户核对再出方案的口径（对应流程图 N28「纠正也是真实输入」）。
- **新增客户流程回归** `run-customer-flow.mjs`（隔离区）：一份真实凭据串起 `intake` / `quote` / `compare` / `confirm` / `publish` / `design3d`，覆盖 I9 同源、无凭据 / 未确认 / 错误指纹 / 跨图纸拒绝、确认前四出口零泄露，示例与真实图纸各 16/16。补的是 `run-flow` 12/12 与 `run-real` 15/15 覆盖不到的那一层——那两个直调内核纯函数，证明的是计算链同源，不是客户流程可达。

### 全量回归

内核 13/13、示例 12/12、真实 15/15、客户流程 16/16（两种图纸）、MCP 10 工具（带凭据 7 连调全通、无凭据 4 出口全拒）、接线器双 ✓、敏感扫描零命中；分发包重建（32 文件 / 909 KB）含新口径与门禁，独立目录带凭据出价通过、无凭据被拒。

## [0.2.0] - 2026-12-13 · 可分发内核 + 客户自助引导 + 确认门系统强制

> 本版为**可发放给他人安装使用的第一版**（`0.x` 仍表示尚未公开发布完整应用）。涉及 5 个提交：`209177e` → `22ae463` → `182d975` → `c9303a8` → `d302e6c`。

### 本次重点：确认门 I8 从「Agent 自觉遵守」升级为「系统强制」

**问题来源**：对 Agent 行为层做了一次专项测试（MCP 协议直调 7 工具 + 三轮独立 Agent 盲测）。结论是**没有「无脑提前报价」**——冷启动和催价压力都被 SKILL 文案挡住；但发现一个**合法后门**：

- `quote` / `compare` / `publish` 工具层零确认校验，一旦被调就直接返回价格；
- SKILL 里「出个报价」既是确认门内的点头短语、又是阶段二 `quote` 的触发词，规则自相冲突；
- 盲测场景「客户只发回人读话术、没发 JSON 凭据，说『就按这个方向继续，出个方案报价』」中，Agent **直接手工映射参数调 `quote` 出了价**，依据正是 SKILL 自己写的「客户只发回话术时，按话术手工填 `quote` 选项」。

也就是说，I8 当时靠模型听话，不靠机制拦。本版按「先堵 SKILL 文案（B）、再改代码硬校验（A）」的顺序把这条路物理关闭。

**B · 文案层**（提交 `d302e6c`，`scripts/smarthome-advisor.SKILL.template.md`）
- 新增**「出价铁律」**置于两阶段流程之前、标为最高优先级并覆盖全文所有触发词：四个会出价或发报价的出口必须传客户凭据，客户催价、说「直接出报价」「按这个配」都不改变。
- 删除「客户只发回话术时按话术手工填 `quote` 选项」后门，改为「话术不能代替凭据，请客户回引导页点确认并复制凭据」；补充「不要替客户把 `confirmed` 改成 true，也不要自己伪造凭据」。
- `description`、阶段二前提、`publish` 段、观察卡提示口径统一；`--token` 写入选项表并标为必填。

**A · 代码层**（隔离区，按约定不入库；已装机生效并重建分发包）
- `advisor.mjs`：把 `intake` 的凭据校验抽成 `PAID_MODES = [intake, quote, compare, confirm, publish]` 五个出口共用 `validateIntakeToken`，无凭据 / 凭据未确认一律直接拒绝并给出中文原因。
- `mcp-server.mjs`：`quote` / `compare` / `confirm` / `publish` 的 `inputSchema` 将 `token` 列为 `required`，描述写明系统强制确认门；清掉 `intake` 描述里「改用 quote 手工填参数」的过时旁路，同步 `observe` 的 hint 与 `initialize` 的 `instructions`（新增「出价铁律·系统强制」段）。

> ⚠️ **破坏性变更**：旧版 `quote` / `compare` / `confirm` / `publish` 无需凭据即可调用，现在**必须**携带客户在引导页点「按这个方向继续」后复制的凭据（`confirmed=true`）。迁移方式：先 `smarthome_guide`（或 `guide`）把引导页发给客户 → 客户发回凭据 → `smarthome_intake` 接住，或在上述四出口直接传 `token`。

**验证**：CLI 四出口无凭据 / 未确认凭据全部拒绝、有效凭据全部通过；MCP 四出口无 `token` 全部 `isError` 且中文原因可见、有 `token` 全部 `ok`；**盲测复测同一场景**——加固前 Agent 直接调 `quote` 出价，加固后改为先 `guide` 并明确拒绝无凭据出价。复测还揪出并修掉 `intake` 描述里一处残留过时文案。

### 新增

- **可分发零依赖内核包** `packages/core/`（`22ae463`）：把业务逻辑从 DOM / CLI 抽成纯函数内核，Solution JSON 为唯一真相；含 DXF 房间级解析、规则配单、报价与齐全度诊断、逐房间 3D 灯光设计与漫游页、L1 观察卡客户页、内联 Three.js（MIT，保留 SPDX）。`node index.mjs` 可跑 13 项自检。
- **客户自助引导对话页**（`182d975`，`packages/core/lib/guide.mjs`）：纯函数 `buildGuide` / `collectDemand` / `makeIntakeToken` / `validateIntakeToken` / `renderGuidePage` + 自包含客户页。客户自己走完「选三档聊法 → 我看到的你家 → 图纸确认题 → 7 个生活需求题 → 回显『我理解成…对吗』→ 点『按这个方向继续』→ 产出话术与结构化凭据」。三档只改问法不改计算（I7）；确认门前无清单 / 价格 / 评分（I8）；`intake` 与 `quote` 同一计算链（I9）。
- **新出口**：advisor 增 `guide` / `intake` 模式，MCP 增 `smarthome_guide` / `smarthome_intake`（共 10 工具）；公开示例 `examples/guide-flow.mjs`。
- **WorkBuddy 接线器**（`209177e`，`scripts/link-workbuddy.mjs`）+ Skill 模板：从仓库位置自动探测内核、渲染 `{{FLOW_DIR}}` 占位符、幂等生成 `~/.workbuddy/mcp.json`，解决换机器路径写死问题。
- **干净分发骨架**（`c9303a8`，`scripts/build-dist.mjs`）：零依赖构建出自包含 `dist/`（32 文件 / 约 965 KB），只含公开内核 + 纯代码入口壳 + 接线器 + Skill 模板 + 示例 + Apache-2.0 LICENSE；**不含**隔离区真实图纸 / 销售 PDF / GPL WASM / `node_modules`。构建时改写薄转发路径并强制敏感扫描。`dist/` 被 `.gitignore` 排除，不入库避免双份内核漂移。

### 修复

- `advisor.mjs` 选项解析原按所有 `=` 切分，凭据 JSON 含 `=` 会被截断 → 改为只在首个 `=` 切分。
- MCP `callAdvisor` 原本吞掉 stderr，凭据被拒只报 "Command failed" → 改为透出中文拒绝原因。
- health 检查 Three.js 用旧路径，恒报「未安装」→ 改为开发仓库 / 分发包两种层级都认。
- 引导页初版两个真 bug：`\n` 在生成页单引号字符串里变成真实换行导致内联 JS 语法错；初始 phase 写成 `intro` 跳过三档入口。
- 3D 页 `innerHTML` 注入面补 `escHTML()`，来自图纸的文字全部转义。

### 清理与收敛

- 工作区根目录 8 份重复设计 HTML：6 份哈希相同、2 份（PRD、架构方案）工作区为较新版本 → **先同步新版进 `private/design-archive/`、校验 8/8 一致后才删副本**，归档成为唯一真相。
- 删除隔离区内核迁移备份、过时 MIT 许可证备份、35 张含真实成交价 / 型号名的阶段①验证截图、临时测试文件（约 31 MB → 25 MB）；`private/README.md` 与顶层 `README.md` 目录结构同步。

### 分发与部署

- 接线器探测顺序改为 `--flow` > `<repo>/flow`（分发包）> 私有隔离区（开发仓库），去掉写死路径；安装提示统一为「内核目录」。
- 接收方模拟验证：把 `dist/` 复制到仓库外用隔离 `USERPROFILE` 跑接线器（不污染本机安装），安装后 `--check` 双 ✓、内核 13/13、`observe`/`guide`/`quote`/`design3d` 全通、MCP 10 工具正常、3D 页内联 Three.js 生效。
- 远端 `main` 与本地 HEAD 一致（快进推送，未使用 force push）；`git ls-tree -r origin/main` 核对 `private/` 跟踪数 0，GPL WASM / `node_modules` / `dist/` 均不在远端。

### 回归基线

内核自检 13/13、示例流程 12/12、真实图纸 15/15、MCP 10 工具、接线器双 ✓、敏感词扫描零命中；引导页用无头浏览器驱动走通全流程、零 JS 错误、零外链、零价格 / 评分、零客户图纸名。

### 已知边界（本版未解决）

- **报价仍是 DEMO 示例价**：真实采购价目表（销售填报）尚未提供，注入机制已就绪。对外不应说「能报价」。
- **引导是点选式，不是自然语言对话**：客户能自己走完需求采集，但不能自由输入一句话。对外不应说「智能对话」。
- **DWG 需接收方自行安装 GPLv3 转换器**（合规由对方评估）；分发包只支持 DXF。
- Expert 集成形态、±10~20% 估算精度的真实成交数据验证仍未做；尚无真人客户使用反馈。

## [0.1.0] - 2026-11-29 · 开源仓库骨架

### 新增
- 建立 `D:\work\smarthome-advisor\` 仓库根，按「可公开 / 隔离区」两分区规划目录。
- 归档现有全部产物：8 份 HTML、2 份 PDF、三批截图（共 45 个文件）到 `private/`，由 `.gitignore` 排除；源工作区文件一行未动。
- 补齐开源骨架：README（中英摘要）、LICENSE、CONTRIBUTING、SECURITY、CHANGELOG、`.gitignore`、Issue / PR 模板。
- 新增文档：目录规划、脱敏与发布检查清单、三阶段路线（I1–I8 / A1–A19 / D1–D13）、文档索引。
- 新增两份调研：GitHub 同类仓库、微信公众号同类文章。
- 建立 `packages/` 七个包的占位目录与 `examples/` 脱敏示例 Solution。
- 接入远端 `git@github.com:minFrank/smarthome-advisor.git`（`main`，public），完成首次推送：以远端 `Initial commit` 为基线线性提交，未使用 force push；`private/` 未进入版本控制。
- 新增 `scripts/scan-secrets.mjs`：公开区敏感词自动扫描，只扫产物与代码、跳过隔离区与说明文档，命中即失败；`CONTRIBUTING.md` 与检查清单改为调用它。
- 移除公开文档中残留的真实型号与单价举例；检查清单口径更新为「真实数据产物禁止进 public 远端」，并标注远端为 public 的风险与前置条件。
- 许可证以远端初始提交为准定为 **Apache-2.0**（含明确专利授权条款），同步 README / 路线图 / 调研建议 / 包目录说明；原拟的 MIT 文本备份在隔离区 `private/LICENSE-MIT.backup.txt`，未入库。

### 说明
- **本轮未编写任何应用代码**，符合「方案设计先给、确认后再执行」。
- 阶段②（智能体 / Skill）与阶段③（WorkBuddy 联动）仍等明确开工指令。

## [阶段① 历史] 2026-11-14 ~ 11-28 · 高保真交互原型

- 11-14：交付单文件零依赖高保真原型，内置 A1–A19 自检（19/19），浏览器端到端 12/12。
- 11-15：完成手机端适配（390 / 360 / 1440 三档 41/41 断言）；修复 2D 效果图默认空白问题。
- 11-15：2D 图改为真正的矢量户型平面（墙 / 门窗 / 家具 / 点位），支持上传底图叠加与手动对齐。
- 11-28：新增 3D 轴测立体剖视视图（四方位旋转、灯光光锥、设备光柱），保留 2D 施工图视角；23/23 断言通过。

> 上述原型文件目前位于 `private/design-archive/`，尚未公开发布。
