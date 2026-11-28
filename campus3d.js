/* Campus 3D: real-time three.js campus driven by live agent status.
   Models: Kenney CC0 packs (see assets3d/CREDITS.md). Loaded lazily by app.js only for the Campus 3D theme on desktop. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkel } from 'three/addons/utils/SkeletonUtils.js';

const A = 'assets3d/';
const P = 5, RW = 1.2;                         // cell pitch, road width
const BSCALE = 2.6, CSCALE = 1.15, LSCALE = 2.6, TSCALE = 2.4;
const COL = { working: new THREE.Color(0x35ff7a), idle: new THREE.Color(0xff3b3b), needs: new THREE.Color(0xffb020) };
const BLD = ['city/building-a', 'suburb/building-type-a', 'city/building-skyscraper-a', 'suburb/building-type-c', 'city/building-c', 'city/building-e', 'suburb/building-type-e', 'city/building-skyscraper-b',
  'city/building-g', 'suburb/building-type-g', 'city/building-i', 'city/building-k', 'suburb/building-type-i', 'city/building-skyscraper-c', 'city/building-b', 'suburb/building-type-k',
  'city/building-d', 'city/building-f', 'suburb/building-type-m', 'city/building-h', 'city/building-j', 'suburb/building-type-o', 'city/building-l', 'city/building-m', 'city/building-n'];
const CHARS = ['character-worker', 'character-female-a', 'character-male-c', 'character-robot', 'character-female-c', 'character-male-e', 'character-female-e', 'character-male-a'];
const CAP = 2, DAY = 864e5;

/* ---------- lot order: inner ring, then growth rings (fixed, clockwise from the NW corner) ---------- */
function ringCells(r) {
  const c = [];
  for (let i = -r; i <= r; i++) c.push([i, -r]);
  for (let j = -r + 1; j <= r; j++) c.push([r, j]);
  for (let i = r - 1; i >= -r; i--) c.push([i, r]);
  for (let j = r - 1; j > -r; j--) c.push([-r, j]);
  return c;
}
// Lot order = prominence: inner ring first, and inside a ring the lots facing the opening camera (+x,+z) come first,
// so rank 1 (most recent) takes the front-and-center lot and the oldest chat lands at the back or the outer ring.
const LOTS = [1, 2, 3].flatMap(r => ringCells(r).map((c, k) => ({ c, k })).sort((a, z) => ((z.c[0] + z.c[1]) - (a.c[0] + a.c[1])) || (a.k - z.k)).map(o => o.c));
function lotFront(c) { const [i, j] = c; return Math.abs(i) >= Math.abs(j) ? [-Math.sign(i), 0] : [0, -Math.sign(j)]; }

/* ---------- small helpers ---------- */
let _seed = 0x2f6b1d;   // seeded PRNG so a recorded run replays identically
const rand = () => { _seed |= 0; _seed = _seed + 0x6D2B79F5 | 0; let t = Math.imul(_seed ^ _seed >>> 15, 1 | _seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rnd = (a, b) => a + rand() * (b - a);
const pick = a => a[Math.floor(rand() * a.length)];
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

let G = null;            // loaded assets (cached across mounts)
let S = null;            // live instance
const loader = new GLTFLoader();
const load = u => new Promise((res, rej) => loader.load(A + u + '.glb', res, undefined, rej));

async function loadAssets() {
  if (G) return G;
  const texL = new THREE.TextureLoader();
  const wm = {}; for (const d of ['city', 'suburb']) { const t = await texL.loadAsync(A + d + '/Textures/windowmask.png'); t.flipY = false; t.colorSpace = THREE.NoColorSpace; wm[d] = t; }
  const bnames = BLD;
  const [blds, chars, roads, props] = await Promise.all([
    Promise.all(bnames.map(load)),
    Promise.all(CHARS.map(n => load('chars/' + n))),
    Promise.all(['road-straight', 'road-crossroad', 'road-intersection', 'road-bend', 'light-curved'].map(n => load('roads/' + n))),
    Promise.all(['tree-large', 'tree-small', 'planter'].map(n => load('suburb/' + n)))
  ]);
  G = { wm, blds: blds.map((g, i) => ({ g, pack: bnames[i].split('/')[0] })), chars, roads, props, glow: glowTex() };
  return G;
}
// merge a glTF scene into one geometry (+ material list) for instancing
function merged(gltf) {
  const geos = [], mats = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.isMesh) { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); geos.push(g); mats.push(o.material); } });
  return { geo: mergeGeometries(geos, true), mats };
}

/* ---------- layout ---------- */
function extentFor(n) { return n <= 8 ? 1 : n <= 24 ? 2 : 3; }
function overviewDist(R) { return 18 + R * 12; }          // R=1 → 30, R=2 → 42, R=3 → 54
function applyOverviewCam(S, instant) {
  const d = overviewDist(S.R);
  S.controls.maxDistance = d + 12;
  S.camera.far = Math.max(200, d * 5); S.camera.updateProjectionMatrix();
  if (S.scene.fog) S.scene.fog.density = .016 - (S.R - 1) * .004;
  if (instant) {
    const phi = .9, th = Math.PI / 4;
    S.controls.target.set(0, 0, 0);
    S.camera.position.set(d * Math.sin(phi) * Math.sin(th), d * Math.cos(phi), d * Math.sin(phi) * Math.cos(th));
    S.controls.update();
  }
}
function charCount(R) { return Math.min(CHARS.length * 2, CHARS.length + Math.max(0, R - 1) * 4); }
function ensureChars(S) {
  const n = charCount(S.R);
  while (S.chars.length < n) S.chars.push(mkChar(S, S.chars.length));
  while (S.chars.length > n) {
    const c = S.chars.pop();
    if (c && c.holder && c.holder.parent) c.holder.parent.remove(c.holder);
  }
}
function buildLayout(S, list) {
  if (S.layout) { S.scene.remove(S.layout); S.layout.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }
  for (const b of S.bs) { if (b.label) b.label.element.remove(); if (b.bang) b.bang.element.remove(); }
  const L = new THREE.Group(); S.layout = L; S.scene.add(L); S.bs = []; S.byId = {};
  const R = extentFor(list.length); S.R = R; const half = (R + .5) * P;
  // ground: lawn + plaza
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 + 160, half * 2 + 160), new THREE.MeshStandardMaterial({ color: 0x2f5a35, roughness: 1 }));
  lawn.rotation.x = -Math.PI / 2; lawn.receiveShadow = true; L.add(lawn);
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(P - RW, P - RW), new THREE.MeshStandardMaterial({ color: 0x6d6a66, roughness: .9 }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = .012; plaza.receiveShadow = true; L.add(plaza);
  addFountain(S, L);
  // roads: grid lines at (k+.5)P, k = -R-1..R; tiles instanced per type
  const lines = []; for (let k = -R - 1; k <= R; k++) lines.push((k + .5) * P);
  const inside = v => v >= lines[0] - 1e-6 && v <= lines[lines.length - 1] + 1e-6;
  const T = { straight: [], cross: [], tee: [], bend: [] };
  const ROT = S.roadRot;
  for (const x of lines) for (const z of lines) {
    const n = inside(z - P), s = inside(z + P), w = inside(x - P), e = inside(x + P);
    const deg = n + s + w + e;
    const m = new THREE.Matrix4();
    if (deg === 4) T.cross.push(m.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion(), new THREE.Vector3(RW, 1, RW)));
    else if (deg === 3) { const miss = !n ? 'n' : !s ? 's' : !w ? 'w' : 'e'; T.tee.push(m.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ROT.tee[miss]), new THREE.Vector3(RW, 1, RW))); }
    else { const k = (s ? 's' : 'n') + (e ? 'e' : 'w'); T.bend.push(m.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ROT.bend[k]), new THREE.Vector3(RW, 1, RW))); }
    // segments east and south of this intersection
    const segN = 3, len = (P - RW) / segN;
    if (e) for (let t = 0; t < segN; t++) T.straight.push(new THREE.Matrix4().compose(new THREE.Vector3(x + RW / 2 + len * (t + .5), 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ROT.straightEW), new THREE.Vector3(ROT.straightEW ? RW : len, 1, ROT.straightEW ? len : RW)));
    if (s) for (let t = 0; t < segN; t++) T.straight.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z + RW / 2 + len * (t + .5)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ROT.straightNS), new THREE.Vector3(ROT.straightNS ? len : RW, 1, ROT.straightNS ? RW : len)));
  }
  const tile = { straight: 0, cross: 1, tee: 2, bend: 3 };
  for (const k of Object.keys(T)) if (T[k].length) inst(L, S.mg.roads[tile[k]], T[k], false, true, .002);
  // lamps at every intersection (offset to a corner) + light pools; a few real point lights near the plaza
  const lampM = [], pools = [];
  for (const x of lines) for (const z of lines) {
    const p = new THREE.Vector3(x + RW * .62, 0, z + RW * .62);
    lampM.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-(x), -(z)) + Math.PI), new THREE.Vector3(LSCALE, LSCALE, LSCALE)));
    pools.push(p);
  }
  inst(L, S.mg.lamp, lampM, true, false);
  const bulbMat = new THREE.SpriteMaterial({ map: G.glow, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const poolMat = new THREE.MeshBasicMaterial({ map: G.glow, color: 0xffb870, transparent: true, opacity: .2, depthWrite: false, blending: THREE.AdditiveBlending });
  const poolGeo = new THREE.PlaneGeometry(3.4, 3.4); poolGeo.rotateX(-Math.PI / 2);
  S.bulbs = [];
  pools.forEach((p, i) => {
    const s = new THREE.Sprite(bulbMat.clone()); s.position.set(p.x, 1.62, p.z).add(new THREE.Vector3(-Math.sign(p.x || 1) * .35, 0, -Math.sign(p.z || 1) * .35).multiplyScalar(0)); s.scale.set(.9, .9, .9); L.add(s); S.bulbs.push({ s, ph: rnd(0, 6), sp: rnd(.6, 1.6) });
    const q = new THREE.Mesh(poolGeo, poolMat); q.position.set(p.x, .03, p.z); L.add(q);
  });
  const near = pools.slice().sort((a, b) => a.lengthSq() - b.lengthSq()).slice(0, 6);
  near.forEach(p => { const l = new THREE.PointLight(0xffc27a, 6, 9, 1.6); l.position.set(p.x, 1.7, p.z); L.add(l); });
  // trees on lot corners (deterministic)
  const treeM = [[], []];
  for (const c of ringCells(1).concat(R >= 2 ? ringCells(2) : [], R >= 3 ? ringCells(3) : [])) {
    const cx = c[0] * P, cz = c[1] * P, f = lotFront(c);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], k) => {
      if ((a === f[0] && f[0]) || (b === f[1] && f[1])) return;      // keep the front (door side) clear
      treeM[(k + c[0] + c[1] + 8) % 2].push(new THREE.Matrix4().compose(new THREE.Vector3(cx + a * 1.45, 0, cz + b * 1.45), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (k * 1.7 + c[0]) % 6.28), new THREE.Vector3(TSCALE, TSCALE * (1 + ((k + c[1]) % 3) * .12), TSCALE)));
    });
  }
  treeM.forEach((m, i) => m.length && inst(L, S.mg.props[i], m, true, true));
  // buildings
  list.forEach((p, i) => addBuilding(S, L, p, i));
  // road graph: intersections + one door node per lot (on the road in front of the lot)
  const nodes = {}, adj = {};
  const key = (x, z) => x.toFixed(2) + ',' + z.toFixed(2);
  const add = (k, v) => { if (!nodes[k]) { nodes[k] = v; adj[k] = []; } };
  const link = (a, b) => { const d = nodes[a].distanceTo(nodes[b]); adj[a].push([b, d]); adj[b].push([a, d]); };
  for (const x of lines) for (const z of lines) add(key(x, z), new THREE.Vector3(x, 0, z));
  const segs = [];
  for (const x of lines) for (const z of lines) { if (inside(x + P)) segs.push([key(x, z), key(x + P, z)]); if (inside(z + P)) segs.push([key(x, z), key(x, z + P)]); }
  for (const b of S.bs) {
    const r = b.road, k = 'door:' + b.id; add(k, r.clone());
    const sg = segs.findIndex(([a, c]) => { const A = nodes[a], C = nodes[c]; return Math.abs(A.distanceTo(r) + r.distanceTo(C) - A.distanceTo(C)) < 1e-3; });
    if (sg >= 0) { const [a, c] = segs[sg]; segs.splice(sg, 1, [a, k], [k, c]); }
  }
  segs.forEach(([a, b]) => link(a, b));
  S.graph = { nodes, adj, keys: Object.keys(nodes).filter(k => k.indexOf('door:') < 0) };
  // shadow camera covers the campus
  const sc = S.sun.shadow.camera; sc.left = sc.bottom = -half - 9; sc.right = sc.top = half + 9; sc.far = 120; sc.updateProjectionMatrix();
  applyOverviewCam(S, false); S.needShadow = 2;
}
function inst(parent, mg, mats, cast, recv, y) {
  const m = new THREE.InstancedMesh(mg.geo, mg.mats.length > 1 ? mg.mats : mg.mats[0], mats.length);
  mats.forEach((x, i) => { if (y) x.elements[13] += y; m.setMatrixAt(i, x); });
  m.castShadow = !!cast; m.receiveShadow = !!recv; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); parent.add(m); return m;
}
function addFountain(S, L) {
  const stone = new THREE.MeshStandardMaterial({ color: 0x8d8a85, roughness: .8 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, .32, 40), stone); rim.position.y = .16; rim.castShadow = rim.receiveShadow = true; L.add(rim);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, .05, 40), new THREE.MeshStandardMaterial({ color: 0x1d6fb8, emissive: 0x0b3d77, emissiveIntensity: .9, roughness: .15, metalness: .2 }));
  water.position.y = .3; L.add(water); S.water = water;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(.14, .22, 1.1, 16), stone); col.position.y = .75; col.castShadow = true; L.add(col);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.5, .2, .18, 24), stone); bowl.position.y = 1.28; bowl.castShadow = true; L.add(bowl);
  // spray particles
  const N = 160, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = rand();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pm = new THREE.PointsMaterial({ color: 0x9fd8ff, size: .07, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, pm); L.add(pts); S.spray = { g, pos, seed, N };
  const fl = new THREE.PointLight(0x4aa8ff, 5, 6, 1.5); fl.position.set(0, .9, 0); L.add(fl);
}
function windowMat(src, pack) {
  const m = src.clone();
  m.emissiveMap = G.wm[pack]; m.emissive = new THREE.Color(0, 0, 0); m.emissiveIntensity = 2.2;
  const u = { uLevel: { value: -1 } };
  m.onBeforeCompile = sh => {
    sh.uniforms.uLevel = u.uLevel;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWy;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWy = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWy;\nuniform float uLevel;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= step(vWy, uLevel);');
  };
  m.customProgramCacheKey = () => 'win';
  m.userData.u = u; return m;
}
function addBuilding(S, L, p, i) {
  const lot = LOTS[i], f = lotFront(lot), cx = lot[0] * P, cz = lot[1] * P;
  const src = G.blds[(p.bi != null ? p.bi : i) % G.blds.length], root = src.g.scene.clone(true);
  const mats = [];
  root.traverse(o => { if (o.isMesh) { o.material = windowMat(o.material, src.pack); mats.push(o.material); o.castShadow = o.receiveShadow = true; } });
  const grp = new THREE.Group(); const sq = new THREE.Group(); sq.add(root); grp.add(sq);
  root.scale.setScalar(BSCALE);
  const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
  const fit = Math.min(1, 3.3 / Math.max(size.x, size.z)); root.scale.multiplyScalar(fit); size.multiplyScalar(fit);
  grp.position.set(cx, 0, cz); grp.rotation.y = Math.atan2(f[0], f[1]);
  L.add(grp);
  const depth = size.z / 2, H = size.y;
  const door = new THREE.Vector3(cx + f[0] * (depth + .05), 0, cz + f[1] * (depth + .05));
  const road = new THREE.Vector3(cx + f[0] * (P / 2), 0, cz + f[1] * (P / 2));
  // walkway from road to door
  const wl = road.distanceTo(door); const walk = new THREE.Mesh(new THREE.PlaneGeometry(.7, wl), new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: .95 }));
  walk.rotation.x = -Math.PI / 2; walk.rotation.z = -Math.atan2(f[0], f[1]); walk.position.copy(road).add(door).multiplyScalar(.5); walk.position.y = .015; walk.receiveShadow = true; L.add(walk);
  // beacon + ground ring + labels
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.glow, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  beacon.position.set(cx, H + .35, cz); beacon.scale.setScalar(1.3); L.add(beacon);
  const core = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); core.position.set(cx, H + .3, cz); L.add(core);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.9, 1.15, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(cx, .05, cz); L.add(ring);
  const el = document.createElement('button'); el.className = 'c3-lbl'; el.dataset.open = p.id;
  const lab = new CSS2DObject(el); lab.position.set(cx, H + 1.0, cz); L.add(lab);
  const bel = document.createElement('div'); bel.className = 'c3-bang'; bel.textContent = '!'; const bang = new CSS2DObject(bel); bang.position.set(cx, H + 1.9, cz); L.add(bang);
  const b = { id: p.id, i, grp, sq, mats, H, base: 0, door, road, f: new THREE.Vector3(f[0], 0, f[1]), beacon, core, ring, label: lab, bang, st: null, level: 0, levelT: 0, pulse: 0, bounce: 0, occ: 0, inc: 0, dark: false, center: new THREE.Vector3(cx, H * .5, cz) };
  S.bs.push(b); S.byId[p.id] = b;
  setStatus(b, p, true);
}
function labelHTML(p) {
  return '<i class="c3-lead" aria-hidden="true"></i><span class="c3-pill"><img class="badge" src="assets/badge_' + p.platform + '.png" alt=""><b></b><i class="bdot s-' + p.status + '"></i><span class="cnt"' + (p.open ? '' : ' hidden') + '>' + (p.open || '') + '</span><span class="c3-tip"></span></span>';
}
function mapName(p) { return p.short || p.name || ''; }
function setStatus(b, p, initial) {
  const el = b.label.element;
  const short = mapName(p);
  if (el.dataset.sig !== p.status + '|' + p.open + '|' + p.name + '|' + short + '|' + p.dark + '|' + p.dim) {
    el.dataset.sig = p.status + '|' + p.open + '|' + p.name + '|' + short + '|' + p.dark + '|' + p.dim;
    el.innerHTML = labelHTML(p);
    el.querySelector('b').textContent = short;
    const tip = el.querySelector('.c3-tip'); if (tip) tip.textContent = p.name || short;
    el.title = p.name || short; el.setAttribute('aria-label', p.name || short);
    el.classList.toggle('dark', !!p.dark); el.classList.toggle('dim', !!p.dim);
  }
  b.name = p.name; b.short = short;
  b.bang.element.classList.toggle('on', p.status === 'needs' || p.status === 'needs_you');
  const changed = b.st !== p.status || b.dark !== !!p.dark;
  b.dark = !!p.dark; b.name = p.name;
  if (!changed) return false;
  const prev = b.st; b.st = p.status;
  if (p.status === 'working' && !b.dark) { b.level = 0; b.levelT = initial ? 99 : 0; if (!initial) { b.bounce = 1; b.ringT = 0; } }
  else b.levelT = 99;
  return prev != null;
}

/* ---------- characters ---------- */
function calibrate(gltf) {
  // ground speed that matches the walk clip: lowest bone's fore-aft travel per cycle (feet don't slide)
  const clip = gltf.animations.find(a => a.name === 'walk'); const sc = gltf.scene.clone(true);
  const mx = new THREE.AnimationMixer(sc); const act = mx.clipAction(clip); act.play();
  const bones = []; sc.traverse(o => { if (o.isBone) bones.push(o); });
  const N = 24, zs = bones.map(() => []), ys = bones.map(() => 0), v = new THREE.Vector3();
  for (let k = 0; k < N; k++) { mx.setTime(clip.duration * k / N); sc.updateMatrixWorld(true); bones.forEach((bn, i) => { bn.getWorldPosition(v); zs[i].push(v.z); ys[i] += v.y / N; }); }
  let best = 0; ys.forEach((y, i) => { if (y < ys[best]) best = i; });
  const span = Math.max(...zs[best]) - Math.min(...zs[best]);
  return { speed: Math.max(.25, 2 * span / clip.duration), dur: clip.duration };
}
function mkChar(S, i) {
  const gl = G.chars[i % G.chars.length], obj = i < G.chars.length ? gl.scene : cloneSkel(gl.scene);
  obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); o.material.transparent = true; o.frustumCulled = false; } });
  const holder = new THREE.Group(); holder.add(obj); obj.scale.setScalar(CSCALE); S.scene.add(holder);
  const mixer = new THREE.AnimationMixer(obj);
  const clip = n => gl.animations.find(a => a.name === n);
  const walk = mixer.clipAction(clip('walk')), idle = mixer.clipAction(clip('idle'));
  walk.play(); idle.play(); walk.setEffectiveWeight(0); idle.setEffectiveWeight(1);
  const cal = gl.userData.cal || (gl.userData.cal = calibrate(gl));
  const k = S.graph.keys[(i * 5) % S.graph.keys.length];
  const c = { i, holder, obj, mixer, walk, idle, cal, base: cal.speed * CSCALE, pos: S.graph.nodes[k].clone(), yaw: rnd(0, 6.28), state: 'idle', dwell: i * .4 + .5, route: [], ri: 0, target: null,
    lane: rnd(-.22, .22), moving: false, op: 1, speedK: rnd(.92, 1.08) };
  holder.position.copy(c.pos);
  return c;
}
function setMoving(c, m) {
  if (c.moving === m) return; c.moving = m;
  if (m) c.walk.reset().setEffectiveWeight(1).play(), c.walk.crossFadeFrom(c.idle, .28, false);
  else c.idle.reset().setEffectiveWeight(1).play(), c.idle.crossFadeFrom(c.walk, .32, false);
}
function setOpacity(c, o) { if (Math.abs(c.op - o) < .005) return; c.op = o; c.obj.traverse(m => { if (m.isMesh) { m.material.opacity = o; m.material.depthWrite = o > .98; } }); c.holder.visible = o > .01; }
function route(S, from, toKey) {
  const g = S.graph; let s = null, bd = 1e9;
  for (const k of g.keys) { const d = g.nodes[k].distanceTo(from); if (d < bd) { bd = d; s = k; } }
  const dst = {}, prev = {}, done = {}; for (const k in g.nodes) dst[k] = 1e9; dst[s] = 0;
  for (;;) { let u = null, bu = 1e9; for (const k in dst) if (!done[k] && dst[k] < bu) { bu = dst[k]; u = k; } if (u === null || u === toKey) break; done[u] = 1; for (const [v, d] of g.adj[u]) if (dst[u] + d < dst[v]) { dst[v] = dst[u] + d; prev[v] = u; } }
  const pts = []; let c = toKey; while (c && c !== s) { pts.unshift(g.nodes[c].clone()); c = prev[c]; } pts.unshift(g.nodes[s].clone());
  return pts;
}
function goTo(S, c, b) {
  c.target = b ? b.id : null; const dst = b ? 'door:' + b.id : pick(S.graph.keys);
  c.route = route(S, c.pos, dst); c.ri = 0; c.state = 'walk'; if (b) b.inc++;
}
function stepToward(c, tgt, dist) {
  const d = tgt.clone().sub(c.pos); d.y = 0; const L = d.length();
  if (L < 1e-4) return true;
  const yaw = Math.atan2(d.x, d.z); let dy = yaw - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * Math.min(1, dist * 3.2 + .02);  // blended turns
  if (L <= dist) { c.pos.copy(tgt); return true; }
  c.pos.addScaledVector(d, dist / L); return false;
}
function laneOff(S, c) {     // keep to a personal lane: offset perpendicular to the current leg
  const a = c.route[c.ri - 1] || c.pos, b = c.route[c.ri]; if (!b) return b;
  const d = b.clone().sub(a); d.y = 0; if (d.lengthSq() < 1e-6) return b; d.normalize();
  return b.clone().add(new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(c.ri < c.route.length - 1 ? c.lane : 0));
}
function tickChars(S, dt) {
  const working = S.bs.filter(b => b.st === 'working' && !b.dark);
  for (const c of S.chars) {
    const v = c.base * c.speedK;
    if (c.state === 'inside') { c.stay += dt; const b = c.inside; if (b.st !== 'working' || b.dark || c.stay > c.shift) { b.occ = Math.max(0, b.occ - 1); c.state = 'out'; c.inb = b; c.pos.copy(b.door).addScaledVector(b.f, -.55); c.yaw = Math.atan2(b.f.x, b.f.z); setMoving(c, true); } }
    else if (c.state === 'idle') { setMoving(c, false); c.dwell -= dt; if (c.dwell <= 0) { const free = working.filter(b => b.occ + b.inc < CAP); if (free.length) goTo(S, c, pick(free)); else goTo(S, c, null); } }
    else if (c.state === 'walk') {
      setMoving(c, true);
      const tb = c.target && S.byId[c.target];
      if (tb && (tb.st !== 'working' || tb.dark) && !c.wander) { tb.inc = Math.max(0, tb.inc - 1); c.target = null; c.wander = true; }
      if (c.ri === 0) c.ri = 1;
      const tgt = laneOff(S, c);
      if (!tgt || stepToward(c, tgt, v * dt)) {
        c.ri++;
        if (c.ri >= c.route.length) {
          const b = c.target && S.byId[c.target];
          if (b && b.st === 'working' && !b.dark) { c.state = 'in'; c.inb = b; c.leg = 0; }
          else { if (b) b.inc = Math.max(0, b.inc - 1); c.state = 'idle'; c.dwell = rnd(1.5, 4.5); c.target = null; c.wander = false; }
        }
      }
    } else if (c.state === 'in') {          // walkway to the door, then through it (the walls hide them), fade at the threshold
      const b = c.inb, t1 = b.door, t2 = b.door.clone().addScaledVector(b.f, -.6);
      if (c.leg === 0) { if (stepToward(c, t1, v * dt)) c.leg = 1; }
      else { const done = stepToward(c, t2, v * .8 * dt); setOpacity(c, Math.max(0, c.pos.distanceTo(t2) / .6)); if (done) { c.state = 'inside'; c.inside = b; b.inc = Math.max(0, b.inc - 1); b.occ++; c.stay = 0; c.shift = rnd(10, 22); setOpacity(c, 0); S.doorFx(b); } }
    } else if (c.state === 'out') {
      const b = c.inb; const done = stepToward(c, b.door, v * .8 * dt); setOpacity(c, 1 - Math.min(1, c.pos.distanceTo(b.door) / .55));
      if (done) { setOpacity(c, 1); c.state = 'walk2road'; }
    } else if (c.state === 'walk2road') {
      const b = c.inb; if (stepToward(c, b.road, v * dt)) { c.state = 'idle'; c.dwell = rnd(.2, .8); }
    }
    c.walk.timeScale = c.speedK;                 // clip speed matched to ground speed
    c.mixer.update(dt);
    c.holder.position.copy(c.pos); c.holder.rotation.y = c.yaw;
  }
  // dispatch: working buildings with spare capacity pull the nearest free character
  S.dispT -= dt;
  if (S.dispT <= 0) {
    S.dispT = .6;
    for (const b of working) {
      if (b.occ + b.inc >= CAP) continue;
      const cand = S.chars.filter(c => c.state === 'idle' || (c.state === 'walk' && (!c.target || c.wander))).sort((a, z) => a.pos.distanceTo(b.road) - z.pos.distanceTo(b.road))[0];
      if (cand) { if (cand.target && S.byId[cand.target]) S.byId[cand.target].inc = Math.max(0, S.byId[cand.target].inc - 1); cand.wander = false; goTo(S, cand, b); }
    }
  }
}

/* ---------- per-frame building effects ---------- */
function tickBuildings(S, dt) {
  const t = S.t;
  for (const b of S.bs) {
    const col = COL[b.st] || COL.idle; let inten, top = b.H + 1;
    if (b.dark) inten = 0;
    else if (b.st === 'working') {
      b.levelT += dt; const floors = Math.max(3, Math.round(b.H / .55)), per = .16;
      const k = Math.min(floors, Math.floor(b.levelT / per)); top = k >= floors ? b.H + 1 : (k / floors) * b.H;   // floor-by-floor power-up
      inten = 1.25 + .15 * Math.sin(t * 2.2 + b.i);
    } else if (b.st === 'needs') inten = .9 + .6 * (Math.sin(t * 6) > 0 ? 1 : .2);
    else { const h = (t * 1.1 + b.i * .37) % 1.6; inten = .22 + (h < .12 ? .9 * Math.sin(h / .12 * Math.PI) : h > .25 && h < .37 ? .6 * Math.sin((h - .25) / .12 * Math.PI) : 0); }   // heartbeat
    for (const m of b.mats) { m.emissive.copy(col); m.emissiveIntensity = inten; m.userData.u.uLevel.value = top; }
    // beacon
    const bm = b.beacon.material, cm = b.core.material;
    let bi = 0;
    if (!b.dark) bi = b.st === 'working' ? .75 + .25 * Math.sin(t * 3 + b.i) : b.st === 'needs' ? (Math.sin(t * 9) > -.2 ? 1.2 : .15) : .35 + .5 * Math.max(0, Math.sin(t * 2.6 + b.i));
    bm.color.copy(col).multiplyScalar(bi); cm.color.copy(col).multiplyScalar(.4 + bi * 1.6); b.beacon.scale.setScalar(1 + bi * .9);
    // power-up bounce + ground ring
    if (b.bounce > 0) { b.bounce = Math.max(0, b.bounce - dt * 1.6); const x = 1 - b.bounce; b.sq.scale.set(1 + .05 * Math.sin(x * 9) * b.bounce, 1 - .07 * Math.sin(x * 9) * b.bounce, 1 + .05 * Math.sin(x * 9) * b.bounce); }
    if (b.rise != null) {   // re-ranked building: rises into its new lot
      b.rise = Math.min(1, b.rise + dt / 1.1); const e = 1 - Math.pow(1 - b.rise, 3);
      b.sq.scale.set(1, Math.max(.001, e), 1); b.label.element.style.opacity = String(Math.max(0, (b.rise - .5) * 2));
      b.bang.element.style.opacity = b.label.element.style.opacity;
      if (b.rise >= 1) { b.rise = null; b.sq.scale.set(1, 1, 1); b.label.element.style.opacity = ''; b.bang.element.style.opacity = ''; }
    }
    if (b.ringT != null) { b.ringT += dt; const r = b.ringT / 1.3; if (r >= 1) { b.ringT = null; b.ring.material.opacity = 0; } else { b.ring.scale.setScalar(1 + r * 2.6); b.ring.material.opacity = (1 - r) * .9; b.ring.material.color.copy(col); } }
  }
}

/* ---------- camera ---------- */
const _ray = new THREE.Raycaster();
function tickCamera(S, dt) {
  if (S.noCam) return;
  const ctl = S.controls, cam = S.camera;
  if (S.fly) {
    const f = S.fly; f.t = Math.min(1, f.t + dt / f.d); const e = ease(f.t);
    let tgt = f.to, dist = f.dist;
    if (f.char) {
      tgt = f.char.pos.clone().add(new THREE.Vector3(0, .45, 0));
      // chase cam: swing round behind the walker, so the view runs down the open road
      let d = f.char.yaw + Math.PI + .5 - f.theta; d = Math.atan2(Math.sin(d), Math.cos(d)); f.theta += d * Math.min(1, dt * 1.4);
    }
    ctl.target.lerpVectors(f.from, tgt, e);
    const sph = new THREE.Spherical().setFromVector3(cam.position.clone().sub(ctl.target));
    sph.radius = f.r0 + (dist - f.r0) * e; sph.phi = f.p0 + (f.phi - f.p0) * e; sph.theta = f.th0 + (f.theta - f.th0) * e;
    if (f.char) {   // keep a clear line of sight on follow-cam only; building focus keeps its planned distance: pull the camera in front of any building between it and the walker
      const dir = new THREE.Vector3().setFromSpherical(sph).normalize();
      _ray.set(ctl.target, dir); _ray.far = sph.radius;
      const hit = _ray.intersectObjects(S.bs.filter(b => b.id !== f.bid).map(b => b.grp), true)[0];
      if (hit && hit.distance > 1) sph.radius = Math.max(f.bid ? 4 : 1.6, hit.distance - .35);
    }
    cam.position.copy(ctl.target).add(new THREE.Vector3().setFromSpherical(sph));
    if (f.t >= 1 && !f.char && !f.bid) S.fly = null;
    if (f.t >= 1 && f.bid) { S.fly = null; }
    if (f.t >= 1 && f.char) { f.from = ctl.target.clone(); }
    ctl.update();
  } else {
    ctl.autoRotate = !S.focus && (S.t - S.lastInput > 5);   // idle drift
    ctl.update(dt);
    const lim = (S.R + .5) * P; ctl.target.x = THREE.MathUtils.clamp(ctl.target.x, -lim, lim); ctl.target.z = THREE.MathUtils.clamp(ctl.target.z, -lim, lim); ctl.target.y = THREE.MathUtils.clamp(ctl.target.y, 0, 3);
  }
  // view offset so a focused building sits left of the notes panel
  S.vo += ((S.focus ? .17 : 0) - S.vo) * Math.min(1, dt * 4);
  const W = S.W, H = S.H;
  if (Math.abs(S.vo) > .001) cam.setViewOffset(W, H, S.vo * W, 0, W, H); else cam.clearViewOffset();
}
function flyTo(S, target, dist, phi, theta, dur, char) {
  const cam = S.camera, ctl = S.controls, sph = new THREE.Spherical().setFromVector3(cam.position.clone().sub(ctl.target));
  let th = theta == null ? sph.theta : theta; while (th - sph.theta > Math.PI) th -= 2 * Math.PI; while (sph.theta - th > Math.PI) th += 2 * Math.PI;
  S.fly = { from: ctl.target.clone(), to: target, dist, r0: sph.radius, p0: sph.phi, th0: sph.theta, phi: phi == null ? sph.phi : phi, theta: th, t: 0, d: dur || 1.6, char };
}

/* ---------- frame ---------- */
function lblPri(b) { return b.st === 'needs' ? 0 : b.st === 'working' ? 1 : b.dark ? 3 : 2; }
function hit(a, b, pad) { return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad; }
function setLead(b, lift, dx) {
  const el = b.label.element, pill = el.querySelector('.c3-pill'), lead = el.querySelector('.c3-lead');
  if (pill) pill.style.transform = 'translate(' + dx + 'px,' + (-lift) + 'px)';
  if (!lead) return;
  const len = Math.hypot(dx, lift);
  if (len < 10) { lead.classList.remove('on'); lead.style.height = '0px'; return; }
  lead.classList.add('on');
  lead.style.height = len + 'px';
  lead.style.transform = 'translate(-50%, -100%) rotate(' + Math.atan2(dx, lift) + 'rad)';
}
function tickLabels(S) {
  const dist = S.camera.position.distanceTo(S.controls.target);
  const farD = overviewDist(S.R) - 1, nearD = Math.max(12, overviewDist(S.R) * .55);
  const zoom = THREE.MathUtils.clamp((farD - dist) / Math.max(.001, farD - nearD), 0, 1);
  const follow = S.host.classList.contains('c3-follow');
  S.host.classList.toggle('c3-far', zoom < .45 && !S.focus && !follow);
  for (const b of S.bs) {
    const keep = b.st === 'working' || b.st === 'needs';
    const show = !follow && (keep || zoom > .12 || S.focus === b.id);
    b.label.element.classList.toggle('compact', !show);
    b.label.element.style.setProperty('--name-op', show ? (keep ? '1' : String(Math.min(1, (zoom - .12) / .35))) : '0');
  }
  if (follow) { for (const b of S.bs) setLead(b, 0, 0); return; }
  const items = S.bs.map(b => {
    setLead(b, 0, 0);
    const pill = b.label.element.querySelector('.c3-pill') || b.label.element;
    const r = pill.getBoundingClientRect();
    return { b, r, pri: lblPri(b), lift: 0, dx: 0 };
  }).filter(x => x.r.width && x.r.height);
  items.sort((a, z) => a.pri - z.pri || a.b.i - z.b.i);
  const placed = [], STEP = 18, MAX = 86, PAD = 3;
  const box = (it, lift, dx) => ({ left: it.r.left + dx, right: it.r.right + dx, top: it.r.top - lift, bottom: it.r.bottom - lift });
  const overlaps = (it, lift, dx) => placed.some(p => hit(box(it, lift, dx), p, PAD));
  for (const it of items) {
    let lift = 0, dx = 0;
    while (overlaps(it, lift, dx) && lift < MAX) lift += STEP;
    if (overlaps(it, lift, dx)) {
      for (const cand of [14, -14, 28, -28, 0]) {
        dx = cand; lift = 0;
        while (overlaps(it, lift, dx) && lift < MAX) lift += STEP;
        if (!overlaps(it, lift, dx)) break;
      }
    }
    it.lift = lift; it.dx = dx; placed.push(box(it, lift, dx)); setLead(it.b, lift, dx);
  }
}
function frame(S, dt, noRender) {
  const t0 = performance.now(); S.renderer.info.reset();
  S.t += dt;
  tickBuildings(S, dt); tickChars(S, dt); tickCamera(S, dt); tickLabels(S);
  // ambient: lamp flicker, water shimmer, spray
  for (const l of S.bulbs) { const f = .85 + .15 * Math.sin(S.t * l.sp * 7 + l.ph) * (Math.sin(S.t * .7 + l.ph) > .93 ? 2.2 : .3); l.s.material.opacity = f; }
  S.water.material.emissiveIntensity = .75 + .25 * Math.sin(S.t * 2.3);
  const sp = S.spray; for (let i = 0; i < sp.N; i++) { const ph = (S.t * .55 + sp.seed[i]) % 1, a = sp.seed[i] * 40, r = ph * .95; sp.pos[i * 3] = Math.cos(a) * r; sp.pos[i * 3 + 2] = Math.sin(a) * r; sp.pos[i * 3 + 1] = 1.35 + ph * 1.2 - ph * ph * 2.1; } sp.g.attributes.position.needsUpdate = true;
  // shadows: chars move, so refresh at ~30 Hz
  S.shadowAcc += dt; if (S.shadowAcc > 1 / 30 || S.needShadow) { S.renderer.shadowMap.needsUpdate = true; S.shadowAcc = 0; S.needShadow = Math.max(0, (S.needShadow || 0) - 1); }
  if (noRender) return;
  S.composer.render(); S.labels.render(S.scene, S.camera);
  S.perf.push(performance.now() - t0); if (S.perf.length > 120) S.perf.shift();
}

/* ---------- API ---------- */
const api = {
  ready: false,
  async mount(host, list, opts) {
    api.unmount(); _seed = 0x2f6b1d;
    opts = opts || {};
    const W = host.clientWidth || 1280, H = host.clientHeight || 720;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.info.autoReset = false; } catch (e) { return false; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.setSize(W, H);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement); renderer.domElement.className = 'c3-canvas';
    const labels = new CSS2DRenderer(); labels.setSize(W, H); labels.domElement.className = 'c3-labels'; host.appendChild(labels.domElement);
    const ld = document.createElement('div'); ld.className = 'c3-loading'; ld.textContent = 'Building the 3D campus…'; host.appendChild(ld);
    await loadAssets();
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x070b18); scene.fog = new THREE.FogExp2(0x0b1430, .016);
    const camera = new THREE.PerspectiveCamera(38, W / H, .3, 200);
    scene.add(new THREE.HemisphereLight(0x5f7fc4, 0x1a2a1a, 1.1));
    const sun = new THREE.DirectionalLight(0xa9c2ff, 1.7); sun.position.set(-10, 28, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun); scene.add(sun.target);
    const controls = new OrbitControls(camera, labels.domElement);
    controls.enableDamping = true; controls.dampingFactor = .08; controls.minDistance = 1.5; controls.maxDistance = 46; controls.minPolarAngle = .45; controls.maxPolarAngle = 1.22; controls.autoRotateSpeed = .35; controls.screenSpacePanning = false; controls.panSpeed = .6;
    camera.position.set(22, 25, 27); controls.target.set(0, 0, 0);
    const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), .7, .5, .86); composer.addPass(bloom); composer.addPass(new OutputPass());
    S = { host, renderer, labels, scene, camera, controls, composer, sun, W, H, t: 0, lastInput: -99, bs: [], byId: {}, chars: [], dispT: 0, vo: 0, shadowAcc: 0, perf: [], on: true, manual: !!opts.manual,
      roadRot: { straightEW: 0, straightNS: Math.PI / 2, tee: { n: 0, e: -Math.PI / 2, s: Math.PI, w: Math.PI / 2 }, bend: { se: 0, sw: -Math.PI / 2, nw: Math.PI, ne: Math.PI / 2 } }, list: [] };
    S.mg = { roads: G.roads.slice(0, 4).map(merged), lamp: merged(G.roads[4]), props: G.props.map(merged) };
    S.doorFx = b => { b.ringT = 0; };
    buildLayout(S, list); S.list = list;
    applyOverviewCam(S, true);
    ensureChars(S);
    const mark = () => { S.lastInput = S.t; };
    controls.addEventListener('start', () => { mark(); if (S.fly && S.fly.char) S.fly = null; });
    labels.domElement.addEventListener('wheel', mark, { passive: true });
    labels.domElement.addEventListener('pointerover', e => { const lb = e.target.closest && e.target.closest('.c3-lbl'); if (lb) lb.classList.add('tip'); });
    labels.domElement.addEventListener('pointerout', e => { const lb = e.target.closest && e.target.closest('.c3-lbl'); if (lb) lb.classList.remove('tip'); });
    // click a building (or its label) -> open its thread
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
    labels.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    labels.domElement.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const lb = e.target.closest && e.target.closest('.c3-lbl'); if (lb) return api.onPick && api.onPick(lb.dataset.open);
      const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(S.bs.map(b => b.grp), true)[0];
      if (hit) { let o = hit.object; const b = S.bs.find(b => { let p = o; while (p) { if (p === b.grp) return true; p = p.parent; } return false; }); if (b && api.onPick) api.onPick(b.id); }
    });
    S.ro = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; S.W = w; S.H = h; renderer.setSize(w, h); labels.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    window.addEventListener('resize', S.ro);
    ld.remove();
    const T = S; T.last = performance.now();
    if (!T.manual) (function loop(now) { if (!T.on) return; const dt = Math.min(.05, Math.max(0, (now - T.last) / 1000)); T.last = now; if (!document.hidden) frame(T, dt); T.raf = requestAnimationFrame(loop); })(performance.now());
    else frame(T, 0);
    if (S.pendFocus !== undefined) api.focusProject(S.pendFocus);
    api.ready = true;
    return true;
  },
  unmount() {
    if (!S) return; S.on = false; cancelAnimationFrame(S.raf); window.removeEventListener('resize', S.ro);
    S.controls.dispose(); S.composer.dispose && S.composer.dispose(); S.renderer.dispose(); S.renderer.forceContextLoss && S.renderer.forceContextLoss();
    S.host.innerHTML = ''; S = null; api.ready = false;
  },
  // live data: [{id,name,platform,status,open,dark,dim}] -> returns ids whose status changed
  sync(list) {
    if (!S) return [];
    const struct = list.map(p => p.id).join('|'), prevIds = S.list.map(p => p.id);
    if (struct !== prevIds.join('|')) {
      const sameSet = prevIds.length === list.length && list.every(p => prevIds.includes(p.id));
      const prevLot = {}; prevIds.forEach((id, i) => { prevLot[id] = i; });
      const R0 = S.R; buildLayout(S, list);
      if (sameSet) list.forEach((p, i) => { const b = S.byId[p.id]; if (b && prevLot[p.id] !== i) { b.rise = 0; b.sq.scale.set(1, .001, 1); b.label.element.style.opacity = '0'; b.bang.element.style.opacity = '0'; } });
      S.reorders = (S.reorders || 0) + (sameSet ? 1 : 0); ensureChars(S); if (S.R !== R0 && !S.focus) api.focusProject(null); for (const c of S.chars) { c.state = 'idle'; c.dwell = rnd(.2, 1); c.target = null; c.inside = null; setOpacity(c, 1); c.pos.copy(S.graph.nodes[pick(S.graph.keys)]); } }
    S.list = list;
    const changed = [];
    list.forEach(p => { const b = S.byId[p.id]; if (b && setStatus(b, p)) changed.push(p.id); });
    return changed;
  },
  focusProject(id) {
    if (!S) return;
    const b = id && S.byId[id];
    if (!b) { S.focus = null; flyTo(S, new THREE.Vector3(0, 0, 0), overviewDist(S.R), .9, null, 1.5); return; }
    S.focus = id; S.lastInput = S.t; S.host.classList.remove('c3-follow');
    const theta = Math.atan2(b.f.x, b.f.z);          // look at the building's front (door side)
    flyTo(S, b.center.clone(), Math.max(10, b.H * 2 + 7), .8, theta, 1.6); S.fly.bid = id;
  },
  follow(i, dist) {
    if (!S) return;
    if (i == null) { S.fly = null; S.host.classList.remove('c3-follow'); return api.focusProject(null); }
    const c = S.chars[i]; S.host.classList.add('c3-follow'); flyTo(S, c.pos.clone(), dist || 5.5, .78, c.yaw + Math.PI + .5, 1.8, c);
  },
  setManual(m) { if (S) { S.manual = m; } },
  step(dt, noRender) { if (S) frame(S, dt, noRender); },
  stats() {
    if (!S) return null;
    const p = S.perf.slice().sort((a, b) => a - b);
    return { chars: S.chars.map(c => ({ i: c.i, s: c.state, t: c.target, x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), op: c.op })),
      bs: S.bs.map(b => [b.id, b.st, b.occ, b.inc, b.dark]), reorders: S.reorders || 0, rising: S.bs.filter(b => b.rise != null).length, R: S.R, lots: S.bs.length,
      info: { calls: S.renderer.info.render.calls, tris: S.renderer.info.render.triangles, geos: S.renderer.info.memory.geometries, tex: S.renderer.info.memory.textures },
      cpuMs: p.length ? { p50: +p[Math.floor(p.length / 2)].toFixed(2), p95: +p[Math.floor(p.length * .95)].toFixed(2) } : null };
  },
  _S: () => S, setRoadRot(r) { if (S) { Object.assign(S.roadRot, r); buildLayout(S, S.list); } }
};
window.CC3D = api;
window.dispatchEvent(new Event('cc3d-ready'));
export default api;
