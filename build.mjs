// Bundles the two pages into classic scripts under pro.mira/ui (the plugin sandbox loads no CDN
// and no ES module imports). The Draco decoder is inlined so compressed GLBs decode offline.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('src/gen', { recursive: true });
const draco = readFileSync('node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.js', 'utf8');
writeFileSync('src/gen/draco.js', 'export default ' + JSON.stringify(draco) + ';\n');
const common = {
  bundle: true, format: 'iife', minify: true, target: 'es2020', legalComments: 'none',
  // DRACOLoader builds default decoder URLs from import.meta.url at load time; any base works (never fetched).
  define: { 'import.meta.url': '"https://plugin.invalid/three/examples/jsm/loaders/DRACOLoader.js"' },
};
await build({ ...common, entryPoints: ['src/rail-entry.js'], outfile: 'pro.mira/ui/rail.js' });
await build({ ...common, entryPoints: ['src/settings.js'], outfile: 'pro.mira/ui/settings.js' });
await build({ ...common, entryPoints: ['src/viewer-entry.js'], outfile: 'helper/web/viewer.js' });
await build({ ...common, entryPoints: ['src/library-web.js'], outfile: 'helper/web/library.js' });
console.log('built pro.mira/ui/rail.js, pro.mira/ui/settings.js, helper/web/viewer.js');
