# 更新日志

所有重要变更记录在此，格式参考 Keep a Changelog。版本语义：`0.x` 表示尚未公开发布完整应用。

## [Unreleased]

### 待完成（P0，公开发布阻塞）
- 原型 `SKUS` 替换为脱敏示例价目表，同步基准数字与 A1–A19 断言
- 设计文档脱敏复核后迁入 `docs/product/`、`docs/architecture/`、`docs/design/`
- 原型脱敏后迁入 `prototype/`
- 补英文 README 全文与 `assets/LICENSES.md`

详见 [`docs/01-open-source-checklist.md`](docs/01-open-source-checklist.md)。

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
