#!/usr/bin/env node
// Sets the 3D 素材库 local helper to start at login, with Mira's own runtime (no separate Node needed).
//   macOS:   a LaunchAgent  ~/Library/LaunchAgents/pro.asset-library-3d.helper.plist
//   Windows: a startup script in the Startup folder (shell:startup)
// Options:
//   --folder <path> [--name <label>]   default folders shown before the person changes the settings (repeatable)
//   --seed-meta <thumbs_meta.json> --seed-thumbs <dir>   reuse thumbnails rendered earlier ({id:{ok,file}} + <id>.jpg)
//   --uninstall                         remove the login item (leaves the data folder)
// The helper's files are copied into its data folder, so the plugin folder can move or be updated.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataDir } from './asset-helper.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const DATA = dataDir();
const LABEL = 'pro.asset-library-3d.helper';
const args = process.argv.slice(2);
const has = (k) => args.includes(k);
const take = (k) => { const out = []; args.forEach((a, i) => { if (a === k && args[i + 1]) out.push(args[i + 1]); }); return out; };

function miraRuntime() {
  if (process.platform === 'darwin') {
    for (const p of ['/Applications/Mira.app/Contents/MacOS/Mira', path.join(os.homedir(), 'Applications/Mira.app/Contents/MacOS/Mira')]) if (fs.existsSync(p)) return p;
  }
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    for (const p of [path.join(base, 'Programs', 'Mira', 'Mira.exe'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Mira', 'Mira.exe')]) if (fs.existsSync(p)) return p;
  }
  return process.execPath; // the Node running this script
}

const plistPath = path.join(os.homedir(), 'Library', 'LaunchAgents', LABEL + '.plist');
const startupDir = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
const winScript = path.join(startupDir, 'asset-library-3d-helper.vbs');

if (has('--uninstall')) {
  if (process.platform === 'darwin') {
    try { execFileSync('launchctl', ['bootout', 'gui/' + process.getuid() + '/' + LABEL], { stdio: 'ignore' }); } catch (_) { /* not loaded */ }
    fs.rmSync(plistPath, { force: true });
  } else if (process.platform === 'win32') fs.rmSync(winScript, { force: true });
  console.log('已移除开机自启（数据目录保留在 ' + DATA + '）');
  process.exit(0);
}

// 1. copy the helper (and the shared rules it imports) into the data folder
const app = path.join(DATA, 'app');
fs.mkdirSync(path.join(app, 'helper'), { recursive: true });
fs.mkdirSync(path.join(app, 'src'), { recursive: true });
for (const f of ['asset-helper.mjs', 'host.mjs', 'scan.mjs', 'talk.mjs', 'web.mjs', 'sweep.mjs']) fs.copyFileSync(path.join(HERE, f), path.join(app, 'helper', f));
fs.mkdirSync(path.join(app, 'helper', 'web'), { recursive: true });
for (const f of ['viewer.html', 'viewer.js', 'library.html', 'library.js']) fs.copyFileSync(path.join(HERE, 'web', f), path.join(app, 'helper', 'web', f));
fs.copyFileSync(path.join(ROOT, 'src', 'rules.js'), path.join(app, 'src', 'rules.js'));
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ type: 'module', private: true }) + '\n');

// 2. config: default folders and thumbnail seeds (kept when not given again)
const cfgFile = path.join(DATA, 'config.json');
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch (_) { /* first install */ }
const folders = take('--folder');
const names = take('--name');
if (folders.length) cfg.defaults = { ...(cfg.defaults || {}), folders: folders.map((p, i) => ({ path: path.resolve(p), name: names[i] || path.basename(p) })) };
const metas = take('--seed-meta'), dirs = take('--seed-thumbs');
if (metas.length) cfg.seeds = metas.map((m, i) => ({ meta: path.resolve(m), thumbs: path.resolve(dirs[i] || path.join(path.dirname(m), 'thumbs')) }));
fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));

// 3. the login item
const runtime = miraRuntime();
const script = path.join(app, 'helper', 'asset-helper.mjs');
const electron = /Mira(\.exe)?$/i.test(runtime);
if (process.platform === 'darwin') {
  const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  fs.mkdirSync(path.dirname(plistPath), { recursive: true });
  fs.writeFileSync(plistPath, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${xml(runtime)}</string><string>${xml(script)}</string></array>
  <key>EnvironmentVariables</key><dict>${electron ? '<key>ELECTRON_RUN_AS_NODE</key><string>1</string>' : ''}<key>ASSET_HELPER_DATA</key><string>${xml(DATA)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${xml(path.join(DATA, 'launchd.log'))}</string>
  <key>StandardErrorPath</key><string>${xml(path.join(DATA, 'launchd.log'))}</string>
</dict></plist>
`);
  const dom = 'gui/' + process.getuid();
  try { execFileSync('launchctl', ['bootout', dom + '/' + LABEL], { stdio: 'ignore' }); } catch (_) { /* not loaded yet */ }
  // bootout finishes asynchronously; bootstrap right after it can fail with an I/O error, so retry.
  for (let k = 0; ; k++) {
    try { execFileSync('launchctl', ['bootstrap', dom, plistPath], { stdio: 'pipe' }); break; } catch (e) {
      if (k >= 10) throw e;
      execFileSync('sleep', ['0.5']);
    }
  }
  console.log('已装好开机自启：' + plistPath);
} else if (process.platform === 'win32') {
  fs.mkdirSync(startupDir, { recursive: true });
  const q = (s) => s.replace(/"/g, '""');
  // Windows Script Host reads a script as the ANSI code page unless it is UTF-16 with a BOM: a path
  // with Chinese letters would break, so write UTF-16LE with its BOM.
  const vbs = `Set sh = CreateObject("WScript.Shell")
Set env = sh.Environment("PROCESS")
${electron ? 'env("ELECTRON_RUN_AS_NODE") = "1"\n' : ''}env("ASSET_HELPER_DATA") = "${q(DATA)}"
sh.Run """${q(runtime)}"" ""${q(script)}""", 0, False
`;
  fs.writeFileSync(winScript, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(vbs, 'utf16le')]));
  execFileSync('wscript.exe', [winScript]);
  console.log('已装好开机自启：' + winScript);
} else {
  console.log('这台系统没有自动开机自启，请自己运行：' + (electron ? 'ELECTRON_RUN_AS_NODE=1 ' : '') + runtime + ' ' + script);
}
console.log('数据目录：' + DATA + '（索引缓存、缩略图、日志 helper.log）');
