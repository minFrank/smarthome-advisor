#!/usr/bin/env node
/**
 * 公开区敏感词扫描 · 零依赖
 *
 *   node scripts/scan-secrets.mjs
 *
 * 范围：只扫产物与代码文件；跳过 .git / private / node_modules / 构建产物、
 *       说明文档（.md）与本脚本自身。
 * 退出码：0 = 零命中；1 = 有命中（CI 应视为失败）。
 *
 * 规则依据：docs/01-open-source-checklist.md
 * 「真实报价数据不进公开仓库」——P0 未关闭前，含真实型号、单价、
 * 成交金额或客户资料的产物禁止提交到 public 远端。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set([
  '.git', 'private', 'node_modules', 'dist', 'build', 'coverage', '.next', '.turbo'
]);
const SCAN_EXT = new Set([
  '.html', '.htm', '.json', '.ts', '.tsx', '.js', '.jsx',
  '.mjs', '.cjs', '.css', '.scss', '.svg', '.yml', '.yaml'
]);
const SELF = path.resolve(ROOT, 'scripts', 'scan-secrets.mjs');

// 关键词拼接构造：避免扫描器源码本身成为命中源
const PATTERNS = [
  ['曲', '美'],
  ['寒', '舍'],
  ['同', '曦'],
  ['261011', '-157'],
  ['10', ',', '119'],
  ['101', '19'],
  ['12', ',', '573'],
  ['125', '73'],
  ["src:'", '曲', '美', "'"]
].map(parts => parts.join(''));

const hits = [];
let scanned = 0;

function walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    if (!entry.isFile() || full === SELF) continue;
    if (!SCAN_EXT.has(path.extname(entry.name).toLowerCase())) continue;
    let text;
    try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
    scanned++;
    text.split(/\r?\n/).forEach((line, i) => {
      for (const word of PATTERNS) {
        if (line.includes(word)) {
          hits.push({
            file: path.relative(ROOT, full).split(path.sep).join('/'),
            line: i + 1,
            word,
            text: line.trim().slice(0, 160)
          });
          break;
        }
      }
    });
  }
}

walk(ROOT);

if (hits.length) {
  console.error(`敏感词扫描失败：${hits.length} 处命中（扫描 ${scanned} 个文件）`);
  for (const h of hits) {
    console.error(`  ${h.file}:${h.line}  [${h.word}]  ${h.text}`);
  }
  console.error('\n含真实数据的产物禁止进入公开远端，见 docs/01-open-source-checklist.md');
  process.exit(1);
}

console.log(`敏感词扫描通过：公开区产物与代码零命中（扫描 ${scanned} 个文件）`);
console.log('扫描范围：产物与代码；已跳过 .git / private / 说明文档 / 本脚本');
