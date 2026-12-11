---
name: 3d-asset-library
description: Use when the person asks about the 3D 素材库 (3D asset library) plugin on Mira's right rail — installing its local helper (「帮我装素材库助手」), adding or removing asset folders, why a model is hidden, the helper not running, or where its thumbnails and index live.
---

# 3D 素材库 (asset-library-3d)

A Mira plugin page on the right rail plus a small local helper that reads the disk for it.

- **Folders**: set in the page's 「设置」 drawer or Settings › Plugins › 3D 素材库. Saved in the plugin's
  storage as `cfg` (`folders: [{path, name, on}]`, `exclude`, `skipWords`, `thumbMaxMB`). Windows and
  macOS absolute paths both work. Before anything is saved, the helper's `config.json` defaults apply.
- **What is hidden** (button 「已隐藏」 shows them, each card says why): same bytes as another file
  (earlier folder in the list wins, then the shortest path), older versions (`v24/` vs `v26/`,
  `_v2` vs `_final`), generator stages (`raw/` `clean/` `remesh/` beside `packed/`; `-底模` `-绑定`
  `-动作轨` `-绑定动作合包` beside `-压缩`), `.decoded-<hash>` copies, `_wip/_tmp/_bak` names, and
  folders such as `node_modules`, `dist`, `build`, `model-cache`, backups. Rules: `src/rules.js`.
## Installing the local helper (when the person asks, e.g. 「帮我装 3D 素材库的本机助手」)

Why it exists: Mira plugins run in a sandbox and the models sit on the local disk, so the plugin can
neither read local files nor put tags into the composer. The helper is a small service on this
computer that does both; it listens on 127.0.0.1 only and reads only the folders set in the plugin.

1. Tell the person in one line what it does (above) and that it starts at login; go on unless they object.
2. Find the installed plugin copy (newest version), then run its installer with Mira's runtime:
   - macOS:
     `ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$(ls -td ~/.mirasim/plugins/cache/*/asset-library-3d/*/ | head -1)helper/install.mjs"`
   - Windows (PowerShell):
     `$p=(Get-ChildItem "$env:USERPROFILE\.mirasim\plugins\cache\*\asset-library-3d\*" -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; $env:ELECTRON_RUN_AS_NODE=1; & "$env:LOCALAPPDATA\Programs\Mira\Mira.exe" "$p\helper\install.mjs"`
   - If Mira lives elsewhere, any Node 22+ works: `node <plugin copy>/helper/install.mjs`.
3. Check it runs: the last lines of `helper.log` in the data folder say 「已连上 Mira」 and 「服务的插件：asset-library-3d@…」
   (macOS also `launchctl list | grep asset-library`). Then tell the person to click 「装好了，再试一次」 in the library.
4. To remove it: the same command with `--uninstall` after `install.mjs`.

- **Local helper**: `helper/asset-helper.mjs`, started at login by `node helper/install.mjs`
  (macOS LaunchAgent `pro.asset-library-3d.helper`, Windows Startup script). It only reads model and
  texture files inside the listed folders. Data folder: macOS `~/Library/Application Support/asset-library-3d`,
  Windows `%APPDATA%\asset-library-3d` (index cache, thumbnails by content hash, `helper.log`).
- **去沟通** writes the model's full path into the composer of the conversation open in the Mira
  window, without sending. When the person is already typing there it leaves the text alone and
  copies the path to the clipboard instead.
- Never move, rename or delete the person's model files on behalf of this plugin.
