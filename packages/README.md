# Monorepo 包规划

> **已落地的是 `packages/core/`**：零依赖 ESM 纯函数内核（13 项自检），是本仓库唯一计算真相；
> 其余包仍为规划占位，尚未实现。下表描述目标形态，不代表当前代码。

## 依赖方向（单向）

```
schema  ←  core  ←  cli / mcp / api / web
data    ←  core
```

`core` 不依赖任何包以外的东西；所有出口共用同一个计算结果。

| 包 | 职责 | 关键约束 |
|---|---|---|
| `core` | 零依赖纯函数内核：`diagnose` / `quote` / `simulateScene` / `publishSnapshot`（+ 设计稿里的其余 5 项能力） | **不读 DOM、不读全局状态、不发网络请求**；Solution JSON 是唯一真相 |
| `schema` | Solution / GapReport / QuoteReport 的 JSON Schema 与 TS 类型，版本化校验 | 参考 OpenCalque 的「公开 schema + `validate` 命令」与 house-planner 的 zod schema |
| `data` | 脱敏示例价目表、户型模板、场景定义、规则模板 | 不含真实型号单价；价目表版本贯穿报价单与快照 |
| `cli` | `validate` / `quote` / `diagnose` / `snapshot` / `guide`（给 LLM 读的说明） | 与 MCP 共用同一内核，不重复实现规则 |
| `mcp` | WorkBuddy / 通用 MCP server（stdio + streamable http） | 工具描述取自 `schema`，避免文档与实现漂移 |
| `api` | 无状态 Serverless API（Hono），OpenAPI 3.0.1 契约 | 不落库；豆包 / 扣子插件需公网 HTTPS |
| `web` | 静态前端 + 只读快照页 `/s/index.html` | 快照页纯只读：0 编辑控件、不写本地存储、不发网络请求 |

## 工程约定

- 内核验收 = A1–A19 全部可执行化；CI 跑 `pnpm test` + `pnpm typecheck` + 敏感词扫描。
- 不变量 I1–I8 写在测试里，不写在注释里。
- 切换 `captureMode` 不得改变同一 Solution 的成交价与评分（I7）。
- 每条新增能力都要回答：它属于「怎么问 / 怎么呈现」还是「怎么算」？前者不得影响后者。

## 阶段①原型里的内核

目前 `calc` / `diagnose` / `simulateScene` / `publishSnapshot` 以纯函数形式写在原型 HTML 里，迁移时**直接搬逻辑、不重写口径**。
