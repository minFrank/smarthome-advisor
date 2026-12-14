/**
 * DWG → ASCII DXF 转换（内置 cadkit-wasm，MIT OR Apache-2.0）
 *
 * 为什么需要：DWG 是二进制，纯 TS 轻量链路读不了，用 WASM 在机内转换。
 * 隐私红线：转换全程在本机内存 / 临时文件内完成，不联网、不上传任何图纸内容，
 *          临时 DXF 由调用方用完即删。转换库随内核分发，零 npm 依赖、零自动安装。
 *
 * 许可证：cadkit-wasm 为 MIT OR Apache-2.0 双许可，与本项目 Apache-2.0 兼容，
 *         故可随包分发；NOTICE 见 lib/vendor/cadkit/NOTICE。
 *         不再依赖 GPL-3.0 的 libredwg，接收方无需自行安装或评估合规。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 模块自身定位：node glue 以 __dirname/../web/ 找 wasm，因此 node/ 与 web/ 必须保持兄弟目录。
const CADKIT_ENTRY = path.join(HERE, 'vendor', 'cadkit', 'node', 'cadkit_wasm.mjs');
const CADKIT_WASM = path.join(HERE, 'vendor', 'cadkit', 'web', 'cadkit_wasm_bg.wasm');

export function dwgAvailable() {
  return fs.existsSync(CADKIT_ENTRY) && fs.existsSync(CADKIT_WASM);
}

export function dwgVersion(buf) {
  const code = buf.slice(0, 6).toString('latin1');
  const map = { AC1012: 'R13', AC1014: 'R14', AC1015: 'R2000', AC1018: 'R2004', AC1021: 'R2007', AC1024: 'R2010', AC1027: 'R2013', AC1032: 'R2018' };
  return { code, name: map[code] || '未知版本' };
}

/**
 * @param {string} dwgPath 输入 DWG
 * @param {string} outPath 输出 DXF（建议写隔离区 / 临时目录）
 * @returns {Promise<{ok:boolean, bytes?:number, readError?:number, warningCount?:number, version?:object, note?:string}>}
 */
export async function dwgToDxf(dwgPath, outPath) {
  if (!dwgAvailable()) {
    return { ok: false, note: '内置 DWG 转换库缺失：请确认内核 lib/vendor/cadkit/ 完整（node/ 与 web/ 两个目录）' };
  }
  const buf = fs.readFileSync(dwgPath);
  const version = dwgVersion(buf);
  let doc;
  try {
    const { read } = await import(pathToFileURL(CADKIT_ENTRY).href);
    doc = read(new Uint8Array(buf));
    const info = doc.info();
    const warningCount = Number(info?.warningCount ?? 0);
    const dxf = doc.toDxf();
    const out = typeof dxf === 'string' ? Buffer.from(dxf, 'utf8') : Buffer.from(dxf);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, out);
    return {
      ok: true,
      bytes: out.length,
      readError: 0, // 兼容旧字段：cadkit 不报 libredwg 的解码告警码
      warningCount,
      version,
      note: warningCount ? `cadkit 解析告警 ${warningCount} 项，产物需校验` : '解码无告警'
    };
  } catch (e) {
    return { ok: false, version, note: 'DWG 转换失败：' + (e?.message || String(e)) };
  } finally {
    try { doc?.free?.(); } catch { /* 释放失败不影响已落盘产物 */ }
  }
}
