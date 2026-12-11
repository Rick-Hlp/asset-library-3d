import assert from 'node:assert/strict';
import { classify, versionKey, fullPath, makeFilter, isModel, variantKey } from '../src/rules.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('model extensions', () => {
  assert.ok(isModel('a.GLB') && isModel('b.fbx') && isModel('c.obj'));
  assert.ok(isModel('a.gltf') && !isModel('a.blend') && !isModel('glb'));
});

t('numbered assets are not versions', () => {
  assert.notEqual(versionKey('town/TOWN-35.glb').key, versionKey('town/TOWN-21.glb').key);
});

t('version folders fold together', () => {
  assert.equal(versionKey('b/v24/cobbles.glb').key, versionKey('b/v26/cobbles.glb').key);
  assert.equal(versionKey('b/v26/cobbles.glb').version, 26);
});

t('version and final suffixes', () => {
  assert.equal(versionKey('p/lamp_v3.fbx').key, versionKey('p/lamp_final.fbx').key);
  assert.equal(versionKey('p/lamp (1).glb').key, versionKey('p/lamp.glb').key);
});

t('with name rules: classify keeps final / highest version and the shortest duplicate', () => {
  const a = classify([
    { r: 'b/v24/cobbles.glb', h: '1' },
    { r: 'b/v26/cobbles.glb', h: '2' },
    { r: 'b/v25/cobbles.glb', h: '3' },
    { r: 'p/lamp_v2.glb', h: '4' },
    { r: 'p/lamp_final.glb', h: '5' },
    { r: 'dist/assets/x/TOWN-35.glb', h: '6' },
    { r: 'assets/TOWN-35.glb', h: '6' },
    { r: 'assets/TOWN-21.glb', h: '7' },
    { r: 'w/ship_wip.glb', h: '8', x: '中间文件' },
  ], { nameRules: true });
  const st = Object.fromEntries(a.map((x) => [x.r, x.st]));
  assert.equal(st['b/v26/cobbles.glb'], 'ok');
  assert.equal(st['b/v24/cobbles.glb'], 'old');
  assert.equal(st['b/v25/cobbles.glb'], 'old');
  assert.equal(st['p/lamp_final.glb'], 'ok');
  assert.equal(st['p/lamp_v2.glb'], 'old');
  assert.equal(st['assets/TOWN-35.glb'], 'ok');
  assert.equal(st['dist/assets/x/TOWN-35.glb'], 'dup');
  assert.equal(st['assets/TOWN-21.glb'], 'ok');
  assert.equal(st['w/ship_wip.glb'], 'excl');
});

t('full paths keep the root system separator', () => {
  assert.equal(fullPath('E:\\工作归档\\素材\\', 'a/b/TanTou_A.glb'), 'E:\\工作归档\\素材\\a\\b\\TanTou_A.glb');
  assert.equal(fullPath('/Users/rick/气垫船mir', 'assets/TOWN-35.glb'), '/Users/rick/气垫船mir/assets/TOWN-35.glb');
  assert.equal(fullPath('\\\\nas\\share', 'x.obj'), '\\\\nas\\share\\x.obj');
  assert.equal(fullPath('', 'x.obj'), 'x.obj');
});

t('filters skip hidden, backup and listed folders and intermediate files', () => {
  const f = makeFilter({ exclude: ['给Rick的待办/30-烘焙验证'], skipWords: ['_proxy'], nameRules: true });
  assert.equal(f.dir('.git', '.git'), false);
  assert.equal(f.dir('node_modules', 'web/node_modules'), false);
  assert.equal(f.dir('备份', 'a/备份'), false);
  assert.equal(f.dir('assets', 'assets'), true);
  assert.equal(f.dir('blender', '给Rick的待办/30-烘焙验证/blender'), false);
  assert.equal(f.file('ship_WIP.glb', 'ship_WIP.glb'), '中间文件（名字规则）');
  assert.equal(f.file('ship_proxy.glb', 'ship_proxy.glb'), '设置里排除的文件名');
  assert.equal(f.file('ship.glb', 'ship.glb'), null);
});

t('generator runs keep only the most finished stage', () => {
  const a = classify([
    { r: 'runs/h35-boat-01/packed/raw_clean.packed.glb', h: 'a' },
    { r: 'runs/h35-boat-01/packed/blender_decimate_12000.packed.glb', h: 'b' },
    { r: 'runs/h35-boat-01/clean/raw_clean.glb', h: 'c' },
    { r: 'runs/h35-boat-01/raw/raw.glb', h: 'd' },
    { r: 'runs/h35-boat-02/raw/raw.glb', h: 'e' },
  ], { nameRules: true });
  const st = Object.fromEntries(a.map((x) => [x.r, x.st]));
  assert.equal(st['runs/h35-boat-01/packed/raw_clean.packed.glb'], 'ok');
  assert.equal(st['runs/h35-boat-01/packed/blender_decimate_12000.packed.glb'], 'ok');
  assert.equal(st['runs/h35-boat-01/clean/raw_clean.glb'], 'excl');
  assert.equal(st['runs/h35-boat-01/raw/raw.glb'], 'excl');
  assert.equal(st['runs/h35-boat-02/raw/raw.glb'], 'ok');
});

t('decoded copies and build folders are intermediates', () => {
  const f = makeFilter({ nameRules: true });
  assert.equal(f.file('CHAR-01-底模.decoded-55ffb3126f09.glb', 'x/CHAR-01-底模.decoded-55ffb3126f09.glb'), '中间件（解码副本，名字规则）');
  assert.equal(f.dir('dist', 'web/dist'), false);
  assert.equal(f.dir('model-cache', 'data/model-cache'), false);
});

t('stage words in Tripo file names keep the compressed pack', () => {
  const a = classify([
    { r: 'fish/ANIMAL-harbor-fish-压缩.glb', h: '1' },
    { r: 'fish/ANIMAL-harbor-fish-绑定.glb', h: '2' },
    { r: 'fish/ANIMAL-harbor-fish-底模.glb', h: '3' },
    { r: 'fish/ANIMAL-harbor-fish-动作轨.glb', h: '4' },
    { r: 'fish/ANIMAL-harbor-fish-绑定动作合包.glb', h: '5' },
    { r: 'crab/ANIMAL-beach-crab-底模.glb', h: '6' },
  ], { nameRules: true });
  const st = Object.fromEntries(a.map((x) => [x.r.split('/').pop(), x.st]));
  assert.equal(st['ANIMAL-harbor-fish-压缩.glb'], 'ok');
  for (const k of ['绑定', '底模', '动作轨', '绑定动作合包']) assert.equal(st['ANIMAL-harbor-fish-' + k + '.glb'], 'excl', k);
  assert.equal(st['ANIMAL-beach-crab-底模.glb'], 'ok');
});

t('by default only byte-identical copies are hidden; high and low poly stay, grouped', () => {
  const a = classify([
    { r: 'SHOP-07/SHOP-07-v1.glb', h: '1' }, { r: 'SHOP-07/SHOP-07-v4.glb', h: '2' },
    { r: 'a/boat_high.glb', h: '3' }, { r: 'a/boat_low.glb', h: '4' }, { r: 'b/boat_low.glb', h: '4' },
    { r: 'p/plant-baked.glb', h: '5' }, { r: 'f/fish-底模.glb', h: '6' }, { r: 'f/fish-压缩.glb', h: '7' },
    { r: 'runs/r1/raw/raw.glb', h: '8' }, { r: 'runs/r1/packed/raw_clean.packed.glb', h: '9' },
  ]);
  const st = Object.fromEntries(a.map((x) => [x.r, x.st]));
  assert.equal(a.filter((x) => x.st !== 'ok').length, 1);
  assert.equal(st['b/boat_low.glb'], 'dup');
  const g = Object.fromEntries(a.map((x) => [x.r, x.g]));
  assert.equal(g['SHOP-07/SHOP-07-v1.glb'], g['SHOP-07/SHOP-07-v4.glb']);
  assert.equal(g['a/boat_high.glb'], g['a/boat_low.glb']);
  assert.equal(g['f/fish-底模.glb'], g['f/fish-压缩.glb']);
  assert.equal(g['runs/r1/raw/raw.glb'], g['runs/r1/packed/raw_clean.packed.glb']);
  assert.notEqual(g['a/boat_high.glb'], g['p/plant-baked.glb']);
});

t('numbered assets are not merged into one variant group', () => {
  for (const [x, y] of [['b/TOWN-35.glb', 'b/TOWN-21.glb'], ['BEACH-104.glb', 'BEACH-105.glb'], ['SHOP-120.glb', 'SHOP-121.glb']]) assert.notEqual(variantKey(x), variantKey(y));
  assert.equal(variantKey('a/boat_lp_5000.glb'), variantKey('a/boat_hp.glb'));
  assert.equal(variantKey('c/high/chair.glb'), variantKey('c/low/chair.glb'));
  assert.equal(variantKey('t/tree_12k.glb'), variantKey('t/tree_LOD2.glb'));
});

t('without name rules only system folders and the person own exclusions are skipped', () => {
  const f = makeFilter({});
  assert.equal(f.dir('dist', 'web/dist'), true);
  assert.equal(f.dir('node_modules', 'web/node_modules'), false);
  assert.equal(f.file('ship_wip.glb', 'ship_wip.glb'), null);
  assert.equal(f.file('x.decoded-55ffb3126f09.glb', 'x.decoded-55ffb3126f09.glb'), null);
  assert.equal(makeFilter({ skipWords: ['_proxy'] }).file('a_proxy.glb', 'a_proxy.glb'), '设置里排除的文件名');
});

console.log(n + ' tests passed');
