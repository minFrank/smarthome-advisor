#!/usr/bin/env node
/**
 * 干净分发骨架构建器 —— 从开发仓库抽取「可发给别人」的最小可运行集合。
 *
 * 为什么需要：开发仓库里内核在 private/demo-flow（含真实图纸缓存、销售 PDF、
 * GPL WASM 转换器），不能整包外发；公开仓库又不带内核入口，clone 后接不上。
 * 本脚本抽取纯代码入口 + 公开内核 + 接线器，生成自包含 dist/：
 * 对方拿到即可用 DXF 走完整流程，无需接触任何客户资料或 GPL 依赖。
 *
 * 零依赖，只用 node 内置模块。
 *
 * 用法：
 *   node scripts/build-dist.mjs                 # 生成 dist/
 *   node scripts/build-dist.mjs --out=<目录>    # 指定输出（绝对路径）
 *   node scripts/build-dist.mjs --check         # 只校验现有 dist，不重写
 *
 * 安全约束（构建时强制校验，命中即失败）：
 *   - 输出里不得出现客户图纸名、客户小区名、真实成交价
 *   - 输出里不得出现 GPL 包本体（node_modules / WASM）
 *   - 输出里不得出现 private/ 路径引用（提示语改为通用的「内核目录」）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.dirname(HERE);
const argv = process.argv.slice(2);
const flag = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const CHECK = argv.includes('--check');
const OUT = flag('out') ? path.resolve(flag('out')) : path.join(REPO, 'dist');

const fail = (m) => { console.error('✗ ' + m); process.exit(1); };

// 客户数据：任何文件零容忍。
// 与 scan-secrets.mjs 同样用拼接构造，避免禁止词表本身成为扫描命中源。
const DATA_BANNED = [
  ['同', '曦'].join(''),
  ['艺术', '家园'].join(''),
  ['19', '-111'].join(''),
  ['¥10', ',119'].join(''),
  ['¥12', ',573'].join('')
];
// 代码里的本机耦合：路径写死就不叫可迁移分发包。
// 注意：GPL 包名（@mlightcad / libredwg）出现在「请自行安装」的提示里是合规说明，
// 不等于随包分发 GPL 代码；真正禁止的是 node_modules / WASM 实体，下面 scan 单独查。
const CODE_BANNED = ['private/demo-flow', 'private\\demo-flow', 'D:/work/smarthome-advisor', 'C:/Users/Frank'];

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

function rewrite(file, pairs) {
  let s = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) s = s.split(a).join(b);
  fs.writeFileSync(file, s, 'utf8');
}

function scan(dir) {
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name === 'node_modules') hits.push(p + '  [node_modules]'); else walk(p); continue; }
      const text = fs.readFileSync(p, 'utf8');
      for (const k of DATA_BANNED) if (text.includes(k)) hits.push(p + '  [客户数据:' + k + ']');
      if (/\.(mjs|js|json)$/i.test(e.name)) {
        for (const k of CODE_BANNED) if (text.includes(k)) hits.push(p + '  [本机耦合:' + k + ']');
      }
    }
  };
  walk(dir);
  return hits;
}

function build() {
  if (!fs.existsSync(path.join(REPO, 'packages', 'core', 'index.mjs'))) fail('找不到公开内核 packages/core');
  const flowSrc = path.join(REPO, 'private', 'demo-flow');
  for (const f of ['advisor.mjs', 'mcp-server.mjs', 'sample-plan.dxf']) {
    if (!fs.existsSync(path.join(flowSrc, f))) fail(`缺少内核入口：private/demo-flow/${f}`);
  }
  if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // 1. 公开内核（唯一真相，整目录复制）
  copyDir(path.join(REPO, 'packages', 'core'), path.join(OUT, 'packages', 'core'));
  fs.writeFileSync(path.join(OUT, 'packages', 'core', '.gitkeep'), '');

  // 2. 纯代码入口 + 薄转发（不含 .tools / out / out-real / inputs）
  fs.mkdirSync(path.join(OUT, 'flow', 'lib'), { recursive: true });
  for (const f of ['advisor.mjs', 'mcp-server.mjs', 'sample-plan.dxf']) {
    fs.copyFileSync(path.join(flowSrc, f), path.join(OUT, 'flow', f));
  }
  for (const f of fs.readdirSync(path.join(flowSrc, 'lib')).filter((x) => x.endsWith('.mjs'))) {
    fs.copyFileSync(path.join(flowSrc, 'lib', f), path.join(OUT, 'flow', 'lib', f));
  }
  // 薄转发原本从 private/demo-flow/lib 回到仓库根；在 dist 里只回两级到 dist/packages。
  for (const f of fs.readdirSync(path.join(OUT, 'flow', 'lib')).filter((x) => x.endsWith('.mjs'))) {
    const p = path.join(OUT, 'flow', 'lib', f);
    rewrite(p, [["'../../../packages/core/", "'../../packages/core/"],
                ['"../../../packages/core/', '"../../packages/core/']]);
  }
  // 提示语去本机路径
  rewrite(path.join(OUT, 'flow', 'mcp-server.mjs'), [
    ['未安装 · 在 private/demo-flow/.tools 执行 npm i', '未安装 · 在内核目录/.tools 执行 npm i'],
  ]);
  rewrite(path.join(OUT, 'flow', 'lib', 'dwg2dxf.mjs'), [
    ['在 private/demo-flow/.tools 下执行 npm install @mlightcad/libredwg-web',
     '在内核目录/.tools 下自行安装 GPLv3 的 libredwg WASM（本分发包不含该依赖）'],
    ['依赖：private/demo-flow/.tools/node_modules/@mlightcad/libredwg-web（npm 包，GPLv3，仅隔离区使用）',
     '依赖：可选的本机 libredwg WASM（GPLv3，需用户自行安装；本分发包不含）。不安装时 DXF 路径完全可用。'],
  ]);

  // 3. 接线器 + Skill 模板
  fs.mkdirSync(path.join(OUT, 'scripts'), { recursive: true });
  for (const f of ['link-workbuddy.mjs', 'smarthome-advisor.SKILL.template.md']) {
    fs.copyFileSync(path.join(HERE, f), path.join(OUT, 'scripts', f));
  }
  // 4. 示例
  copyDir(path.join(REPO, 'examples'), path.join(OUT, 'examples'));
  // 5. 许可证
  fs.copyFileSync(path.join(REPO, 'LICENSE'), path.join(OUT, 'LICENSE'));

  // 6. 精简 package.json：去掉 GPL 可选依赖，避免对方 npm i 时误装
  fs.writeFileSync(path.join(OUT, 'flow', 'package.json'), JSON.stringify({
    name: 'smarthome-advisor-dist-flow',
    version: '0.2.1',
    private: true,
    type: 'module',
    description: '干净入口壳：只依赖同包的公开内核，处理 DXF 全流程。DWG 转换需用户自行安装可选 GPL 依赖。',
    license: 'Apache-2.0',
    engines: { node: '>=18' },
    scripts: {
      advisor: 'node advisor.mjs',
      mcp: 'node mcp-server.mjs',
      quote: 'node advisor.mjs sample-plan.dxf quote --json'
    },
    dependencies: {}
  }, null, 2) + '\n');

  // 7. 分发包 README
  fs.writeFileSync(path.join(OUT, 'README.md'), `# 全屋智能顾问 · 第一版分发包

> 版本 \`0.2.1\`（与仓库 CHANGELOG 一致）。发布演练与回归基线见仓库 CHANGELOG [0.2.1]。

一套能在本机跑的「CAD 户型图 → 需求引导 → 方案 → 3D → 报价」工具，以 WorkBuddy Skill / MCP 形式接入。
图纸只在本机处理，不联网、不上传、不进版本库。

## 三步接上 WorkBuddy

\`\`\`bash
node scripts/link-workbuddy.mjs          # ① 写入 Skill 与 MCP 注册
node scripts/link-workbuddy.mjs --check  # ② 体检：两项都 ✓ 即可
\`\`\`

③ **在 WorkBuddy 里信任新 MCP**：重启 WorkBuddy → 打开连接器管理页 → 右上角自定义连接器入口 →
对 \`smarthome-advisor\` 点「信任」，然后新开一个对话，说「帮我看看这张户型图」即可触发。
**漏掉这一步**的话 Skill 能触发、但 10 个 MCP 工具不会出现，顾问会退回 CLI 兜底。

也可不用 WorkBuddy，直接用 CLI（**按这个顺序**）：

\`\`\`bash
node flow/advisor.mjs <你的图纸.dxf> observe                     # 可选：L1 观察卡（之后仍必走 guide）
node flow/advisor.mjs <你的图纸.dxf> guide                       # 生成客户自助引导页，发给客户
# 客户在引导页点「按这个方向继续」，复制「结构化凭据」发回，存成 token.json
node flow/advisor.mjs <你的图纸.dxf> intake --token=@token.json  # 接住需求，不重复问第二遍
node flow/advisor.mjs <你的图纸.dxf> quote  --token=@token.json  # 出方案与报价
\`\`\`

> \`quote\` / \`compare\` / \`confirm\` / \`publish\` **都必须带 \`--token\`**，没有客户凭据会被直接拒绝
> （确认门 I8，口头点头或话术不算）；\`observe\` / \`guide\` / \`design\` / \`design3d\` 不需要凭据。
> 凭据也可以直接写 \`--token='{...}'\`，但用 \`@文件\` 更稳妥（凭据里可能含 = 或引号）。
> 凭据绑定图纸指纹，换一张图纸要请客户重走引导页复制新凭据。

## 能做什么

- **DXF**：完整支持，零依赖、纯本机。
- **DWG**：需你自行安装 GPLv3 的 libredwg WASM（放在 \`flow/.tools\`）。本包**不含**该依赖，
  也不含任何客户图纸、销售价目表或真实报价数据。未安装时 DXF 流程不受影响。
- 客户可自己走完引导对话页并产出确认凭据；顾问用 \`intake\` 接住，不重复问第二遍。
- 报价默认是 **DEMO 示例价**，不可对外承诺。真实采购价由销售填报后注入。

## 目录

| 路径 | 说明 |
|---|---|
| \`packages/core/\` | 零依赖纯函数内核（Apache-2.0），唯一计算真相 |
| \`flow/\` | 纯代码入口壳：advisor CLI + MCP server + 薄转发 |
| \`scripts/\` | WorkBuddy 接线器 + Skill 模板，路径自动探测 |
| \`examples/\` | 最小可运行示例 |
| \`LICENSE\` | Apache-2.0（不含 GPL 依赖） |

## 隐私与许可证

- 图纸只在本机内存处理；不联网、不上传、不复制副本。
- 内核与入口为 Apache-2.0；DWG 转换依赖 GPLv3，属**可选本机能力**，由使用者自行安装并自行评估合规。
- 报价在客户确认门前不输出清单/价格/评分（I8），确认后各出口同源（I9）。
`);

  const hits = scan(OUT);
  if (hits.length) fail('分发包里发现禁用内容，构建中止：\n  ' + hits.join('\n  '));
  let count = 0, bytes = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else { count++; bytes += fs.statSync(p).size; }
  } };
  walk(OUT);
  console.log(`✓ 分发骨架已生成：${OUT}`);
  console.log(`  ${count} 个文件 / ${(bytes / 1024).toFixed(0)} KB · 敏感扫描零命中 · 无 GPL 依赖`);
  console.log('\n下一步：cd 到该目录，执行 node scripts/link-workbuddy.mjs');
}

function check() {
  if (!fs.existsSync(OUT)) fail(`分发目录不存在：${OUT}`);
  const need = [
    'packages/core/index.mjs', 'flow/advisor.mjs', 'flow/mcp-server.mjs',
    'flow/lib/core.mjs', 'flow/sample-plan.dxf',
    'scripts/link-workbuddy.mjs', 'scripts/smarthome-advisor.SKILL.template.md',
    'README.md', 'LICENSE'
  ];
  const miss = need.filter((f) => !fs.existsSync(path.join(OUT, f)));
  if (miss.length) fail('分发包缺文件：' + miss.join(', '));
  const hits = scan(OUT);
  if (hits.length) fail('分发包里发现禁用内容：\n  ' + hits.join('\n  '));
  // 发布门禁说明不能随重建回退：缺了这两处，接收方照 README 走就会撞上确认门 / 连不上 MCP。
  const rm = fs.readFileSync(path.join(OUT, 'README.md'), 'utf8');
  for (const k of ['信任', '--token=', 'link-workbuddy.mjs --check']) {
    if (!rm.includes(k)) fail(`分发包 README 缺少发布门禁说明：${k}`);
  }
  console.log(`✓ 分发包校验通过：${OUT}（结构完整、敏感扫描零命中、发布门禁说明齐全）`);
}

if (CHECK) check(); else build();
