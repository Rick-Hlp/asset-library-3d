---
name: 3d-asset-library
description: Add a folder to the 3D Asset Library plugin (or change what it skips) by writing its "*.assetlib.json" entry file. Use when someone asks to add a folder of 3D models (GLB, FBX, OBJ) to the 3D asset library / 3D 素材库, or to exclude folders or files from it.
---

# 3D Asset Library: adding a folder

The plugin indexes a folder when someone opens an entry file named `<anything>.assetlib.json` that sits in
that folder. It scans the folder and all its subfolders. Write the entry file; never change any model.

1. Pick the folder the person named. Resolve it to an absolute path on this computer.
2. Create `<folder>/<name>.assetlib.json` (do not overwrite one that already exists — edit it instead):

```json
{
  "name": "Short name shown in the library",
  "root": "<the folder's absolute path, exactly as this computer writes it, e.g. /Users/me/models or E:\\models>",
  "exclude": ["relative/sub/folder/to/skip"],
  "skipDirs": ["extra folder names to skip anywhere"],
  "skipWords": ["_proxy"],
  "thumbMaxMB": 40
}
```

Only `name` and `root` are needed. `root` must be the real absolute path: the library's 去沟通 button
copies `root` + the model's relative path. Skipped by default: hidden folders, `node_modules`, `tmp`,
`temp`, `cache`, `backup(s)`, `bak`, `autosave`, `备份`, `临时`, `废弃`, and files whose names contain
`_wip`, `_tmp`, `_draft`, `_bak`, `autosave`, `草稿`. Duplicate copies (same bytes) and older versions
(`v12/`, `_v3`, `_final`, `(1)`, `- 副本`) are hidden, not deleted.

3. Tell the person to open the entry file in Mira once (that runs the first scan). After that, the
library appears in the right rail under 应用 › 插件页面 › 3D 素材库, and opening the entry file again
rescans only what changed.
