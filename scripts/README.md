# 脚本目录

## 已提供

| 脚本 | 作用 | 状态 |
|---|---|---|
| `scan-secrets.mjs` | 公开区敏感词扫描（真实品牌 / 报价单编号 / 真实金额 / 来源标记），零依赖，命中即退出码 1 | ✅ 现在可跑：`node scripts/scan-secrets.mjs` |

## 阶段②起建议补

| 脚本 | 作用 |
|---|---|
| `validate-solution.mjs` | 用 `schema` 校验 `examples/*.json` 与实际 Solution |
| `check-baseline.mjs` | 复算基准数字，确保文档、断言、快照一致（I1） |
| `build-web.mjs` | 构建静态前端与只读快照页 |
| `snapshot-roundtrip.mjs` | deflate-raw → base64url → 解码闭环验证 |

> 脱敏检查必须自动化，不能只靠人工 checklist。扫描范围排除 `private/`，但**公开区零命中**才算通过。
