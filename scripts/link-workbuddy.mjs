#!/usr/bin/env node
/**
 * WorkBuddy 接线器 —— 把「智能家居顾问」Skill / MCP 接成一个可迁移的安装。
 *
 * 解决什么：
 *   旧版 ~/.workbuddy/skills/.../SKILL.md 与 ~/.workbuddy/mcp.json 里写死了
 *   D:/work/smarthome-advisor/private/demo-flow 这台机器的绝对路径。换机器 / 改目录
 *   就断。本脚本从「仓库位置」自动探测 demo-flow，把占位符模板渲染成实际 Skill，
 *   并生成/校验 mcp.json——换环境后重跑一次即可恢复，不再手改路径。
 *
 * 设计约束：
 *   - 零依赖（只用 node 内置模块）。
 *   - 业务内核仍在 private/（被 .gitignore 排除，含真实图纸/GPL 依赖，绝不入库）。
 *     本脚本与 SKILL 模板只含「怎么找到内核」的指令，不含真实数据、不含内核代码。
 *   - 默认只在本机 ~/.workbuddy/ 下写 Skill 文档与 mcp 配置，不碰仓库源码。
 *
 * 用法：
 *   node scripts/link-workbuddy.mjs                 # 安装 / 刷新接线
 *   node scripts/link-workbuddy.mjs --check         # 只体检，不写文件
 *   node scripts/link-workbuddy.mjs --flow=<dir>    # 内核不在默认位置时手动指定
 *   node scripts/link-workbuddy.mjs --uninstall     # 移除本 Skill 与 mcp 注册项
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.dirname(HERE);
const TEMPLATE = path.join(HERE, 'smarthome-advisor.SKILL.template.md');
const HOME = os.homedir();
const SKILL_DIR = path.join(HOME, '.workbuddy', 'skills', 'smarthome-advisor');
const SKILL_MD = path.join(SKILL_DIR, 'SKILL.md');
const MCP_JSON = path.join(HOME, '.workbuddy', 'mcp.json');
const SERVER_KEY = 'smarthome-advisor';

const argv = process.argv.slice(2);
const flag = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const CHECK = argv.includes('--check');
const UNINSTALL = argv.includes('--uninstall');
const FLOW_OVERRIDE = flag('flow');
const NO_MCP = argv.includes('--no-mcp');

const fail = (m) => { console.error('✗ ' + m); process.exit(1); };
const toPosix = (p) => p.split(path.sep).join('/');

// 探测内核目录：优先手动指定，其次仓库内 private/demo-flow。
function locateFlow() {
  const candidates = [
    FLOW_OVERRIDE,
    path.join(REPO, 'private', 'demo-flow'),
  ].filter(Boolean).map((p) => path.resolve(p));
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'mcp-server.mjs')) && fs.existsSync(path.join(dir, 'advisor.mjs'))) {
      return dir;
    }
  }
  fail('找不到 demo-flow 内核（需要 mcp-server.mjs + advisor.mjs）。用 --flow=<目录> 指定实际位置。\n'
    + '  提示：内核在 private/ 隔离区，被 .gitignore 排除，clone 公开仓库后不会自带——需从原始交付目录取回。');
}

function renderSkill(flowDir) {
  if (!fs.existsSync(TEMPLATE)) fail(`模板缺失：${TEMPLATE}`);
  const tpl = fs.readFileSync(TEMPLATE, 'utf8');
  if (!tpl.includes('{{FLOW_DIR}}')) fail('模板里没有 {{FLOW_DIR}} 占位符，模板可能被改坏。');
  return tpl.split('{{FLOW_DIR}}').join(toPosix(flowDir));
}

function readMcp() {
  if (!fs.existsSync(MCP_JSON)) return { mcpServers: {} };
  try {
    const o = JSON.parse(fs.readFileSync(MCP_JSON, 'utf8'));
    if (!o.mcpServers || typeof o.mcpServers !== 'object') o.mcpServers = {};
    return o;
  } catch (e) {
    fail(`mcp.json 不是合法 JSON：${MCP_JSON}\n  ${e.message}`);
  }
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data, 'utf8');
  fs.renameSync(tmp, file);
}

function doUninstall() {
  if (fs.existsSync(SKILL_MD)) { fs.unlinkSync(SKILL_MD); console.log('✓ 移除 ' + SKILL_MD); }
  try { fs.rmdirSync(SKILL_DIR); } catch { /* 目录非空则保留 */ }
  if (!NO_MCP && fs.existsSync(MCP_JSON)) {
    const mcp = readMcp();
    if (mcp.mcpServers[SERVER_KEY]) {
      delete mcp.mcpServers[SERVER_KEY];
      writeAtomic(MCP_JSON, JSON.stringify(mcp, null, 2) + '\n');
      console.log('✓ 从 mcp.json 移除 ' + SERVER_KEY + '（其它 server 未动）');
    }
  }
  console.log('已卸载接线；private/ 内核与 out/ 产物未改动。');
  process.exit(0);
}

function main() {
  if (UNINSTALL) doUninstall();

  const flowDir = locateFlow();
  const mcpServer = path.join(flowDir, 'mcp-server.mjs');
  const skillMd = renderSkill(flowDir);
  const mcp = readMcp();
  mcp.mcpServers[SERVER_KEY] = {
    command: 'node',
    args: [toPosix(mcpServer)],
  };

  const curSkill = fs.existsSync(SKILL_MD) ? fs.readFileSync(SKILL_MD, 'utf8') : '';
  const curMcp = fs.existsSync(MCP_JSON) ? fs.readFileSync(MCP_JSON, 'utf8') : '';
  const nextMcp = JSON.stringify(mcp, null, 2) + '\n';
  const skillOk = curSkill === skillMd;
  const mcpOk = curMcp === nextMcp;

  console.log('智能家居顾问 · WorkBuddy 接线');
  console.log('  内核目录 : ' + toPosix(flowDir));
  console.log('  MCP 入口 : ' + toPosix(mcpServer));
  console.log('  Skill    : ' + toPosix(SKILL_MD));
  console.log('  状态     : Skill ' + (skillOk ? '✓ 已一致' : '✗ 需刷新')
    + ' | mcp.json ' + (mcpOk ? '✓ 已一致' : '✗ 需刷新'));

  if (CHECK) process.exit(skillOk && mcpOk ? 0 : 1);
  if (!skillOk) { writeAtomic(SKILL_MD, skillMd); console.log('✓ 已写入 Skill'); }
  if (!mcpOk && !NO_MCP) { writeAtomic(MCP_JSON, nextMcp); console.log('✓ 已写入 mcp.json（其它 server 保留）'); }
  if (skillOk && mcpOk) console.log('无需改动。');
  console.log('\n完成。验证：node scripts/link-workbuddy.mjs --check');
}

main();
