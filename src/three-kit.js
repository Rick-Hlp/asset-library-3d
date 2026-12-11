// three.js side: reading model bytes through the folder handle, loading GLB / FBX / OBJ inside the
// sandbox (no network), quick GLB stats from the JSON chunk, full stats, thumbnails and the viewer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import DRACO_JS from './gen/draco.js';
import { extOf } from './rules.js';
import { L } from './i18n.js';

// Where model bytes come from: the page sets this to the local helper (src/bus.js).
// source.readAll(path, onProgress) -> ArrayBuffer; source.list(dir) -> { entries: [{ name, kind, size }] }
let source = null;
export function setSource(s) { source = s; }
export async function readAll(rel, onProgress) { return source.readAll(rel, onProgress); }

export function glbJsonStats(j) {
  const acc = j.accessors || [];
  const meshes = j.meshes || [];
  const nodes = j.nodes || [];
  const box = new THREE.Box3();
  let tris = 0, verts = 0, meshCount = 0;
  const local = (n) => {
    const m = new THREE.Matrix4();
    if (n.matrix) m.fromArray(n.matrix);
    else m.compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1])));
    return m;
  };
  const visit = (i, parent, depth) => {
    const n = nodes[i];
    if (!n || depth > 64) return;
    const world = parent.clone().multiply(local(n));
    if (n.mesh != null && meshes[n.mesh]) {
      const inst = n.extensions && n.extensions.EXT_mesh_gpu_instancing;
      const copies = inst && inst.attributes && acc[inst.attributes.TRANSLATION] ? acc[inst.attributes.TRANSLATION].count : 1;
      meshCount++;
      for (const p of meshes[n.mesh].primitives || []) {
        const pos = p.attributes && acc[p.attributes.POSITION];
        if (!pos) continue;
        const mode = p.mode == null ? 4 : p.mode;
        const count = p.indices != null && acc[p.indices] ? acc[p.indices].count : pos.count;
        if (mode === 4) tris += Math.floor(count / 3) * copies;
        else if (mode === 5 || mode === 6) tris += Math.max(0, count - 2) * copies;
        verts += pos.count * copies;
        if (pos.min && pos.max) {
          // KHR_mesh_quantization: normalized integer positions keep min/max in raw integer units.
          const k = pos.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[pos.componentType] || 1) : 1;
          const lo = pos.min.map((v) => (k > 1 && (pos.componentType === 5120 || pos.componentType === 5122) ? Math.max(v / k, -1) : v / k));
          const hi = pos.max.map((v) => (k > 1 && (pos.componentType === 5120 || pos.componentType === 5122) ? Math.max(v / k, -1) : v / k));
          const b = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi));
          box.union(b.applyMatrix4(world));
        }
      }
    }
    for (const c of n.children || []) visit(c, world, depth + 1);
  };
  const scene = (j.scenes || [])[j.scene || 0];
  const roots = scene ? scene.nodes || [] : nodes.map((_, i) => i);
  for (const r of roots) visit(r, new THREE.Matrix4(), 0);
  const size = box.isEmpty() ? null : box.getSize(new THREE.Vector3());
  return {
    tr: tris, ve: verts, me: meshCount, ma: (j.materials || []).length, tx: (j.images || []).length,
    an: (j.animations || []).length, sk: (j.skins || []).length,
    d: size ? [size.x, size.y, size.z].map((v) => +v.toFixed(4)) : null,
    y0: box.isEmpty() ? null : +box.min.y.toFixed(4),
    xt: j.extensionsUsed || [],
  };
}

// ---------- loading a model in the sandbox ----------

class InlineDracoLoader extends DRACOLoader {
  _loadLibrary() { return Promise.resolve(DRACO_JS); }
}

const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'tga', 'bmp', 'gif'];
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' };

function dirOf(rel) { const i = rel.lastIndexOf('/'); return i < 0 ? '' : rel.slice(0, i); }
function join(dir, name) { return dir ? dir + '/' + name : name; }
const baseName = (p) => p.replace(/\\/g, '/').split('/').pop().toLowerCase();

// Files beside a model that it may refer to: images in its folder and in texture-like subfolders.
async function siblingImages(rel, budget) {
  const dir = dirOf(rel);
  const found = new Map();
  const scan = async (d, depth) => {
    let res;
    try { res = await source.list(d); } catch (_) { return; }
    for (const e of res.entries || []) {
      if (e.kind === 'file' && IMG_EXT.includes(extOf(e.name)) && !found.has(e.name.toLowerCase())) found.set(e.name.toLowerCase(), { rel: join(d, e.name), size: e.size });
      else if (e.kind === 'dir' && depth < 1 && /^(tex|texture|textures|maps|images|材质|贴图)$/i.test(e.name)) await scan(join(d, e.name), depth + 1);
    }
  };
  await scan(dir, 0);
  const urls = new Map();
  let used = 0;
  for (const [name, f] of found) {
    if (used + f.size > budget) continue;
    try {
      const buf = await readAll(f.rel);
      used += f.size;
      urls.set(name, URL.createObjectURL(new Blob([buf], { type: MIME[extOf(name)] || 'application/octet-stream' })));
    } catch (_) { /* a texture that cannot be read is left out */ }
  }
  return urls;
}

function managerFor(urls) {
  const m = new THREE.LoadingManager();
  let pending = 0;
  let wake = null;
  m.itemStart = ((orig) => function (u) { pending++; return orig.call(this, u); })(m.itemStart);
  const done = function () { pending = Math.max(0, pending - 1); if (!pending && wake) { wake(); wake = null; } };
  m.itemEnd = ((orig) => function (u) { done(); return orig.call(this, u); })(m.itemEnd);
  m.itemError = ((orig) => function (u) { done(); return orig.call(this, u); })(m.itemError);
  // Resolves once every texture the loader asked for has arrived (or after ms).
  m.idle = (ms = 8000) => (pending ? Promise.race([new Promise((r) => { wake = r; }), new Promise((r) => setTimeout(r, ms))]) : Promise.resolve());
  m.setURLModifier((u) => {
    if (u.startsWith('blob:') || u.startsWith('data:')) return u;
    return urls.get(baseName(decodeURIComponent(u))) || 'data:,';
  });
  return m;
}

function imgTextures(parser) {
  // ImageBitmapLoader fetch()es blob: URLs, which connect-src 'none' blocks; <img> is allowed.
  parser.textureLoader = new THREE.TextureLoader(parser.options.manager);
  return { name: 'mira_img_textures' };
}

// Returns { object, animations, revoke() }.
// A .gltf with its .bin files beside it, packed into one GLB in memory (the sandbox cannot fetch
// the separate files the loader would ask for; images still come through the URL modifier).
async function gltfToGlb(buf, rel) {
  const j = JSON.parse(new TextDecoder().decode(buf));
  const dir = dirOf(rel);
  const parts = [];
  let total = 0;
  for (const b of j.buffers || []) {
    let bytes = new Uint8Array(0);
    if (b.uri && b.uri.startsWith('data:')) {
      const bin = atob(b.uri.slice(b.uri.indexOf(',') + 1));
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else if (b.uri) bytes = new Uint8Array(await readAll(join(dir, decodeURIComponent(b.uri).replace(/\\/g, '/'))));
    total += (4 - (total % 4)) % 4;
    parts.push({ off: total, bytes });
    total += bytes.length;
  }
  for (const v of j.bufferViews || []) { v.byteOffset = (v.byteOffset || 0) + (parts[v.buffer || 0] ? parts[v.buffer || 0].off : 0); v.buffer = 0; }
  j.buffers = total ? [{ byteLength: total }] : [];
  let json = new TextEncoder().encode(JSON.stringify(j));
  const jpad = (4 - (json.length % 4)) % 4;
  const bpad = (4 - (total % 4)) % 4;
  const len = 12 + 8 + json.length + jpad + (total ? 8 + total + bpad : 0);
  const out = new Uint8Array(len);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, len, true);
  dv.setUint32(12, json.length + jpad, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  out.fill(0x20, 20 + json.length, 20 + json.length + jpad);
  if (total) {
    const o = 20 + json.length + jpad;
    dv.setUint32(o, total + bpad, true); dv.setUint32(o + 4, 0x004e4942, true);
    for (const p of parts) out.set(p.bytes, o + 8 + p.off);
  }
  return out.buffer;
}

// Returns { object, animations, revoke() }.
export async function loadModel(rel, onProgress, { textures = true } = {}) {
  const ext = extOf(rel);
  let buf = await readAll(rel, onProgress);
  if (ext === 'glb' || ext === 'gltf') {
    if (ext === 'gltf') buf = await gltfToGlb(buf, rel);
    // Images a glTF keeps in files of their own come through the URL modifier like FBX/OBJ ones.
    const ext2 = ext === 'gltf' || /"uri"\s*:\s*"(?!data:)/.test(new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(buf.byteLength, 1 << 20))));
    const urls = textures && ext2 ? await siblingImages(rel, 64 * 1048576) : new Map();
    const draco = new InlineDracoLoader();
    draco.setDecoderPath('inline/');
    draco.setDecoderConfig({ type: 'js' });
    const loader = new GLTFLoader(managerFor(urls));
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.register(imgTextures);
    try {
      const g = await loader.parseAsync(buf, '');
      const extensions = (g.parser && g.parser.json && g.parser.json.extensionsUsed) || [];
      return { object: g.scene, animations: g.animations || [], extensions, revoke() { for (const u of urls.values()) URL.revokeObjectURL(u); } };
    } finally { draco.dispose(); }
  }
  const urls = textures ? await siblingImages(rel, 64 * 1048576) : new Map();
  const revoke = () => { for (const u of urls.values()) URL.revokeObjectURL(u); };
  const manager = managerFor(urls);
  if (ext === 'fbx') {
    const obj = new FBXLoader(manager).parse(buf, '');
    await manager.idle();
    return { object: obj, animations: obj.animations || [], revoke };
  }
  if (ext === 'obj') {
    const text = new TextDecoder().decode(buf);
    const loader = new OBJLoader(manager);
    const m = /^\s*mtllib\s+(.+?)\s*$/m.exec(text);
    if (m && textures) {
      try {
        const mtlRel = join(dirOf(rel), m[1].replace(/\\/g, '/'));
        const mtlText = new TextDecoder().decode(await readAll(mtlRel));
        const mats = new MTLLoader(manager).parse(mtlText, '');
        mats.preload();
        loader.setMaterials(mats);
      } catch (_) { /* no material file: plain grey */ }
    }
    const object = loader.parse(text);
    await manager.idle();
    return { object, animations: [], revoke };
  }
  throw new Error(L('不支持的格式 ', 'Unsupported format ') + ext);
}

// ---------- stats from a loaded object ----------

const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'specularMap', 'clearcoatNormalMap'];

export function objectStats(object, animations) {
  let tris = 0, verts = 0, meshes = 0;
  const mats = new Set();
  const imgs = new Map();
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    const inst = o.isInstancedMesh ? o.count : 1;
    const pos = g.attributes.position;
    if (pos) { verts += pos.count * inst; tris += Math.floor((g.index ? g.index.count : pos.count) / 3) * inst; }
    for (const m of [].concat(o.material || [])) {
      mats.add(m);
      for (const k of TEX_SLOTS) {
        const t = m[k];
        if (t && t.image && !imgs.has(t.image)) imgs.set(t.image, Math.max(t.image.width || t.image.naturalWidth || 0, t.image.height || t.image.naturalHeight || 0));
      }
    }
  });
  const box = new THREE.Box3().setFromObject(object);
  const size = box.isEmpty() ? null : box.getSize(new THREE.Vector3());
  return {
    tr: tris, ve: verts, me: meshes, ma: mats.size, tx: imgs.size,
    mt: imgs.size ? Math.max(...imgs.values()) : 0,
    an: (animations || []).length,
    d: size ? [size.x, size.y, size.z].map((v) => +v.toFixed(4)) : null,
    y0: box.isEmpty() ? null : +box.min.y.toFixed(4),
  };
}

export function disposeObject(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    for (const m of [].concat(c.material || [])) {
      for (const k of TEX_SLOTS) if (m[k]) m[k].dispose();
      m.dispose();
    }
  });
}

// Textures load asynchronously (img elements); wait until every image has decoded.
async function texturesReady(object, ms = 4000) {
  const pending = [];
  object.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material || [])) for (const k of TEX_SLOTS) {
      const img = m[k] && m[k].image;
      if (img && img.decode && !(img.complete && img.naturalWidth)) pending.push(img.decode().catch(() => {}));
    }
  });
  if (pending.length) await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, ms))]);
}

// ---------- staging: lights, environment, fitting the camera ----------

function makeStage(renderer) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = env;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x666666, 0.6);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  scene.add(hemi, sun, sun.target);
  return { scene, env, hemi, sun };
}

function fit(camera, object, dirVec = new THREE.Vector3(1, 0.7, 1)) {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 1e-3);
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.05;
  camera.near = Math.max(dist / 1000, 1e-4);
  camera.far = dist * 100;
  camera.position.copy(center).add(dirVec.clone().normalize().multiplyScalar(dist));
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  return { box, size, center, radius, dist };
}

function placeSun(sun, center, radius, azimuthDeg, elevDeg) {
  const az = THREE.MathUtils.degToRad(azimuthDeg), el = THREE.MathUtils.degToRad(elevDeg);
  sun.position.set(center.x + Math.cos(el) * Math.sin(az) * radius * 4, center.y + Math.sin(el) * radius * 4, center.z + Math.cos(el) * Math.cos(az) * radius * 4);
  sun.target.position.copy(center);
}

// ---------- thumbnails ----------

let thumbKit = null;
export async function renderThumb(object, px = 128) {
  if (!thumbKit) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(px * 2, px * 2, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const stage = makeStage(renderer);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    const out = document.createElement('canvas');
    out.width = out.height = px;
    thumbKit = { renderer, stage, camera, out };
  }
  const { renderer, stage, camera, out } = thumbKit;
  await texturesReady(object);
  stage.scene.add(object);
  const f = fit(camera, object);
  placeSun(stage.sun, f.center, f.radius, 35, 50);
  renderer.render(stage.scene, camera);
  stage.scene.remove(object);
  const ctx = out.getContext('2d');
  ctx.clearRect(0, 0, px, px);
  ctx.drawImage(renderer.domElement, 0, 0, px, px);
  let url = out.toDataURL('image/webp', 0.72);
  if (!url.startsWith('data:image/webp')) url = out.toDataURL('image/jpeg', 0.75);
  return url;
}

// ---------- the interactive viewer ----------

export const MODES = [
  { id: 'tex', get label() { return L('带贴图', 'Textured'); } },
  { id: 'clay', get label() { return L('白模', 'Clay'); } },
  { id: 'wire', get label() { return L('线框', 'Wireframe'); } },
  { id: 'normal', get label() { return L('法线', 'Normals'); } },
];

export const BACKGROUNDS = [
  { id: 'none', get label() { return L('透明', 'Clear'); }, color: null },
  { id: 'dark', get label() { return L('深灰', 'Dark'); }, color: 0x2b2d31 },
  { id: 'mid', get label() { return L('中灰', 'Grey'); }, color: 0x7a7d82 },
  { id: 'light', get label() { return L('浅灰', 'Light'); }, color: 0xe4e5e7 },
  { id: 'white', get label() { return L('白', 'White'); }, color: 0xffffff },
  { id: 'black', get label() { return L('黑', 'Black'); }, color: 0x000000 },
];

export const VIEWS = [
  { id: 'iso', get label() { return L('斜 45°', '45°'); }, dir: [1, 0.7, 1] },
  { id: 'front', get label() { return L('正面', 'Front'); }, dir: [0, 0, 1] },
  { id: 'back', get label() { return L('背面', 'Back'); }, dir: [0, 0, -1] },
  { id: 'left', get label() { return L('左侧', 'Left'); }, dir: [-1, 0, 0] },
  { id: 'right', get label() { return L('右侧', 'Right'); }, dir: [1, 0, 0] },
  { id: 'top', get label() { return L('顶视', 'Top'); }, dir: [0, 1, 0.0001] },
];

export const DEFAULT_LOOK = { intensity: 1.6, azimuth: 35, elevation: 50, env: 1, exposure: 1, mode: 'tex', bg: 'none', shadow: true, grid: true, fov: 45, wireOver: false, bbox: false };

// opts.preserve: keep the drawing buffer (screenshots of the view).
export function createViewer(container, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const stage = makeStage(renderer);
  stage.sun.castShadow = true;
  stage.sun.shadow.mapSize.set(2048, 2048);
  stage.sun.shadow.bias = -0.0004;
  stage.sun.shadow.normalBias = 0.02;
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.screenSpacePanning = true;
  const clay = new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.75, metalness: 0 });
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, wireframe: true });
  const normalMat = new THREE.MeshNormalMaterial();
  const overMat = new THREE.MeshBasicMaterial({ color: 0x111111, wireframe: true, transparent: true, opacity: 0.25, depthTest: true });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.28 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  stage.scene.add(ground);
  // The lamp drawn in the scene while its direction is changed: a small sun and its ray to the model.
  const lamp = new THREE.Group();
  const lampBall = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd34d }));
  const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const ray = new THREE.Line(rayGeo, new THREE.LineDashedMaterial({ color: 0xffb020, dashSize: 0.05, gapSize: 0.04 }));
  lamp.add(lampBall, ray);
  lamp.visible = false;
  stage.scene.add(lamp);
  let grid = null, object = null, mixer = null, home = null, fitInfo = null, raf = 0, alive = true, box = null, over = [];
  const originals = new Map();
  const look = { ...DEFAULT_LOOK };
  const clock = new THREE.Clock();
  let speed = 1;

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  function frame() {
    if (!alive) return;
    if (mixer) mixer.update(clock.getDelta() * speed); else clock.getDelta();
    controls.update();
    renderer.render(stage.scene, camera);
    raf = requestAnimationFrame(frame);
  }
  frame();

  function applyLook() {
    stage.sun.intensity = look.intensity;
    stage.hemi.intensity = look.intensity * 0.35;
    stage.scene.environmentIntensity = look.env;
    renderer.toneMappingExposure = look.exposure;
    const bg = BACKGROUNDS.find((b) => b.id === look.bg) || BACKGROUNDS[0];
    stage.scene.background = bg.color == null ? null : new THREE.Color(bg.color);
    stage.sun.castShadow = !!look.shadow;
    ground.visible = !!look.shadow && !!fitInfo;
    if (grid) grid.visible = !!look.grid;
    if (box) box.visible = !!look.bbox;
    for (const o of over) o.visible = !!look.wireOver;
    if (camera.fov !== look.fov) { camera.fov = look.fov; camera.updateProjectionMatrix(); }
    if (fitInfo) {
      placeSun(stage.sun, fitInfo.center, fitInfo.radius, look.azimuth, look.elevation);
      const r = fitInfo.radius;
      const cam = stage.sun.shadow.camera;
      cam.left = cam.bottom = -r * 1.6; cam.right = cam.top = r * 1.6;
      cam.near = r * 0.5; cam.far = r * 8;
      cam.updateProjectionMatrix();
      lamp.position.copy(stage.sun.position).sub(fitInfo.center).multiplyScalar(0.45).add(fitInfo.center);
      lampBall.scale.setScalar(r * 0.06);
      rayGeo.setFromPoints([new THREE.Vector3(), fitInfo.center.clone().sub(lamp.position)]);
      ray.computeLineDistances();
      ray.material.dashSize = r * 0.06; ray.material.gapSize = r * 0.04;
    }
  }

  function setMode(mode) {
    look.mode = mode;
    if (!object) return;
    object.traverse((o) => {
      if (!o.isMesh || o.userData.overlay) return;
      if (!originals.has(o)) originals.set(o, o.material);
      o.material = mode === 'tex' ? originals.get(o) : mode === 'clay' ? clay : mode === 'wire' ? wireMat : normalMat;
    });
  }

  function niceStep(x) { const p = Math.pow(10, Math.floor(Math.log10(x))); const m = x / p; return (m < 2 ? 1 : m < 5 ? 2 : 5) * p; }

  function clearObject() {
    if (object) { stage.scene.remove(object); disposeObject(object); object = null; originals.clear(); }
    if (box) { stage.scene.remove(box); box.geometry.dispose(); box = null; }
    over = [];
    mixer = null;
  }

  return {
    camera, controls, look, renderer,
    show(obj, animations) {
      clearObject();
      object = obj;
      obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      // Wireframe overlay: a copy of each mesh drawn as lines over the textured one.
      const meshes = [];
      obj.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) meshes.push(o); });
      for (const m of meshes) {
        const w = new THREE.Mesh(m.geometry, overMat);
        w.userData.overlay = true;
        w.visible = false;
        w.raycast = () => {};
        m.add(w);
        over.push(w);
      }
      stage.scene.add(obj);
      if (animations && animations.length) { mixer = new THREE.AnimationMixer(obj); mixer.clipAction(animations[0]).play(); }
      fitInfo = fit(camera, obj);
      controls.target.copy(fitInfo.center);
      controls.update();
      home = { pos: camera.position.clone(), target: fitInfo.center.clone() };
      if (grid) { stage.scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
      const extent = Math.max(fitInfo.size.x, fitInfo.size.z, fitInfo.size.y * 0.5, 1e-3) * 2;
      const cell = niceStep(extent / 20);
      const div = Math.max(2, Math.ceil(extent / cell));
      const fg = new THREE.Color(getComputedStyle(document.body).color);
      grid = new THREE.GridHelper(div * cell, div, fg, fg);
      grid.material.transparent = true;
      grid.material.opacity = 0.16;
      grid.position.set(fitInfo.center.x, fitInfo.box.min.y, fitInfo.center.z);
      stage.scene.add(grid);
      ground.scale.setScalar(extent * 3);
      ground.position.set(fitInfo.center.x, fitInfo.box.min.y + extent * 1e-4, fitInfo.center.z);
      box = new THREE.Box3Helper(fitInfo.box, 0xff8a00);
      stage.scene.add(box);
      setMode(look.mode);
      applyLook();
      return cell;
    },
    size() { return fitInfo ? fitInfo.size.clone() : null; },
    animations(animations, index) {
      if (!object || !animations || !animations.length) return;
      mixer = new THREE.AnimationMixer(object);
      if (index >= 0) mixer.clipAction(animations[index]).play();
    },
    setSpeed(v) { speed = v; },
    setMode,
    // patch: any keys of DEFAULT_LOOK
    set(patch) {
      Object.assign(look, patch);
      if ('mode' in patch) setMode(look.mode);
      applyLook();
    },
    setLight(patch) { this.set(patch); },
    showLamp(on) { lamp.visible = !!on && !!fitInfo; },
    setGrid(on) { this.set({ grid: on }); },
    setAutoRotate(on) { controls.autoRotate = on; },
    view(id) {
      const v = VIEWS.find((x) => x.id === id);
      if (!v || !object) return;
      const f = fit(camera, object, new THREE.Vector3(...v.dir));
      controls.target.copy(f.center);
      controls.update();
    },
    // The camera as numbers (saved with a look) and back.
    cameraState() { return { pos: camera.position.toArray().map((v) => +v.toFixed(4)), target: controls.target.toArray().map((v) => +v.toFixed(4)), fov: camera.fov }; },
    setCamera(c) {
      if (!c || !c.pos || !c.target) return;
      camera.position.fromArray(c.pos);
      controls.target.fromArray(c.target);
      if (c.fov) { look.fov = c.fov; camera.fov = c.fov; camera.updateProjectionMatrix(); }
      controls.update();
    },
    cameraAzimuth() {
      const d = camera.position.clone().sub(controls.target);
      return THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z));
    },
    shot(type = 'image/png') { renderer.render(stage.scene, camera); return renderer.domElement.toDataURL(type, 0.9); },
    reset() { if (home) { camera.position.copy(home.pos); controls.target.copy(home.target); controls.update(); } },
    clear: clearObject,
    dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); clearObject(); renderer.dispose(); renderer.domElement.remove(); },
  };
}
