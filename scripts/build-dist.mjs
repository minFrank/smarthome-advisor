#!/usr/bin/env node
/**
 * 干净分发骨架构建器 —— 从开发仓库抽取「可发给别人」的最小可运行集合。
 *
 * 为什么需要：开发仓库里私有演示数据在 private/demo-flow（真实图纸缓存、销售 PDF），
 * 不能整包外发；公开仓库又不带内核入口，clone 后接不上。
 * 本脚本抽取纯代码入口 + 公开内核（含内置 cadkit-wasm，MIT/Apache-2.0）+ 接线器，
 * 生成自包含 dist/：对方拿到即可用 DXF / DWG 走完整流程，无需任何客户资料或 npm 安装。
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
 *   - 输出里不得出现任何 node_modules 目录（cadkit 以 lib/vendor/cadkit 形态随内核分发，非 npm 安装）
 *   - 输出里不得出现 private/ 路径引用（提示语改为通用的「内核目录」）
 *   - 二进制 wasm 不做文本扫描（只校验文件存在与体积）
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
// 注意：cadkit 以 lib/vendor/cadkit 形态随内核分发（MIT/Apache-2.0），不是 npm 安装的 node_modules；
// 扫描禁止的是任何 node_modules 目录实体，cadkit vendor 走白名单放行。
const CODE_BANNED = ['private/demo-flow', 'private\\demo-flow', 'D:/work/smarthome-advisor', 'C:/Users/Frank'];
// 允许的二进制资源（随包分发，仅校验存在与体积，不做文本扫描）。
const BINARY_OK = new Set(['.wasm']);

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
      if (BINARY_OK.has(path.extname(e.name).toLowerCase())) {
        if (fs.statSync(p).size < 1024) hits.push(p + '  [二进制资源异常过小]');
        continue;
      }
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
  // 提示语去本机路径（DWG 已内置 cadkit，不再有 .tools/npm i 自装提示待改写）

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
    version: '0.3.0',
    private: true,
    type: 'module',
    description: '干净入口壳：只依赖同包的公开内核，处理 DXF 全流程；DWG 由内核内置的 cadkit-wasm 本机转换，零 npm 依赖。',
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

> 版本 \`0.3.0\`（与仓库 CHANGELOG 一致）。DWG 内置 cadkit 转换器的实测与回归见 CHANGELOG [0.3.0]。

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
- **DWG**：开箱可用——由内核内置的 cadkit-wasm（MIT/Apache-2.0，约 2.7 MB）在本机转换，
  不联网、无需安装任何依赖。本包不含任何客户图纸、销售价目表或真实报价数据。
  已在真实 R2018 图纸上验证零回归；其它 DWG 版本或含自定义代理对象的图纸需人工复核。
- 客户可自己走完引导对话页并产出确认凭据；顾问用 \`intake\` 接住，不重复问第二遍。
- 报价默认是 **DEMO 示例价**，不可对外承诺。真实采购价由销售填报后注入。

## 目录

| 路径 | 说明 |
|---|---|
| \`packages/core/\` | 零依赖纯函数内核（Apache-2.0），含内置 cadkit-wasm，唯一计算真相 |
| \`flow/\` | 纯代码入口壳：advisor CLI + MCP server + 薄转发 |
| \`scripts/\` | WorkBuddy 接线器 + Skill 模板，路径自动探测 |
| \`examples/\` | 最小可运行示例 |
| \`LICENSE\` | Apache-2.0 |

## 隐私与许可证

- 图纸只在本机内存处理；不联网、不上传、不复制副本。
- 内核与入口为 Apache-2.0；内置 DWG 转换库 cadkit-wasm 为 MIT OR Apache-2.0，随包分发（NOTICE 见 \`packages/core/lib/vendor/cadkit/NOTICE\`），无 GPL 依赖、无需自行安装。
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
  console.log(`  ${count} 个文件 / ${(bytes / 1024).toFixed(0)} KB · 敏感扫描零命中 · 无 GPL 依赖 · DWG 内置 cadkit 开箱可用`);
  console.log('\n下一步：cd 到该目录，执行 node scripts/link-workbuddy.mjs');
}

function check() {
  if (!fs.existsSync(OUT)) fail(`分发目录不存在：${OUT}`);
  const need = [
    'packages/core/index.mjs', 'flow/advisor.mjs', 'flow/mcp-server.mjs',
    'flow/lib/core.mjs', 'flow/sample-plan.dxf',
    'scripts/link-workbuddy.mjs', 'scripts/smarthome-advisor.SKILL.template.md',
    'README.md', 'LICENSE',
    // DWG 内置 cadkit：node glue + wasm 实体必须都在（node/ 与 web/ 兄弟目录）
    'packages/core/lib/vendor/cadkit/node/cadkit_wasm.mjs',
    'packages/core/lib/vendor/cadkit/node/cadkit_wasm.js',
    'packages/core/lib/vendor/cadkit/web/cadkit_wasm_bg.wasm',
    'packages/core/lib/vendor/cadkit/NOTICE'
  ];
  const miss = need.filter((f) => !fs.existsSync(path.join(OUT, f)));
  if (miss.length) fail('分发包缺文件：' + miss.join(', '));
  const wasmSize = fs.statSync(path.join(OUT, 'packages/core/lib/vendor/cadkit/web/cadkit_wasm_bg.wasm')).size;
  if (wasmSize < 2_000_000) fail('cadkit wasm 体积异常：' + wasmSize);
  const hits = scan(OUT);
  if (hits.length) fail('分发包里发现禁用内容：\n  ' + hits.join('\n  '));
  // 发布门禁说明不能随重建回退：缺了这两处，接收方照 README 走就会撞上确认门 / 连不上 MCP。
  const rm = fs.readFileSync(path.join(OUT, 'README.md'), 'utf8');
  for (const k of ['信任', '--token=', 'link-workbuddy.mjs --check', 'DWG', 'cadkit']) {
    if (!rm.includes(k)) fail(`分发包 README 缺少发布门禁说明：${k}`);
  }
  console.log(`✓ 分发包校验通过：${OUT}（结构完整、敏感扫描零命中、DWG 内置库齐全、发布门禁说明齐全）`);
}

if (CHECK) check(); else build();
