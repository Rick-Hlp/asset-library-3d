# 3D 素材库 · 3D Asset Library

![3D 素材库 / 3D Asset Library](pro.mira/brand/amber-cover.jpg)

[中文](#中文) · [English](#english)

---

## 中文

Mira 右栏上的 3D 素材库。把你电脑上几个文件夹里的模型汇总到一个面板里：看缩略图、搜索、3D 预览、调灯光，再一键把模型作为标签放进左边正在聊的会话里，补几句话自己发。

### 能做什么

- **多文件夹汇总**：在设置里填多个文件夹的完整路径（Windows 如 `E:\素材\模型`，macOS 如 `/Users/你/素材`），子文件夹一起收录。支持 GLB（含 Draco、meshopt 压缩）、glTF、FBX、OBJ。
- **每次打开增量扫描**：只重新核对新增或改动的文件，几百个模型第二次打开约 0.1 秒。
- **不丢文件的去重**：默认只隐藏**内容逐字节完全相同**的副本。名字相近的几份（高面和减面、LOD、v1/v2、生成管线各阶段）合成一张卡片，标「N 个版本」，在卡片和预览里切换查看，一个都不藏。
- **可选的按名字隐藏**：设置里的「按文件名隐藏」默认关闭；打开后再按常见命名藏一层（版本号只留最新、`_wip` / `_tmp`、`raw` 旁有 `packed`、`dist` / 备份文件夹等）。
- **卡片信息**：缩略图、面数、尺寸、文件大小、格式，可按名称、面数、大小、修改时间排序，按格式和文件夹筛选。
- **3D 预览**（在 Mira 内置浏览器标签里，直接读盘，7.5 MB 的模型约 0.03 秒读完）：
  - 旋转、缩放、平移；正面 / 背面 / 左 / 右 / 顶 / 斜 45° 一键视角，可调视野；
  - 显示模式：带贴图 / 白模 / 线框 / 法线，可叠加线框、显示包围盒；
  - 灯光：在俯视圆盘上拖动小太阳改方向和高度，场景里同步显示灯位；亮度、环境光、曝光、地面投影；
  - 背景（透明 / 灰 / 白 / 黑）、截图存 PNG；动画可按段挑着播，可调速度；
  - 有颜色贴图、法线贴图会自动用上，信息栏写明用了几处；
  - 信息栏列出三角面、顶点、网格 / 材质、贴图数量和最大尺寸、动画数和蒙皮网格、实际尺寸、底部高度、用到的 glTF 扩展；
  - **质检提示**（照游戏资产的常见要求）：面数超过 15 万、贴图超过 2048px、网格超过 100 个、尺寸过大或过小（单位可能错了）、底部没落在地面、缺法线或 UV，会标红。
- **去沟通**：把模型作为文件标签放进左边当前打开的会话或频道输入框，插在光标处，不覆盖已写的字，不自动发送。模型会登记进资料库的「3D 素材库」分组（只登记，不复制、不移动文件）。
- **质检去沟通**：在信息栏的质检提示旁边。和「去沟通」一样把模型标签放进输入框，后面多带一段只读质检的要求，附上预览页的统计和提示，不自动发送，你看一眼再发。
- **保存灯光并去沟通**：保存当前灯光、视角和显示设置，下次打开同一模型（及其同组版本）自动恢复；同时在资料库「3D 素材库/灯光方案」里新建一页（模型、数值表、当前画面截图、原始数值），输入框里只放这一页的标签，名字如「A3D-04f.glb · 灯光 #2」。
- **全程只读**：从不修改、移动或删除你的模型文件。

### 组成

| 部分 | 作用 |
|---|---|
| 插件（`pro.mira/`） | 右栏页面和设置页，跑在 Mira 的插件沙箱里 |
| 本机助手（`helper/`） | 在你电脑上常驻的一个小服务。插件沙箱读不到本机文件、也碰不到输入框，这些都由它来做：按设置扫描文件夹（只读）、给预览页供模型数据、把标签放进输入框 |

> **为什么要本机助手**：Mira 插件运行在沙盒里，而素材在你电脑的磁盘上。插件既读不到本机文件，也不能往输入框里放标签，所以只能通过这样一个本机小服务来处理。Mira 官方开放对应接口后会去掉它。
>
> **源码公开**：本插件以 MIT 许可证开源，助手的全部代码就在 `helper/` 目录（装好后也在插件的安装目录里），可以自己查看它做了什么。

本机助手只监听 `127.0.0.1`，地址里带一串随机密钥，校验请求来源，只读取设置里列出的文件夹中的模型和贴图文件。它用 Mira 自带的运行环境，不需要另装 Node。

### 安装

1. **装插件**：Mira 里打开「设置 › 插件 › Mira 插件 › 添加自己的」，选「从本地文件夹添加」（选本仓库打包后的 `dist-plugin`）或「从 Git 添加」（填仓库地址）。
2. **装本机助手**（只需一次，之后开机自启）。在 Mira 里装插件不会自动运行本机程序，这一步要你点头。三种方式任选：
   - **让智能体代装**：对 Mira 里的智能体说「帮我装 3D 素材库的本机助手」，插件附带的技能会教它怎么装。
   - **照面板提示装**：没装助手时，素材库面板会显示一行安装命令和「复制命令」按钮，粘到终端（Windows 用 PowerShell）回车。
   - **手动**：macOS 终端：
     ```sh
     ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$(ls -td ~/.mirasim/plugins/cache/*/asset-library-3d/*/ | head -1)helper/install.mjs"
     ```
     Windows PowerShell：
     ```powershell
     $p=(Get-ChildItem "$env:USERPROFILE\.mirasim\plugins\cache\*\asset-library-3d\*" -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; $env:ELECTRON_RUN_AS_NODE=1; & "$env:LOCALAPPDATA\Programs\Mira\Mira.exe" "$p\helper\install.mjs"
     ```
     从源码仓库装的话，在仓库目录里运行 `node helper/install.mjs`（Node 22 及以上）即可。

   可选参数：`--folder <路径> --name <显示名>`（可重复，作为没改设置前的默认文件夹），`--uninstall`（移除开机自启，保留数据）。
   macOS 装成 LaunchAgent（`pro.asset-library-3d.helper`），Windows 放进「启动」文件夹。
3. **钉到右栏**：右栏「更多（…）」里找到「3D 素材库」，点旁边的图钉。
4. **设置文件夹**：点开素材库右上角「设置」，添加文件夹，保存后自动扫描。

数据目录（索引缓存、缩略图、保存的灯光、日志 `helper.log`）：macOS `~/Library/Application Support/asset-library-3d`，Windows `%APPDATA%\asset-library-3d`。

### 使用

- 右栏点「3D 素材库」，在当前页右侧拉出面板。
- 搜索框支持多个词（空格分开），匹配文件名、路径和文件夹名。
- 卡片上的下拉框切换同一素材的不同版本；点缩略图或「预览」在旁边打开 3D 预览。
- 「已隐藏 N」显示被藏起来的副本，每张卡片写明为什么被藏、保留的是哪一份。

### 已知限制

- **手机端没有入口**：Mira 目前不给插件页面提供手机入口，本机助手也只在电脑上。保存的灯光方案页在资料库里，手机上能看。
- **右栏图标**：钉在右栏的是 Mira 统一的插件图标，插件换不了；本插件自己的图标只用在插件列表和市场里。
- **去沟通靠窗口驱动**：Mira 还没有给插件开放「插入引用」接口，本机助手是模拟粘贴进输入框的。Mira 改版后这一步可能失效，失效时会退回为复制路径并提示你粘贴。
- **消息页的打开位置**：在「会话」页打开过一次后，Mira 会把右栏插件按钮固定开在后台的会话页里。本机助手检测到后会关掉那个看不见的标签，改在当前页旁边打开全速版素材库；这会有不到 1 秒的延迟。
- **版本分组是按名字猜的**：偶尔会把两个不相干的文件放进同一张卡片，但只是归在一起，两个都看得到，不会藏掉。不同文件夹里的同名文件不合并。
- **Windows**：路径和安装脚本已按 Windows 写好，但目前只在 macOS 上实际测试过。
- **缩略图**：超过设置里大小上限（默认 10 MB）的模型不自动生成缩略图，打开预览不受限制；缺的缩略图在预览页开着时于后台补渲。

### 开发

```sh
npm install
npm run build          # 打包页面脚本到 pro.mira/ui 和 helper/web
npm test               # 收录与去重规则测试
~/.mirasim/bin/mirasim-publish plugin check .
```

许可证：MIT

---

## English

A 3D asset library on Mira's right bar. It gathers the models from several folders on your computer into one panel: thumbnails, search, 3D preview with adjustable lighting, and a single click that puts a model into the conversation you have open as a tag, for you to add a few words and send yourself.

### Features

- **Several folders, one library**: list folders by full path in the settings (Windows like `E:\Assets\Models`, macOS like `/Users/you/Assets`); subfolders are included. GLB (including Draco and meshopt compression), glTF, FBX and OBJ.
- **Incremental scan on every open**: only new or changed files are checked again; a library of a few hundred models reopens in about 0.1 s.
- **De-duplication that loses nothing**: by default only **byte-identical** copies are hidden. Files with related names (high and low poly, LODs, v1/v2, generator stages) become one card marked "N versions"; switch between them on the card and in the preview, every one stays visible.
- **Optional name rules**: "Hide by file name" in the settings is off by default; turned on, it also hides by common naming habits (keep only the newest version, `_wip` / `_tmp`, `raw` next to `packed`, `dist` / backup folders and so on).
- **Card details**: thumbnail, triangle count, dimensions, file size and format; sort by name, triangles, size or modification time; filter by format and folder.
- **3D preview** (in Mira's built-in browser tab, read straight from disk; a 7.5 MB model loads in about 0.03 s):
  - orbit, zoom and pan; front / back / left / right / top / 45° views; adjustable field of view;
  - textured / clay / wireframe / normals, wireframe overlay, bounding box;
  - lighting: drag a small sun on a top-down dial to set direction and height, with the lamp shown in the scene while you drag; intensity, ambient light, exposure, ground shadow;
  - backgrounds (transparent / grey / white / black), PNG screenshot; pick an animation clip to play, adjustable speed;
  - colour and normal maps are used automatically, and the info panel says how many;
  - the info panel lists triangles, vertices, meshes / materials, texture count and largest size, animations and skinned meshes, real-world size, bottom height and the glTF extensions used;
  - **QA hints** for game assets: over 150k triangles, textures over 2048px, more than 100 meshes, too large or too small (wrong units?), bottom not on the ground, missing normals or UVs.
- **Talk (去沟通)**: puts the model as a file tag into the composer of the conversation or channel open on the left, at the caret, without replacing what you typed and without sending. The model is registered in the Library group 「3D 素材库」 (registered only, never copied or moved).
- **QA & talk**: next to the QA hints. Like Talk, it puts the model tag into the composer, followed by a read-only QA request with the preview's stats and hints, unsent, so you can check it before sending.
- **Save lighting and talk**: saves the current lighting, camera and display settings, restored the next time the model (or another version in its group) opens. It also creates a page in the Library group 「3D 素材库/灯光方案」 with the model, a table of the values, a screenshot of the view and the raw values, and puts one tag for that page into the composer, named like "A3D-04f.glb · 灯光 #2".
- **Read-only**: never modifies, moves or deletes your model files.

### How it is built

| Part | What it does |
|---|---|
| Plugin (`pro.mira/`) | The right-bar page and the settings page, running in Mira's plugin sandbox |
| Local helper (`helper/`) | A small service that runs on your computer. The plugin sandbox cannot read local files or reach the composer, so the helper does: it scans the folders from the settings (read-only), serves model data to the preview, and puts tags into the composer |

> **Why a local helper**: Mira plugins run in a sandbox while your assets sit on your computer's disk. The plugin can neither read local files nor put tags into the composer, so a small local service is the only way to do it. It will be dropped once Mira opens matching interfaces to plugins.
>
> **Open source**: this plugin is MIT-licensed; all of the helper's code is in `helper/` (also inside the plugin's installed folder), so you can read exactly what it does.

The helper listens on `127.0.0.1` only, behind a random token in its address, checks where each request comes from, and reads only model and texture files inside the folders you listed. It runs on Mira's own runtime; no separate Node install is needed.

### Install

1. **Install the plugin**: in Mira open Settings › Plugins › Mira plugins › Add your own, then "Add from local folder" (this repository's packed `dist-plugin`) or "Add from Git" (the repository address).
2. **Install the local helper** (once; it then starts at login). Installing a plugin in Mira never starts a program on your computer by itself, so this step is yours to approve. Any of:
   - **Ask an agent**: tell an agent in Mira 「帮我装 3D 素材库的本机助手」 ("install the 3D asset library helper"); the skill that ships with the plugin tells it how.
   - **From the panel**: while the helper is missing, the library panel shows the one-line command with a 「复制命令」 (Copy) button; paste it into Terminal (PowerShell on Windows) and press Enter.
   - **By hand**: macOS Terminal:
     ```sh
     ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$(ls -td ~/.mirasim/plugins/cache/*/asset-library-3d/*/ | head -1)helper/install.mjs"
     ```
     Windows PowerShell:
     ```powershell
     $p=(Get-ChildItem "$env:USERPROFILE\.mirasim\plugins\cache\*\asset-library-3d\*" -Directory | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; $env:ELECTRON_RUN_AS_NODE=1; & "$env:LOCALAPPDATA\Programs\Mira\Mira.exe" "$p\helper\install.mjs"
     ```
     From a source checkout, `node helper/install.mjs` (Node 22+) in the repository folder works too.

   Options: `--folder <path> --name <label>` (repeatable; default folders until the settings are changed), `--uninstall` (removes the login item, keeps the data).
   On macOS it installs a LaunchAgent (`pro.asset-library-3d.helper`); on Windows a script in the Startup folder.
3. **Pin it to the right bar**: open More (…) on the right bar, find 「3D 素材库」 and click its pin.
4. **Choose folders**: open the library, click 「设置」 (Settings) at the top right, add folders and save; it scans right away.

Data folder (index cache, thumbnails, saved lighting, log `helper.log`): macOS `~/Library/Application Support/asset-library-3d`, Windows `%APPDATA%\asset-library-3d`.

### Use

- Click 「3D 素材库」 on the right bar; the panel opens beside the current page.
- Search takes several words (separated by spaces) and matches file names, paths and folder names.
- The drop-down on a card switches between the versions of one asset; click the thumbnail or 「预览」 (Preview) to open the 3D preview beside you.
- 「已隐藏 N」 (Hidden N) shows the hidden copies; each card says why it is hidden and which file was kept.

### Known limits

- **No phone entry**: Mira does not offer plugin pages on the phone yet, and the helper runs on the computer only. Saved lighting pages live in the Library and can be read on the phone.
- **Right-bar icon**: a pinned plugin page shows Mira's generic plugin icon; plugins cannot change it. This plugin's own icon appears in the plugin list and the market.
- **Talk relies on driving the window**: Mira has no "insert a reference" call for plugins yet, so the helper pastes into the composer the way a person would. A Mira update may break this; it then falls back to copying the path and asking you to paste.
- **Where the page opens from the Messages view**: once the Sessions view has been shown, Mira keeps opening the pinned plugin page inside that hidden view. The helper notices, closes that invisible tab and opens the full-speed library beside the current page instead, with a delay of under a second.
- **Version groups are guessed from names**: now and then two unrelated files may share a card; both stay visible, nothing is hidden. Files with the same name in different folders are never merged.
- **Windows**: paths and the installer are written for Windows, but so far it has been tested on macOS only.
- **Thumbnails**: models above the size limit in the settings (10 MB by default) get no automatic thumbnail (the preview still opens them); missing thumbnails are rendered in the background while a preview tab is open.

### Development

```sh
npm install
npm run build          # bundles the page scripts into pro.mira/ui and helper/web
npm test               # rules for collecting and de-duplicating
~/.mirasim/bin/mirasim-publish plugin check .
```

License: MIT
