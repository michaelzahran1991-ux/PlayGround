/* TERRA — A Living Earth. Simulation + renderer, no dependencies. */
(() => {
'use strict';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('en-US');
const nowMs = () => performance.now();

/* ───────────────────────── utilities ───────────────────────── */
function hash2(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise2(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}
function fbm(x, y, seed, oct = 4) {
  let sum = 0, amp = .5, freq = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += noise2(x * freq, y * freq, seed + i * 17) * amp;
    norm += amp; amp *= .5; freq *= 2.03;
  }
  return sum / norm;
}
function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}
function wrapDelta(d) { d -= Math.round(d); return d; }
function hexToRgb(hex) {
  const s = hex.replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map(c => c + c).join('') : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
function shiftColor(hex, dh, ds = 0, dl = 0) {
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToHex(h + dh, clamp(s + ds, .45, .92), clamp(l + dl, .48, .76));
}
function shade(hex, f) { const [r, g, b] = hexToRgb(hex); return rgbToHex(r * f, g * f, b * f); }

/* ───────────────────────── world model ───────────────────────── */
const GW = 160, GH = 80, NC = GW * GH;
const TW = 1280, TH = 640;
const BASE_TEMP = 14.4;
const MAX_POP = 560, MAX_SPECIES = 9, ESTABLISH_MIN = 3;
const START_TIME = 380;           // million years ago
const TICK_RATE = 30;             // simulation ticks per real second at 1×
const MYR_PER_TICK = 0.15;

const BIOMES = {
  ice:            { name: 'Ice sheet',           color: '#dbe6e1', cap: .015 },
  tundra:         { name: 'Tundra',              color: '#96a48c', cap: .22 },
  boreal:         { name: 'Boreal forest',       color: '#3d6a58', cap: .86 },
  cold_desert:    { name: 'Cold steppe',         color: '#a7a283', cap: .27 },
  desert:         { name: 'Hot desert',          color: '#c9a46b', cap: .075 },
  steppe:         { name: 'Steppe',              color: '#a6a96c', cap: .52 },
  grassland:      { name: 'Temperate grassland', color: '#829d5c', cap: .98 },
  temperate:      { name: 'Temperate forest',    color: '#588653', cap: 1.34 },
  savanna:        { name: 'Savanna',             color: '#ad9f5e', cap: .9 },
  rainforest:     { name: 'Tropical rainforest', color: '#2f7752', cap: 1.55 },
  ocean_polar:    { name: 'Polar sea',           color: '#396779', cap: .28 },
  ocean_cold:     { name: 'Cold ocean',          color: '#184a5b', cap: 1.2 },
  ocean_temperate:{ name: 'Temperate ocean',     color: '#104154', cap: 1.02 },
  ocean_tropical: { name: 'Tropical ocean',      color: '#0c3b50', cap: .74 },
  shelf:          { name: 'Continental shelf',   color: '#1a6070', cap: 1.38 }
};
const OCEAN_BIOMES = new Set(['ocean_polar', 'ocean_cold', 'ocean_temperate', 'ocean_tropical', 'shelf']);

const isLand = new Uint8Array(NC);
const coastal = new Uint8Array(NC);
const moisture = new Float32Array(NC);
const baseTemp = new Float32Array(NC);
const tempAmp = new Float32Array(NC);
const jitter = new Float32Array(NC);
const cellTemp = new Float32Array(NC);
const cellBiome = new Array(NC).fill('ocean_temperate');
const capNow = new Float32Array(NC);
const plant = new Float32Array(NC);
const algae = new Float32Array(NC);
let baseLandCap = 0, baseSeaCap = 1;

function classifyLand(t, m) {
  if (t < -6) return 'ice';
  if (t < 1) return m > .34 ? 'tundra' : 'cold_desert';
  if (t < 8) return m > .3 ? 'boreal' : 'cold_desert';
  if (m < .27) return t > 13 ? 'desert' : 'cold_desert';
  if (t > 22) return m > .56 ? 'rainforest' : (m > .35 ? 'savanna' : 'desert');
  if (t > 16) return m > .48 ? 'temperate' : (m > .32 ? 'steppe' : 'desert');
  return m > .44 ? 'temperate' : 'grassland';
}
function classifyWater(t, isShelf) {
  if (t < -1.5) return 'ocean_polar';
  if (isShelf) return 'shelf';
  if (t < 8) return 'ocean_cold';
  if (t < 22) return 'ocean_temperate';
  return 'ocean_tropical';
}

const DRY = [[15, 23, 25, 10.5, 1], [47, 24, 11, 9, .92], [90, 42, 22, 7, .8], [133, -25, 17, 10, .95],
  [20, -24, 8, 9, .82], [-69, -22, 4.5, 10, .8], [-110, 31, 10, 8, .68], [-68, -45, 5, 7, .45], [58, 36, 10, 6, .45]];
const WET = [[-62, -4, 17, 10, .7], [22, 0, 14, 9, .7], [112, -2, 16, 8, .66], [-90, 38, 13, 8, .28],
  [10, 50, 20, 8, .28], [128, 28, 12, 7, .34], [-48, -20, 8, 8, .3], [148, -36, 5, 5, .22]];
function blobSum(list, lon, lat) {
  let s = 0;
  for (const [bl, ba, rx, ry, w] of list) {
    let dl = lon - bl; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
    const e = (dl * dl) / (rx * rx) + ((lat - ba) * (lat - ba)) / (ry * ry);
    if (e < 5) s += Math.exp(-e) * w;
  }
  return s;
}

function makePath(rings, w, h) {
  const p = new Path2D();
  for (const r of rings) {
    p.moveTo((r[0] + 180) / 360 * w, (90 - r[1]) / 180 * h);
    for (let i = 2; i < r.length; i += 2) p.lineTo((r[i] + 180) / 360 * w, (90 - r[i + 1]) / 180 * h);
    p.closePath();
  }
  return p;
}

// DOM canvases
const fieldCanvas = document.createElement('canvas'); fieldCanvas.width = GW; fieldCanvas.height = GH;
const oceanField = document.createElement('canvas'); oceanField.width = GW; oceanField.height = GH;
const landField = document.createElement('canvas'); landField.width = GW; landField.height = GH;
const oceanFieldCtx = oceanField.getContext('2d'), landFieldCtx = landField.getContext('2d');
const oceanFieldImg = oceanFieldCtx.createImageData(GW, GH), landFieldImg = landFieldCtx.createImageData(GW, GH);
const resourceCanvas = document.createElement('canvas'); resourceCanvas.width = GW; resourceCanvas.height = GH;
const resourceCtx = resourceCanvas.getContext('2d');
const resourceImg = resourceCtx.createImageData(GW, GH);
const terrainCanvas = document.createElement('canvas'); terrainCanvas.width = TW; terrainCanvas.height = TH;
const terrainCtx = terrainCanvas.getContext('2d');
const bgCanvas = document.createElement('canvas');
const bgCtx = bgCanvas.getContext('2d');
let bgW = 0, bgH = 0;
function renderBackground(tReal) {
  const bw = Math.max(1, Math.round(W * DPR)), bh = Math.max(1, Math.round(H * DPR));
  if (bgCanvas.width !== bw || bgCanvas.height !== bh) { bgCanvas.width = bw; bgCanvas.height = bh; bgW = bw; bgH = bh; }
  const b = bgCtx;
  b.setTransform(DPR, 0, 0, DPR, 0, 0);
  b.globalAlpha = 1; b.globalCompositeOperation = 'source-over';
  b.fillStyle = '#03141b'; b.fillRect(0, 0, W, H);
  b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'low';
  b.drawImage(terrainCanvas, R.x, R.y, R.w, R.h);
  b.drawImage(resourceCanvas, R.x, R.y, R.w, R.h);

  // graticule
  b.save(); b.lineWidth = 1;
  for (let i = 1; i < 12; i++) {
    const x = R.x + R.w * i / 12;
    b.strokeStyle = i === 6 ? 'rgba(245,214,153,.10)' : 'rgba(226,240,230,.045)';
    b.beginPath(); b.moveTo(x, R.y); b.lineTo(x, R.y + R.h); b.stroke();
  }
  for (let j = 1; j < 6; j++) {
    const y = R.y + R.h * j / 6;
    b.strokeStyle = j === 3 ? 'rgba(245,214,153,.12)' : 'rgba(226,240,230,.045)';
    b.beginPath(); b.moveTo(R.x, y); b.lineTo(R.x + R.w, y); b.stroke();
  }
  b.setLineDash([3, 5]); b.strokeStyle = 'rgba(226,240,230,.075)';
  for (const ty of [.5 - 23.44 / 180, .5 + 23.44 / 180]) {
    const y = R.y + R.h * ty; b.beginPath(); b.moveTo(R.x, y); b.lineTo(R.x + R.w, y); b.stroke();
  }
  b.restore();

  // night side + warm sun sweep
  const t = tReal || 0, sunX = (t * .004 + .16) % 1, sunY = .46;
  b.save();
  for (let k = -1; k <= 1; k++) {
    const nx = wrap01(sunX + .5) + k, sx = R.x + nx * R.w, sy = R.y + sunY * R.h, rad = R.unit * .74;
    if (sx + rad < R.x || sx - rad > R.x + R.w) continue;
    const ng = b.createRadialGradient(sx, sy, rad * .08, sx, sy, rad);
    ng.addColorStop(0, 'rgba(2,11,23,.27)'); ng.addColorStop(.6, 'rgba(2,11,23,.13)'); ng.addColorStop(1, 'rgba(2,11,23,0)');
    b.fillStyle = ng; b.beginPath(); b.arc(sx, sy, rad, 0, TAU); b.fill();
  }
  for (let k = -1; k <= 1; k++) {
    const sxx = R.x + (sunX + k) * R.w, syy = R.y + sunY * R.h, rad = R.unit * .72;
    if (sxx + rad < R.x || sxx - rad > R.x + R.w) continue;
    const sg = b.createRadialGradient(sxx, syy, 0, sxx, syy, rad);
    sg.addColorStop(0, 'rgba(255,224,165,.13)'); sg.addColorStop(.5, 'rgba(255,214,150,.045)'); sg.addColorStop(1, 'rgba(255,214,150,0)');
    b.fillStyle = sg; b.fillRect(R.x, R.y, R.w, R.h);
  }
  b.restore();

  // drifting cloud veil
  if (cloudCanvas) {
    const shift = (t * .0011) % 1, cx = R.x - shift * R.w;
    b.save(); b.globalCompositeOperation = 'screen'; b.globalAlpha = .46;
    b.drawImage(cloudCanvas, cx, R.y, R.w, R.h);
    b.drawImage(cloudCanvas, cx + R.w, R.y, R.w, R.h);
    b.restore();
  }
  // meteor dust in the atmosphere
  if (state.impact > .02) {
    b.fillStyle = `rgba(58,44,33,${Math.min(.34, state.impact * .38)})`; b.fillRect(R.x, R.y, R.w, R.h);
    b.fillStyle = `rgba(188,136,86,${Math.min(.10, state.impact * .12)})`; b.fillRect(R.x, R.y, R.w, R.h);
  }
  state.bgDirty = false;
}
let landMaskPath, landPathT, lakePathT, reliefCanvas;
const reliefData = new Uint8ClampedArray((GW * 2) * (GH * 2) * 4);

function initWorld() {
  const WD = window.WORLD_DATA;
  const mask = document.createElement('canvas'); mask.width = GW; mask.height = GH;
  const mc = mask.getContext('2d');
  mc.fillStyle = '#ffffff'; mc.fill(makePath(WD.land, GW, GH), 'evenodd');
  mc.fillStyle = '#000000'; mc.fill(makePath(WD.lakes, GW, GH), 'evenodd');
  const md = mc.getImageData(0, 0, GW, GH).data;
  for (let c = 0; c < NC; c++) isLand[c] = md[c * 4 + 3] > 128 && md[c * 4] > 128 ? 1 : 0;

  // temperature + moisture fields
  const raw = new Float32Array(NC);
  let mean = 0, total = 0;
  for (let cy = 0; cy < GH; cy++) {
    const lat = 90 - (cy + .5) / GH * 180, aLat = Math.abs(lat), latR = lat * Math.PI / 180;
    const wx = Math.cos(latR);
    for (let cx = 0; cx < GW; cx++) {
      const c = cy * GW + cx;
      const lon = (cx + .5) / GW * 360 - 180;
      const x = cx / GW, y = cy / GH;
      let t = 33 * Math.cos(latR) - 4 - 26 * Math.pow(Math.max(0, (aLat - 55) / 35), 1.8);
      t += (fbm(x * 5 + 2.3, y * 5 + 1.1, 21, 3) - .5) * 5.2;
      if (!isLand[c]) t += 1.3;
      raw[c] = t;
      mean += t * wx; total += wx;
      // moisture
      let m = .5 + (fbm(x * 5.5 + 7, y * 5.5 + 3, 9, 4) - .5) * .48;
      m += blobSum(WET, lon, lat) * .3;
      m -= blobSum(DRY, lon, lat) * .44;
      m -= Math.exp(-Math.pow((aLat - 24) / 9, 2)) * .13;
      m += Math.exp(-Math.pow(aLat / 9, 2)) * .07;
      moisture[c] = clamp(m, .04, .96);
      jitter[c] = .9 + hash2(cx, cy, 77) * .18;
    }
  }
  const meanT = mean / total, shift = BASE_TEMP - meanT;
  for (let cy = 0; cy < GH; cy++) {
    const lat = 90 - (cy + .5) / GH * 180, aLat = Math.abs(lat);
    for (let cx = 0; cx < GW; cx++) {
      const c = cy * GW + cx;
      baseTemp[c] = raw[c] + shift;
      tempAmp[c] = .55 + .85 * Math.pow(aLat / 90, 1.5);
    }
  }
  // continental shelf: water cells near land
  for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
    const c = cy * GW + cx;
    if (isLand[c]) continue;
    let near = 0;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
      const ny = cy + dy; if (ny < 0 || ny >= GH) continue;
      const nx = (cx + dx + GW) % GW;
      if (isLand[ny * GW + nx] && dx * dx + dy * dy <= 5) { near = 1; break; }
    }
    coastal[c] = near;
  }
  // paths for high-res terrain
  landMaskPath = makePath(WD.land, GW, GH);
  landPathT = makePath(WD.land, TW, TH);
  lakePathT = makePath(WD.lakes, TW, TH);
  buildRelief();

  // classify baseline to set up initial resources
  for (let c = 0; c < NC; c++) {
    const b = isLand[c] ? classifyLand(baseTemp[c], moisture[c]) : classifyWater(baseTemp[c], coastal[c]);
    cellBiome[c] = b;
    const cap = BIOMES[b].cap * (isLand[c] ? (.66 + .55 * moisture[c]) * LAND_CAP : (coastal[c] ? 1.28 : 1)) * RES_SCALE;
    capNow[c] = cap;
    if (isLand[c]) { plant[c] = cap * .6; baseLandCap += cap; } else { algae[c] = cap * .6; baseSeaCap += cap; }
  }
}

function buildRelief() {
  const rw = GW * 2, rh = GH * 2;
  reliefCanvas = document.createElement('canvas'); reliefCanvas.width = rw; reliefCanvas.height = rh;
  const rctx = reliefCanvas.getContext('2d');
  const img = rctx.createImageData(rw, rh);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const n = (fbm(x / rw * 15 + 3, y / rh * 15 + 5, 51, 3) - .5) * 2.2;
    const v = clamp(128 + n * 105, 0, 255);
    const i = (y * rw + x) * 4;
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = clamp(v * .94, 0, 255); img.data[i + 3] = 255;
  }
  rctx.putImageData(img, 0, 0);
}

/* ───────────────────────── state skeleton ───────────────────────── */
const state = {
  time: START_TIME, realTime: 0, simSeconds: 0, paused: false, speed: 1,
  climateTarget: 0, climateNow: 0, orbit: 0, impact: 1, radiation: 0,
  globalTemp: BASE_TEMP, terrainDirty: true, terrainClimate: -99, lastTerrainBuild: 0,
  tick: 0, generation: 1, nextSpeciesId: 1, selectedSpecies: null,
  hoverAgent: null, hoverWorld: null, pointer: { x: 0, y: 0 },
  meteor: null, fx: [], events: [], species: [], agents: [],
  cooldown: { seed: 0, mutate: 0, meteor: 0 },
  lastPeriod: '', stats: { ice: 0, biomass: 0, oxygen: 0, species: 7, pop: 0, history: [] },
  bannerUntil: 0, toastTimer: 0, hintHidden: false, uiDirty: true, uiClock: 0, bgDirty: true, bgReady: false
};

function displayClimate() {
  return state.climateNow + state.orbit + (state.impact > 0 ? -7.2 * Math.pow(state.impact, 1.15) : 0);
}

let biomeFieldClimate = -999;
function updateClimateVisual(force = false) {
  const delta = displayClimate();
  if (!force && Math.abs(delta - biomeFieldClimate) < .12) return false;
  biomeFieldClimate = delta;
  state.globalTemp = BASE_TEMP + delta;
  const landD = landFieldImg.data, oceanD = oceanFieldImg.data;
  for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
    const c = cy * GW + cx;
    const dt = delta * tempAmp[c];
    const t = baseTemp[c] + dt;
    cellTemp[c] = t;
    let b, cap;
    const i = c * 4;
    if (isLand[c]) {
      const m = clamp(moisture[c] - Math.max(0, delta) * .022 * tempAmp[c] + Math.min(0, delta) * .006, .03, .97);
      b = classifyLand(t, m);
      cap = BIOMES[b].cap * (.66 + .55 * m) * LAND_CAP * RES_SCALE;
      cellBiome[c] = b;
      capNow[c] = cap;
      const rgb = hexToRgb(BIOMES[b].color), j = jitter[c];
      landD[i] = clamp(rgb[0] * j, 0, 255); landD[i + 1] = clamp(rgb[1] * j, 0, 255); landD[i + 2] = clamp(rgb[2] * j, 0, 255); landD[i + 3] = 255;
      oceanD[i + 3] = 0;
    } else {
      b = classifyWater(t, coastal[c]);
      cap = BIOMES[b].cap * (b === 'shelf' ? 1.28 : 1) * RES_SCALE;
      cellBiome[c] = b;
      capNow[c] = cap;
      const rgb = hexToRgb(BIOMES[b].color), j = jitter[c];
      oceanD[i] = clamp(rgb[0] * j, 0, 255); oceanD[i + 1] = clamp(rgb[1] * j, 0, 255); oceanD[i + 2] = clamp(rgb[2] * j, 0, 255); oceanD[i + 3] = 255;
      landD[i + 3] = 0;
    }
    if (plant[c] > cap * 1.05) plant[c] = cap * 1.05;
    if (algae[c] > cap * 1.05) algae[c] = cap * 1.05;
  }
  oceanFieldCtx.putImageData(oceanFieldImg, 0, 0);
  landFieldCtx.putImageData(landFieldImg, 0, 0);
  state.terrainDirty = true;
  return true;
}

function buildTerrain() {
  updateClimateVisual(false);
  const t = terrainCtx;
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.imageSmoothingEnabled = true; t.imageSmoothingQuality = 'high';
  const bg = t.createLinearGradient(0, 0, 0, TH);
  bg.addColorStop(0, '#15495b'); bg.addColorStop(.5, '#0b3043'); bg.addColorStop(1, '#144456');
  t.fillStyle = bg; t.fillRect(0, 0, TW, TH);
  t.drawImage(oceanField, 0, 0, TW, TH);
  // continental shelf glow around land
  t.save(); t.lineJoin = 'round'; t.lineCap = 'round';
  t.strokeStyle = 'rgba(105,215,197,.09)'; t.lineWidth = 36; t.stroke(landPathT);
  t.strokeStyle = 'rgba(112,222,202,.13)'; t.lineWidth = 16; t.stroke(landPathT);
  t.restore();
  // land clipped to accurate coastlines
  t.save(); t.clip(landPathT, 'evenodd');
  t.drawImage(landField, 0, 0, TW, TH);
  t.globalAlpha = .5; t.globalCompositeOperation = 'soft-light';
  t.drawImage(reliefCanvas, 0, 0, TW, TH);
  t.restore();
  // lakes + coast line
  t.fillStyle = '#0f3d4e'; t.fill(lakePathT, 'evenodd');
  t.strokeStyle = 'rgba(168,220,210,.25)'; t.lineWidth = 1; t.stroke(lakePathT);
  t.strokeStyle = 'rgba(246,240,212,.5)'; t.lineWidth = 1.15; t.stroke(landPathT);
  state.terrainClimate = displayClimate();
  state.terrainDirty = false;
  state.bgDirty = true;
  state.lastTerrainBuild = state.realTime;
}

/* renderer base */
const canvas = $('world'), ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
let R = { x: 0, y: 0, w: 1200, h: 600, unit: 600 };

function computeMapRect() {
  const wrap = canvas.getBoundingClientRect();
  W = Math.max(1, wrap.width); H = Math.max(1, wrap.height);
  DPR = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  let unit;
  if (W < 760) unit = Math.min(W * .93, H * .96);
  else unit = Math.max(W / 2, H * .955);
  R = { x: (W - unit * 2) / 2, y: (H - unit) / 2, w: unit * 2, h: unit, unit };
  state.bgDirty = true;
}
function worldToScreen(wx, wy) { return [R.x + wx * R.w, R.y + wy * R.h]; }
function screenToWorld(px, py) { return [(px - R.x) / R.w, (py - R.y) / R.h]; }
function screenToCell(px, py) {
  const [wx, wy] = screenToWorld(px, py);
  if (wx < 0 || wx >= 1 || wy < 0 || wy >= 1) return -1;
  let cx = Math.floor(wx * GW); cx = clamp(cx, 0, GW - 1);
  const cy = clamp(Math.floor(wy * GH), 0, GH - 1);
  return cy * GW + cx;
}

/* ───────────────────────── species & genomes ───────────────────────── */
const GEN_A = ['Ael', 'Aur', 'Bore', 'Cry', 'Cor', 'Den', 'Ery', 'Fen', 'Gal', 'Hyl', 'Ith', 'Kor', 'Lum', 'Mor', 'Ner', 'Nym', 'Pel', 'Pyr', 'Rho', 'Syl', 'Thal', 'Tor', 'Vel', 'Vor', 'Xan', 'Yth', 'Zeph', 'Lyr', 'Myr', 'Oph', 'Sil', 'Tyr'];
const GEN_B = ['a', 'e', 'i', 'o', 'ae', 'ia', 'io', 'y', 'yra', 'ora', 'era', 'ys', 'ith', 'ath', 'oth'];
const GEN_C = ['', 'n', 's', 'x', 'ra', 'na', 'la', 'tha', 'ron', 'don', 'phor', 'mir'];
const EPITHETS = {
  pred: ['vorax', 'raptor', 'ferox', 'venator', 'dentata', 'sanguis'],
  cold: ['borealis', 'nivalis', 'frigida', 'glacialis'],
  hot: ['arida', 'australis', 'solaris', 'aestiva'],
  fast: ['velox', 'cursor', 'pernix', 'agilis'],
  big: ['grandis', 'robusta', 'major', 'titan'],
  armor: ['armata', 'spinosa', 'crassa', 'tecta'],
  small: ['minor', 'prima', 'viridis', 'communis', 'tenuis', 'gracilis']
};
const usedNames = new Set();
function speciesEpithet(g) {
  if (g.diet > .55) return pick(EPITHETS.pred);
  if (g.tempOpt < 6) return pick(EPITHETS.cold);
  if (g.tempOpt > 23) return pick(EPITHETS.hot);
  if (g.speed > 1.1) return pick(EPITHETS.fast);
  if (g.size > .85) return pick(EPITHETS.big);
  if (g.defense > .95) return pick(EPITHETS.armor);
  return pick(EPITHETS.small);
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function newSpeciesName(g) {
  for (let i = 0; i < 50; i++) {
    const genus = pick(GEN_A) + pick(GEN_B) + pick(GEN_C);
    const name = (genus.charAt(0).toUpperCase() + genus.slice(1)) + ' ' + speciesEpithet(g);
    if (!usedNames.has(name)) { usedNames.add(name); return name; }
  }
  const n = 'Novaspecies ' + (usedNames.size + 1); usedNames.add(n); return n;
}
function dietLabel(g, realm) {
  if (g.diet >= .55) return 'predator';
  if (g.diet >= .28) return 'omnivore';
  return realm === 'sea' ? 'filter feeder' : 'grazer';
}
function typeLabel(sp) { return (sp.realm === 'sea' ? 'Marine ' : 'Land ') + sp.dietType; }

function genomeDistance(a, b) {
  return Math.max(
    Math.abs(a.diet - b.diet) * .75,
    Math.abs(a.size - b.size) * .55,
    Math.abs(a.speed - b.speed) * .45,
    Math.abs(a.sense - b.sense) * .45,
    Math.abs(a.defense - b.defense) * .45,
    Math.abs(a.fertility - b.fertility) * .35,
    Math.abs(a.tempOpt - b.tempOpt) / 30 * .55
  );
}
function makeSpecies({ name, realm, color, genome, parent = null }) {
  const sp = {
    id: state.nextSpeciesId++, name, realm, color, genome: { ...genome }, parentId: parent ? parent.id : null,
    dietType: dietLabel(genome, realm), count: 0, peak: 0, uiCount: 0, bornAt: state.time, extinctAt: null,
    extinct: false, established: !parent, founder: !parent, isNew: !!parent, ancestorName: parent ? parent.name : null, speciationCount: 0, createdTick: state.tick
  };
  usedNames.add(name);
  state.species.push(sp);
  return sp;
}

/* ───────────────────────── agents ───────────────────────── */
let nextAgentId = 1;
function makeGenome(g) { return { size: g.size, speed: g.speed, diet: g.diet, sense: g.sense, fertility: g.fertility, defense: g.defense, tempOpt: g.tempOpt }; }
function mutateGenome(parent, boost = 1) {
  const g = makeGenome(parent);
  const big = Math.random() < .08 ? 2.2 : 1;
  const s = .052 * boost * big;
  g.size = clamp(g.size + randn() * s, .28, 1.72);
  g.speed = clamp(g.speed + randn() * s, .38, 1.85);
  g.diet = clamp(g.diet + randn() * s * .9, 0, 1);
  g.sense = clamp(g.sense + randn() * s, .4, 1.75);
  g.fertility = clamp(g.fertility + randn() * s * .8, .45, 1.65);
  g.defense = clamp(g.defense + randn() * s, .3, 1.7);
  g.tempOpt = clamp(g.tempOpt + randn() * s * 13, -12, 32);
  return g;
}
function randomSpot(realm, tempOpt, nearX = null, nearY = null, radius = 0) {
  if (nearX !== null) {
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * TAU, r = radius * Math.sqrt(Math.random());
      const nx = wrap01(nearX + Math.cos(ang) * r * .5), ny = clamp(nearY + Math.sin(ang) * r, .06, .94);
      if (validSpot(nx, ny, realm)) return [nx, ny];
    }
    return [nearX, nearY];
  }
  let fallback = null;
  for (let i = 0; i < 900; i++) {
    const x = Math.random(), y = .075 + Math.random() * .85;
    const c = cellAt(x, y);
    if (isLand[c] !== (realm === 'land' ? 1 : 0)) continue;
    if (!fallback) fallback = [x, y];
    if (Math.abs(baseTemp[c] - tempOpt) < 8) return [x, y];
  }
  if (fallback) return fallback;
  for (let i = 0; i < 900; i++) {
    const x = Math.random(), y = .1 + Math.random() * .8;
    const c = cellAt(x, y);
    if (isLand[c] === (realm === 'land' ? 1 : 0)) return [x, y];
  }
  return [.5, .5];
}
function createAgent(sp, x, y, genome, opts = {}) {
  const g = genome;
  const maxE = 1 + .38 * g.size;
  const a = {
    id: nextAgentId++, sp, realm: sp.realm, x: wrap01(x), y: clamp(y, .058, .942), dir: Math.random() * TAU,
    g, maxE, energy: opts.energy ?? (.62 + Math.random() * .1),
    age: opts.age ?? 0, life: opts.life ?? Math.round(1350 + Math.random() * 850 + 650 * (1 - Math.min(.9, g.size * .5))),
    mature: Math.round(140 + 80 * g.size), reproCd: opts.reproCd ?? 40, huntCd: 0, forageDir: 0, forageFor: 0,
    chaseDir: 0, chaseFor: 0, phase: Math.random() * TAU, dead: false
  };
  if (opts.age) a.age = Math.min(opts.age, a.life * .7);
  return a;
}
function placeFounders(sp, n) {
  const realmLand = sp.realm === 'land' ? 1 : 0;
  let candidates = [];
  for (const tol of [8, 12, 18]) {
    candidates = [];
    for (let cy = 2; cy < GH - 2; cy++) for (let cx = 0; cx < GW; cx++) {
      const c = cy * GW + cx;
      if (isLand[c] !== realmLand) continue;
      if (realmLand && capNow[c] < .2 * RES_SCALE) continue;
      if (Math.abs(baseTemp[c] - sp.genome.tempOpt) > tol) continue;
      candidates.push({ x: (cx + .5) / GW, y: (cy + .5) / GH, bin: Math.floor(cx / GW * 12) });
    }
    if (candidates.length >= n) break;
  }
  if (!candidates.length) candidates = [{ x: .5, y: .5, bin: 0 }];
  const byBin = Array.from({ length: 12 }, () => []);
  for (const q of candidates) byBin[q.bin].push(q);
  for (let i = 0; i < n; i++) {
    let q = null;
    for (let t = 0; t < 5 && !q; t++) {
      const bin = (i + t * 5 + Math.floor(i / 12)) % 12;
      if (byBin[bin].length) q = byBin[bin][Math.floor(Math.random() * byBin[bin].length)];
    }
    if (!q) q = pick(candidates);
    const x = wrap01(q.x + (Math.random() - .5) * .012), y = clamp(q.y + (Math.random() - .5) * .024, .06, .94);
    const a = createAgent(sp, x, y, makeGenome(sp.genome), {
      age: Math.floor(Math.random() * 1100), reproCd: 30 + Math.floor(Math.random() * 240), energy: .58 + Math.random() * .22
    });
    a.age = Math.min(a.age, a.life * .55);
    state.agents.push(a); sp.count++;
  }
  sp.peak = Math.max(sp.peak, sp.count);
  sp.uiCount = sp.count;
}
function killAgent(a, cause) {
  if (a.dead) return;
  a.dead = true;
  a.sp.count = Math.max(0, a.sp.count - 1);
  a.sp.deaths = (a.sp.deaths || 0) + 1;
  a.sp.deathBy = a.sp.deathBy || {}; a.sp.deathBy[cause] = (a.sp.deathBy[cause] || 0) + 1;
  state.deaths[cause] = (state.deaths[cause] || 0) + 1;
  if (state.hoverAgent === a) state.hoverAgent = null;
}

const FOUNDERS = [
  { name: 'Luma filum', realm: 'sea', color: '#4fd8d2', count: 58, g: { size: .55, speed: 1.02, diet: .04, sense: .85, fertility: 1.05, defense: .66, tempOpt: 14 } },
  { name: 'Nerithis velox', realm: 'sea', color: '#ff7e8a', count: 24, g: { size: .92, speed: 1.38, diet: .94, sense: 1.25, fertility: .84, defense: .8, tempOpt: 13 } },
  { name: 'Thalassa minor', realm: 'sea', color: '#c9a4ff', count: 26, g: { size: .68, speed: .74, diet: .37, sense: .95, fertility: 1.0, defense: .83, tempOpt: 22 } },
  { name: 'Thallos prima', realm: 'land', color: '#a9d65f', count: 56, g: { size: .62, speed: .84, diet: .03, sense: .84, fertility: 1.08, defense: .7, tempOpt: 17 } },
  { name: 'Aurelia fulva', realm: 'land', color: '#f4bb55', count: 34, g: { size: .44, speed: 1.12, diet: .1, sense: .95, fertility: 1.0, defense: .57, tempOpt: 24 } },
  { name: 'Cryonix nivalis', realm: 'land', color: '#bfe6ee', count: 28, g: { size: .57, speed: .77, diet: .02, sense: .86, fertility: 1.05, defense: .86, tempOpt: 3 } },
  { name: 'Vesper pyronyx', realm: 'land', color: '#ff8b4d', count: 20, g: { size: .95, speed: 1.25, diet: .93, sense: 1.22, fertility: .84, defense: .87, tempOpt: 18 } }
];
const SEED_POOL = [
  { name: 'Sylva lucerna', realm: 'land', color: '#9be36b', count: 18, g: { size: .5, speed: .95, diet: .04, sense: .9, fertility: 1.12, defense: .66, tempOpt: 19 } },
  { name: 'Thalassia alba', realm: 'sea', color: '#6fe8e0', count: 18, g: { size: .52, speed: 1.0, diet: .06, sense: .92, fertility: 1.08, defense: .65, tempOpt: 16 } },
  { name: 'Pyronyx vividus', realm: 'land', color: '#ffa45c', count: 14, g: { size: .86, speed: 1.2, diet: .9, sense: 1.18, fertility: .86, defense: .8, tempOpt: 20 } },
  { name: 'Cryonis alpina', realm: 'land', color: '#d8f1f5', count: 18, g: { size: .55, speed: .86, diet: .03, sense: .9, fertility: 1.05, defense: .88, tempOpt: 6 } },
  { name: 'Aeria noctis', realm: 'sea', color: '#b8a0ff', count: 16, g: { size: .66, speed: .8, diet: .34, sense: 1.0, fertility: 1.0, defense: .84, tempOpt: 20 } },
  { name: 'Xerosa spinosa', realm: 'land', color: '#f6cd74', count: 17, g: { size: .48, speed: 1.04, diet: .07, sense: 1.0, fertility: 1.03, defense: .9, tempOpt: 26 } }
];

/* ───────────────────────── spatial helpers ───────────────────────── */
function wrap01(x) { return x - Math.floor(x); }
function cellAt(x, y) {
  const cx = clamp(Math.floor(wrap01(x) * GW), 0, GW - 1);
  const cy = clamp(Math.floor(clamp(y, 0, .9999) * GH), 0, GH - 1);
  return cy * GW + cx;
}
function validSpot(x, y, realm) {
  x = wrap01(x);
  if (y < .055 || y > .945) return false;
  const c = cellAt(x, y);
  return isLand[c] === (realm === 'land' ? 1 : 0);
}
const BX = 24, BY = 12;
const buckets = new Array(BX * BY * 2).fill(null);
const bucketCount = new Int16Array(BX * BY * 2);
function buildBuckets() {
  for (let i = 0; i < buckets.length; i++) buckets[i] = null;
  bucketCount.fill(0);
  for (const a of state.agents) {
    if (a.dead) continue;
    const bx = clamp(Math.floor(wrap01(a.x) * BX), 0, BX - 1), by = clamp(Math.floor(a.y * BY), 0, BY - 1);
    const k = (by * BX + bx) * 2 + (a.realm === 'sea' ? 1 : 0);
    (buckets[k] || (buckets[k] = [])).push(a);
    bucketCount[k]++;
  }
}
function localDensity(a) {
  const bx = clamp(Math.floor(wrap01(a.x) * BX), 0, BX - 1), by = clamp(Math.floor(a.y * BY), 0, BY - 1);
  const rIdx = a.realm === 'sea' ? 1 : 0;
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const ny = by + dy; if (ny < 0 || ny >= BY) continue;
    for (let dx = -1; dx <= 1; dx++) n += bucketCount[(ny * BX + (bx + dx + BX) % BX) * 2 + rIdx];
  }
  return n;
}
function findPrey(a, range) {
  const bx = clamp(Math.floor(wrap01(a.x) * BX), 0, BX - 1), by = clamp(Math.floor(a.y * BY), 0, BY - 1);
  const rad = Math.min(2, Math.ceil(range * BY));
  const rIdx = a.realm === 'sea' ? 1 : 0;
  let best = null, bestD = range * range;
  for (let dy = -rad; dy <= rad; dy++) {
    const ny = by + dy; if (ny < 0 || ny >= BY) continue;
    for (let dx = -rad; dx <= rad; dx++) {
      const nx = (bx + dx + BX) % BX;
      const arr = buckets[(ny * BX + nx) * 2 + rIdx];
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        if (p.dead || p === a || p.sp === a.sp) continue;
        if (p.g.size > a.g.size * 1.05) continue;
        const ddx = wrapDelta(p.x - a.x) * 2, ddy = p.y - a.y;
        const d = ddx * ddx + ddy * ddy;
        if (d < bestD && d > 1e-8) { bestD = d; best = p; }
      }
    }
  }
  return best ? { prey: best, dist: Math.sqrt(bestD) } : null;
}
function angDiff(target, current) {
  let d = (target - current) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
}
function nextFoodDir(a) {
  const resArr = a.realm === 'land' ? plant : algae;
  const cur = resArr[cellAt(a.x, a.y)];
  let best = cur * 1.12 + .012, bestDir = null;
  for (let i = 0; i < 8; i++) {
    const ang = i * Math.PI / 4 + .2;
    const nx = wrap01(a.x + Math.cos(ang) * .028 * .5), ny = clamp(a.y + Math.sin(ang) * .028, .06, .94);
    if (!validSpot(nx, ny, a.realm)) continue;
    const r = resArr[cellAt(nx, ny)];
    if (r > best) { best = r; bestDir = ang; }
  }
  return bestDir;
}

/* ───────────────────────── deep time & chronicle ───────────────────────── */
const PERIODS = [
  { lo: 358.9, period: 'Devonian', kicker: 'PALEOZOIC · DEVONIAN', title: 'Age of Fishes', blurb: 'Armoured fish rule the seas; the first forests take root.', color: '#56af99' },
  { lo: 298.9, period: 'Carboniferous', kicker: 'PALEOZOIC · CARBONIFEROUS', title: 'Age of Forests', blurb: 'Vast coal forests raise oxygen — and giant arthropods.', color: '#56af99' },
  { lo: 252.17, period: 'Permian', kicker: 'PALEOZOIC · PERMIAN', title: 'Age of Synapsids', blurb: 'One supercontinent. Life thrives, then faces its greatest test.', color: '#56af99' },
  { lo: 201.4, period: 'Triassic', kicker: 'MESOZOIC · TRIASSIC', title: 'Age of Recovery', blurb: 'After the Great Dying, life rebuilds against a hothouse world.', color: '#e0b16d' },
  { lo: 145, period: 'Jurassic', kicker: 'MESOZOIC · JURASSIC', title: 'Age of Giants', blurb: 'Dinosaurs and cycads flourish across a warm, humid planet.', color: '#e0b16d' },
  { lo: 66, period: 'Cretaceous', kicker: 'MESOZOIC · CRETACEOUS', title: 'Age of Flowers', blurb: 'Flowering plants spread; birds take to the skies.', color: '#e0b16d' },
  { lo: 23.03, period: 'Paleogene', kicker: 'CENOZOIC · PALEOGENE', title: 'Age of Mammals', blurb: 'With the giants gone, mammals inherit the Earth.', color: '#a9d77d' },
  { lo: 2.58, period: 'Neogene', kicker: 'CENOZOIC · NEOGENE', title: 'Age of Grasslands', blurb: 'Open plains favor swift grazers and hardy herbs.', color: '#a9d77d' },
  { lo: 0, period: 'Quaternary', kicker: 'CENOZOIC · QUATERNARY', title: 'Age of Humans', blurb: 'Ice ages pulse. A restless species reshapes the planet.', color: '#a9d77d' }
];
const FUTURE_PERIOD = { lo: -1e9, period: 'Unwritten', kicker: 'FUTURE BIOSPHERE', title: 'Age of Possibility', blurb: 'Humanity has passed. Life keeps evolving, unscripted.', color: '#c4a4ff' };
function periodFor(t) {
  if (t <= 0) return { ...FUTURE_PERIOD, key: 'future' };
  for (const p of PERIODS) {
    if (t > p.lo) return { ...p, key: p.kicker + '|' + p.period };
  }
  return { ...PERIODS[0], key: 'cambrian' };
}
function shortTime(t) {
  if (t > 0) return Math.max(1, Math.round(t)) + ' Ma';
  return Math.abs(t) < .5 ? 'Present' : '+' + Math.abs(t).toFixed(1) + ' Myr';
}
function longTime(t) {
  if (t > 0) return Math.round(t) + ' million years ago';
  return Math.abs(t) < .25 ? 'Present day' : '+' + Math.abs(t).toFixed(1) + ' million years ahead';
}
function addEvent(text, kind = '') {
  state.events.unshift({ text, kind, stamp: shortTime(state.time) });
  if (state.events.length > 26) state.events.length = 26;
  state.logVersion = (state.logVersion || 0) + 1;
}
function checkPeriod() {
  const p = periodFor(state.time);
  if (p.key === state.lastPeriod) return;
  const first = !state.lastPeriod;
  state.lastPeriod = p.key;
  state.period = p;
  addEvent(first ? `${p.period} period — ${p.title}.` : `Entering the ${p.period} — ${p.title}.`, first ? 'gold' : 'gold');
  showBanner(p, first);
  state.uiDirty = true;
}

/* ───────────────────────── ecology ───────────────────────── */
const SPEC_THRESH = .088;
const RES_SCALE = .5, LAND_CAP = 2.0;
const K_GROWTH = .00068, K_SEED = .00013, K_CONSUME = .92;

function updateResources() {
  for (let c = 0; c < NC; c++) {
    const cap = capNow[c];
    if (cap < .006 * RES_SCALE) continue;
    if (isLand[c]) {
      let v = plant[c];
      const room = 1 - v / cap;
      if (room > 0) { v += v * K_GROWTH * room + K_SEED * cap * room; plant[c] = v > cap ? cap : v; }
    } else {
      let v = algae[c];
      const room = 1 - v / cap;
      if (room > 0) { v += v * K_GROWTH * room + K_SEED * cap * room; algae[c] = v > cap ? cap : v; }
    }
  }
}
function activeSpecies() { return state.species.filter(s => !s.extinct && s.established); }
function countActiveSpecies() { let n = 0; for (const s of state.species) if (!s.extinct && s.established) n++; return n; }
function countPopulatedSpecies() { let n = 0; for (const s of state.species) if (!s.extinct && s.count > 0) n++; return n; }
function countPendingSpecies() { let n = 0; for (const s of state.species) if (!s.extinct && !s.established && s.count > 0) n++; return n; }
function livingAncestor(sp) {
  let p = sp.parentId ? state.species.find(s => s.id === sp.parentId) : null;
  let guard = 0;
  while (p && guard++ < 30) {
    if (!p.extinct && p.established) return p;
    p = p.parentId ? state.species.find(s => s.id === p.parentId) : null;
  }
  return null;
}

function updateCentroids() {
  const sums = new Map();
  for (const sp of state.species) {
    if (sp.extinct) continue;
    sums.set(sp, { n: 0, size: 0, speed: 0, diet: 0, sense: 0, fertility: 0, defense: 0, tempOpt: 0 });
  }
  for (const a of state.agents) {
    const s = sums.get(a.sp); if (!s) continue;
    s.n++; s.size += a.g.size; s.speed += a.g.speed; s.diet += a.g.diet; s.sense += a.g.sense;
    s.fertility += a.g.fertility; s.defense += a.g.defense; s.tempOpt += a.g.tempOpt;
  }
  for (const [sp, s] of sums) {
    if (!s.n) continue;
    const k = .09;
    const oldType = sp.dietType;
    for (const key of ['size', 'speed', 'diet', 'sense', 'fertility', 'defense', 'tempOpt'])
      sp.genome[key] = lerp(sp.genome[key], s[key] / s.n, k);
    sp.dietType = dietLabel(sp.genome, sp.realm);
    if (sp.dietType !== oldType) state.uiDirty = true;
  }
}

function branchSpecies(parent, g, x, y) {
  const color = shiftColor(parent.color, (Math.random() < .5 ? -1 : 1) * (16 + Math.random() * 28), (Math.random() - .5) * .06, (Math.random() - .5) * .05);
  const sp = makeSpecies({ name: newSpeciesName(g), realm: parent.realm, color, genome: g, parent });
  sp.established = false; sp.isNew = true;
  sp.speciationCount = (parent.speciationCount || 0) + 1;
  return sp;
}
function absorbSpecies(sp, anc) {
  for (const a of state.agents) if (a.sp === sp && !a.dead) { a.sp = anc; anc.count++; }
  sp.count = 0; sp.extinct = true; sp.extinctAt = state.time; sp.merged = true;
  state.uiDirty = true;
}
function establishSpecies(sp, x, y) {
  if (sp.established) return;
  if (countActiveSpecies() >= MAX_SPECIES) {
    const anc = livingAncestor(sp);
    if (anc) { absorbSpecies(sp, anc); return; }
  }
  sp.established = true; sp.bornAt = state.time; sp.peak = sp.count;
  addEvent(`${sp.name} establishes — a new ${typeLabel(sp)} branches from ${sp.ancestorName}.`, 'gold');
  pushFx('speciation', x, y, sp.color, 1.0);
  if (state.realTime > (state.nextSpecToast || 0)) {
    state.nextSpecToast = state.realTime + 2.6;
    showToast('New species', `${sp.name} · ${typeLabel(sp)}`, sp.color);
  }
  state.uiDirty = true;
}

function simTick() {
  state.tick++;
  state.time -= MYR_PER_TICK;
  state.orbit = Math.sin(state.simSeconds * .014 + .4) * .55;
  state.climateNow += (state.climateTarget - state.climateNow) * .027;
  if (state.impact > 0) state.impact = Math.max(0, state.impact - .00125);
  if (state.radiation > 0) state.radiation = Math.max(0, state.radiation - .0027);
  state.globalTemp = BASE_TEMP + displayClimate();

  checkPeriod();
  updateResources();
  if (state.tick % 15 === 0) updateClimateVisual(false);
  if (state.tick % 45 === 0) updateCentroids();

  buildBuckets();
  const agents = state.agents;
  const births = [];
  let crowdSum = 0, crowdN = 0;

  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (a.dead) continue;
    const g = a.g;
    const crowd = Math.max(clamp((localDensity(a) - 8) / 24, 0, 1.5), clamp((agents.length - 420) / 130, 0, 1.2));
    crowdSum += crowd; crowdN++;
    if (a.reproCd > 0) a.reproCd--;
    if (a.huntCd > 0) a.huntCd--;
    if (a.forageFor > 0) a.forageFor--;
    if (a.chaseFor > 0) a.chaseFor--;
    a.age++;

    const c0 = cellAt(a.x, a.y);
    const hot = cellTemp[c0] - g.tempOpt;
    const stress = clamp((Math.abs(hot) - 6) / 18, 0, 1.5);
    // basal metabolism + temperature stress
    a.energy -= (.00092 + .00054 * g.size + .00070 * g.speed * g.speed * g.size) * (1 + 1.7 * stress) * (1 + 1.25 * crowd) * (a.realm === 'sea' ? .9 : 1);

    // grazing / filter feeding
    const herbFactor = clamp(1 - g.diet * 1.9, 0, 1);
    if (herbFactor > .02) {
      const arr = isLand[c0] ? plant : algae;
      const res = arr[c0];
      const need = (a.maxE - a.energy) / K_CONSUME;
      if (res > .006 && need > 0) {
        const bite = Math.min(res, need, .019 * (.55 + .65 * g.size) * herbFactor);
        arr[c0] = res - bite;
        a.energy = Math.min(a.maxE, a.energy + bite * K_CONSUME);
      }
    }
    if (herbFactor > .25 && a.forageFor <= 0 && ((state.tick + a.id) % 10 === 0)) {
      const fd = nextFoodDir(a);
      if (fd !== null) { a.forageDir = fd; a.forageFor = 12; }
    }

    // hunting
    if (g.diet > .3 && (g.diet >= .55 ? a.energy < a.maxE * .96 : a.energy < a.maxE * .45)) {
      const range = .016 + .03 * g.sense;
      const found = findPrey(a, range);
      if (found) {
        const prey = found.prey, pg = prey.g;
        a.chaseDir = Math.atan2(prey.y - a.y, wrapDelta(prey.x - a.x) * 2);
        a.chaseFor = 12;
        if (found.dist < .0075 + .0055 * g.size && a.huntCd <= 0) {
          const chance = clamp(.26 + .3 * (g.speed - pg.speed) + .2 * (g.size - pg.size) - .22 * (pg.defense - .65) + .2 * (g.diet - .5), .04, .93);
          if (Math.random() < chance) {
            const skill = .12 + .88 * clamp((g.diet - .3) / .6, 0, 1);
            const gain = (.26 + .34 * pg.size + .24 * prey.energy) * (.7 + .35 * Math.min(1.5, g.size)) * skill;
            a.energy = Math.min(a.maxE, a.energy + gain);
            killAgent(prey, 'hunted');
            a.sp.kills = (a.sp.kills || 0) + 1;
            a.huntCd = 18;
          } else a.huntCd = 18;
        }
      }
    }

    // steering: wander + forage/chase + climate migration
    let vx = Math.cos(a.dir) * .45, vy = Math.sin(a.dir) * .45;
    if (a.chaseFor > 0) { vx += Math.cos(a.chaseDir) * 1.15; vy += Math.sin(a.chaseDir) * 1.15; }
    if (a.forageFor > 0) { vx += Math.cos(a.forageDir) * .7; vy += Math.sin(a.forageDir) * .7; }
    if (Math.abs(hot) > 5.5) {
      const poleward = a.y < .5 ? -1 : 1;
      const ty = hot > 0 ? poleward : -poleward;
      vy += ty * clamp((Math.abs(hot) - 5.5) / 13, 0, 1.15) * .85;
    }
    if (a.y < .085) vy += .55; else if (a.y > .915) vy -= .55;
    const desired = Math.atan2(vy, vx);
    a.dir += clamp(angDiff(desired, a.dir), -.34, .34) + (Math.random() - .5) * .07;

    const step = .00062 * g.speed * (a.realm === 'sea' ? 1.04 : .95);
    const nx = wrap01(a.x + Math.cos(a.dir) * step * .5);
    const ny = clamp(a.y + Math.sin(a.dir) * step, .058, .942);
    if (validSpot(nx, ny, a.realm)) { a.x = nx; a.y = ny; }
    else if (validSpot(nx, a.y, a.realm)) { a.x = nx; a.dir = Math.PI - a.dir; }
    else if (validSpot(a.x, ny, a.realm)) { a.y = ny; a.dir = -a.dir; }
    else a.dir += 2.1 + Math.random();

    // life & death
    if (a.energy <= 0) { killAgent(a, 'starved'); continue; }
    if (a.age > a.life) { killAgent(a, 'aged'); continue; }

    // reproduction & speciation
    const threshold = .82 + .12 * g.size + .2 * crowd;
    if (a.energy > threshold && a.age >= a.mature && a.reproCd <= 0 && agents.length + births.length < MAX_POP) {
      const boost = 1 + 2.4 * state.radiation;
      const childG = mutateGenome(g, boost);
      a.energy -= .4;
      a.reproCd = Math.round((330 + Math.random() * 130) / g.fertility);
      let sp = a.sp;
      if (countActiveSpecies() < MAX_SPECIES && countPendingSpecies() < 4 && genomeDistance(childG, sp.genome) > SPEC_THRESH) sp = branchSpecies(sp, childG, a.x, a.y);
      const [sx, sy] = randomSpot(a.realm, childG.tempOpt, a.x, a.y, .014);
      const child = createAgent(sp, sx, sy, childG, { energy: .5 + Math.random() * .09 });
      births.push(child);
      sp.count++;
      sp.births = (sp.births || 0) + 1;
      if (sp.count > sp.peak) sp.peak = sp.count;
      if (!sp.established && sp.count >= ESTABLISH_MIN) establishSpecies(sp, sx, sy);
      state.generation++;
    }
  }

  state.crowdAvg = crowdN ? crowdSum / crowdN : 0;
  state.agents = agents.filter(a => !a.dead).concat(births);

  // incipient lineages that fail to take hold are reabsorbed by their ancestors
  for (const sp of state.species) {
    if (sp.extinct || sp.established || sp.count <= 0) continue;
    if (state.tick - sp.createdTick > 420 && sp.count < ESTABLISH_MIN) {
      const anc = livingAncestor(sp);
      if (anc) absorbSpecies(sp, anc);
      else establishSpecies(sp, .5, .5);
    }
  }
  // extinctions
  for (const sp of state.species) {
    if (!sp.extinct && sp.count <= 0) {
      sp.extinct = true;
      sp.extinctAt = state.time;
      if (sp.established) {
        addEvent(`${sp.name} vanishes from the Earth after ${Math.max(1, Math.round((sp.bornAt - state.time) / 6))} million years.`, 'coral');
        if (state.selectedSpecies === sp) state.selectedSpecies = null;
        state.uiDirty = true;
      }
    }
  }
  if (!state.selectedSpecies || state.selectedSpecies.extinct) {
    const alive = activeSpecies();
    if (alive.length) state.selectedSpecies = alive.slice().sort((a, b) => b.count - a.count)[0];
  }
}

/* ───────────────────────── interventions ───────────────────────── */
function triggerMeteor() {
  if (state.cooldown.meteor > 0) return;
  state.cooldown.meteor = 12;
  state.impact = 1;
  state.meteor = { x: .67, y: .32, t: 0 };

  for (const a of state.agents) {
    if (a.dead) continue;
    if (Math.random() < .32 + .13 * a.g.size) killAgent(a, 'impact');
  }
  for (let c = 0; c < NC; c++) {
    if (isLand[c]) plant[c] *= .52; else algae[c] *= .6;
  }
  state.agents = state.agents.filter(a => !a.dead);
  addEvent('A meteor strikes. Dust veils the sun and a long impact winter begins.', 'coral');
  showToast('Meteor impact', 'Dust veils the sun — only the hardy endure', '#ff9071');
  shakeMap();
  state.terrainDirty = true;
  fxBurst(.67, .32, '#ffb16e');
}
function triggerMutation() {
  if (state.cooldown.mutate > 0) return;
  state.cooldown.mutate = 9;
  state.radiation = 1;
  addEvent('Cosmic radiation spikes. Mutation rates surge across every lineage.', 'violet');
  showToast('Mutation surge', 'Evolution is about to get strange', '#c4a4ff');
  for (let i = 0; i < 5; i++) {
    const a = pick(state.agents); if (a) pushFx('spark', a.x, a.y, '#c4a4ff', .8);
  }
}
function triggerSeed() {
  if (state.cooldown.seed > 0) return;
  state.cooldown.seed = 7;
  const aliveNames = new Set(activeSpecies().map(s => s.name));
  let tpl = SEED_POOL.find(t => !aliveNames.has(t.name)) || pick(SEED_POOL);
  const fresh = aliveNames.has(tpl.name);
  const name = fresh ? newSpeciesName(tpl.g) : tpl.name;
  const color = fresh ? shiftColor(tpl.color, 25) : tpl.color;
  const sp = makeSpecies({ name, realm: tpl.realm, color, genome: tpl.g });
  placeFounders(sp, tpl.count);
  const sample = state.agents.filter(a => a.sp === sp).sort((a, b) => (a.y < .5 ? -1 : 1))[0];
  if (sample) pushFx('arrival', sample.x, sample.y, sp.color, 1.2);
  addEvent(`${sp.name} enters the world — a new ${typeLabel(sp)}.`, 'violet');
  showToast('New life seeded', `${sp.name} · ${typeLabel(sp)}`, sp.color);
  state.uiDirty = true;
}

/* ───────────────────────── dynamic rendering ───────────────────────── */
let cloudCanvas = null;
function buildClouds() {
  cloudCanvas = document.createElement('canvas'); cloudCanvas.width = 900; cloudCanvas.height = 450;
  const c = cloudCanvas.getContext('2d');
  const puffs = [];
  for (let i = 0; i < 46; i++) puffs.push({ x: Math.random() * 900, y: Math.random() * 450, r: 26 + Math.random() * 95, e: .18 + Math.random() * .36 });
  for (const p of puffs) {
    for (const off of [-900, 0, 900]) {
      if (p.x + off + p.r < 0 || p.x + off - p.r > 900) continue;
      c.save(); c.translate(p.x + off, p.y); c.scale(1, p.e);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, p.r);
      g.addColorStop(0, 'rgba(240,250,244,.16)'); g.addColorStop(.45, 'rgba(240,250,244,.07)'); g.addColorStop(1, 'rgba(240,250,244,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, p.r, 0, TAU); c.fill(); c.restore();
    }
  }
}

function updateResourceVisual() {
  const d = resourceImg.data;
  for (let c = 0; c < NC; c++) {
    const i = c * 4, cap = capNow[c];
    if (cap < .008 * RES_SCALE) { d[i + 3] = 0; continue; }
    if (isLand[c]) {
      const r = clamp(plant[c] / cap, 0, 1);
      d[i] = 176; d[i + 1] = 227; d[i + 2] = 108; d[i + 3] = r * r * 72;
    } else {
      const r = clamp(algae[c] / cap, 0, 1);
      d[i] = 92; d[i + 1] = 226; d[i + 2] = 205; d[i + 3] = r * r * 56;
    }
  }
  resourceCtx.putImageData(resourceImg, 0, 0);
}

function ensureSpeciesColors(sp) {
  if (!sp._dark) { sp._dark = shade(sp.color, .58); sp._rgb = hexToRgb(sp.color); }
}

function pushFx(type, x, y, color, strength = 1) {
  if (state.fx.length > 40) state.fx.shift();
  state.fx.push({ type, x: wrap01(x), y, color, strength, age: 0, life: type === 'spark' ? 1.3 : 2.4, seed: Math.random() * 100 });
}
function fxBurst(x, y, color) {
  for (let i = 0; i < 7; i++) pushFx('spark', wrap01(x + (Math.random() - .5) * .08), y + (Math.random() - .5) * .1, color, .9);
  pushFx('impact', x, y, color, 1.5);
}

const spriteCache = new Map();
function getAgentSprite(sp) {
  let cv = spriteCache.get(sp.id);
  if (cv) return cv;
  ensureSpeciesColors(sp);
  cv = document.createElement('canvas'); cv.width = 96; cv.height = 96;
  const c = cv.getContext('2d'); c.translate(48, 48);
  const r = 22;
  if (sp.realm === 'sea') {
    c.fillStyle = sp._dark;
    c.beginPath(); c.moveTo(-r * .68, 0); c.lineTo(-r * 1.92, -r * .62); c.lineTo(-r * 1.5, r * .62); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-r * .25, -r * .45); c.lineTo(r * .04, -r * 1.16); c.lineTo(r * .42, -r * .42); c.closePath(); c.fill();
    c.fillStyle = sp.color;
    c.beginPath(); c.ellipse(0, 0, r * 1.16, r * .64, 0, 0, TAU); c.fill();
    c.lineWidth = 2.2; c.strokeStyle = 'rgba(2,14,19,.66)'; c.stroke();
    c.globalAlpha = .35; c.fillStyle = '#ffffff';
    c.beginPath(); c.ellipse(r * .12, -r * .22, r * .62, r * .15, -.08, 0, TAU); c.fill();
    c.globalAlpha = 1; c.fillStyle = '#06161d';
    c.beginPath(); c.arc(r * .62, -r * .1, 3.1, 0, TAU); c.fill();
  } else {
    const pred = sp.dietType === 'predator';
    c.strokeStyle = sp._dark; c.lineWidth = 4.2; c.lineCap = 'round';
    c.beginPath();
    for (const lx of [-.5, 0, .42]) {
      c.moveTo(r * lx, -r * .42); c.lineTo(r * (lx - .14), -r * .98);
      c.moveTo(r * lx, r * .42); c.lineTo(r * (lx + .14), r * .98);
    }
    c.stroke();
    c.fillStyle = sp._dark;
    c.beginPath(); c.moveTo(-r * .68, -r * .16); c.lineTo(-r * 1.42, 0); c.lineTo(-r * .68, r * .16); c.closePath(); c.fill();
    c.fillStyle = sp.color;
    c.beginPath(); c.ellipse(-r * .12, 0, r * .88, r * .62, 0, 0, TAU); c.fill();
    c.lineWidth = 2.2; c.strokeStyle = 'rgba(4,17,18,.6)'; c.stroke();
    c.beginPath(); c.arc(r * .7, 0, r * (pred ? .51 : .46), 0, TAU); c.fill(); c.stroke();
    c.globalAlpha = .3; c.fillStyle = '#ffffff';
    c.beginPath(); c.ellipse(-r * .14, -r * .24, r * .5, r * .14, -.1, 0, TAU); c.fill();
    c.globalAlpha = 1;
    c.strokeStyle = sp._dark; c.lineWidth = 3.4; c.beginPath();
    if (pred) {
      c.moveTo(r * .95, -r * .17); c.lineTo(r * 1.46, -r * .34);
      c.moveTo(r * .95, r * .17); c.lineTo(r * 1.46, r * .34);
    } else {
      c.moveTo(r * .88, -r * .2); c.lineTo(r * 1.36, -r * .6);
      c.moveTo(r * .88, r * .2); c.lineTo(r * 1.36, r * .6);
    }
    c.stroke();
    c.fillStyle = '#06161d'; c.beginPath(); c.arc(r * .88, -r * .15, 2.9, 0, TAU); c.fill();
  }
  spriteCache.set(sp.id, cv);
  return cv;
}

function drawAgent(a, isSelected, alpha, tReal, isHover) {
  const px = R.x + a.x * R.w, py = R.y + a.y * R.h;
  if (px < -28 || px > W + 28 || py < -28 || py > H + 28) return;
  const sp = a.sp;
  const k = clamp(R.unit / 720, .68, 1.34);
  const r = (2.15 + a.g.size * 2.4) * k;
  if (isSelected) {
    const pulse = r + 3.6 + Math.sin(tReal * 2.8 + a.phase) * 1.0;
    ctx.save(); ctx.globalAlpha = .62; ctx.strokeStyle = sp.color; ctx.lineWidth = 1.15;
    ctx.beginPath(); ctx.arc(px, py, pulse, 0, TAU); ctx.stroke(); ctx.restore();
  }
  const sprite = getAgentSprite(sp), size = r * 96 / 22;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(a.dir + Math.sin(tReal * 3.4 + a.phase) * .06);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
  ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
  ctx.restore();
  if (isHover) {
    const rr = r + 6.5;
    ctx.save(); ctx.translate(px, py);
    ctx.strokeStyle = 'rgba(255,248,228,.9)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { const a2 = i * Math.PI / 2 + Math.PI / 4; ctx.moveTo(Math.cos(a2) * (rr + 2), Math.sin(a2) * (rr + 2)); ctx.lineTo(Math.cos(a2) * (rr + 5.5), Math.sin(a2) * (rr + 5.5)); }
    ctx.stroke(); ctx.restore();
  }
}

function drawFx(dt, tReal) {
  for (let i = state.fx.length - 1; i >= 0; i--) {
    const f = state.fx[i];
    f.age += dt;
    const p = f.age / f.life;
    if (p >= 1) { state.fx.splice(i, 1); continue; }
    const px = R.x + wrap01(f.x) * R.w, py = R.y + f.y * R.h;
    const ease = 1 - Math.pow(1 - p, 3);
    ctx.save();
    if (f.type === 'speciation' || f.type === 'arrival' || f.type === 'impact') {
      const maxR = R.unit * (f.type === 'impact' ? .17 : .075) * f.strength;
      ctx.strokeStyle = f.color; ctx.globalAlpha = (1 - p) * .8; ctx.lineWidth = f.type === 'impact' ? 2 : 1.4;
      ctx.beginPath(); ctx.arc(px, py, 3 + ease * maxR, 0, TAU); ctx.stroke();
      ctx.globalAlpha = (1 - p) * .4; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(px, py, 2 + ease * maxR * .55, 0, TAU); ctx.stroke();
      if (f.type === 'speciation') {
        ctx.fillStyle = f.color; ctx.globalAlpha = Math.max(0, 1 - p * 1.8) * .9;
        for (let k = 0; k < 6; k++) {
          const a = k * TAU / 6 + f.seed, d0 = ease * maxR * .8, d1 = d0 + 4 * (1 - p);
          ctx.beginPath(); ctx.arc(px + Math.cos(a) * d1, py + Math.sin(a) * d1, 1.35, 0, TAU); ctx.fill();
        }
      }
    } else if (f.type === 'spark') {
      ctx.strokeStyle = f.color; ctx.globalAlpha = (1 - p) * .85; ctx.lineWidth = 1.2;
      const d = ease * R.unit * .045 * f.strength;
      for (let k = 0; k < 4; k++) {
        const a = k * TAU / 4 + f.seed;
        ctx.beginPath(); ctx.moveTo(px + Math.cos(a) * d, py + Math.sin(a) * d); ctx.lineTo(px + Math.cos(a) * (d + 5 * (1 - p)), py + Math.sin(a) * (d + 5 * (1 - p))); ctx.stroke();
      }
    } else if (f.type === 'birth') {
      ctx.strokeStyle = f.color; ctx.globalAlpha = (1 - p) * .45; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(px, py, 2 + ease * R.unit * .018, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawMeteor(dt) {
  const m = state.meteor;
  if (!m) { $('flash').style.opacity = 0; return; }
  m.t += dt;
  const tx = R.x + m.x * R.w, ty = R.y + m.y * R.h;
  const t = m.t;
  if (t < .58) {
    const p = t / .58, e = p * p;
    const sx = tx - R.w * .2, sy = ty - R.h * .42;
    const hx = lerp(sx, tx, e), hy = lerp(sy, ty, e);
    const tailX = lerp(sx, tx, Math.max(0, e - .24)), tailY = lerp(sy, ty, Math.max(0, e - .24));
    const grad = ctx.createLinearGradient(tailX, tailY, hx, hy);
    grad.addColorStop(0, 'rgba(255,150,70,0)'); grad.addColorStop(.65, 'rgba(255,170,96,.85)'); grad.addColorStop(1, 'rgba(255,248,225,1)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    ctx.strokeStyle = grad; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.globalAlpha = .35; ctx.lineWidth = 11; ctx.stroke();
    const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, 26);
    glow.addColorStop(0, 'rgba(255,242,208,.95)'); glow.addColorStop(.35, 'rgba(255,177,102,.5)'); glow.addColorStop(1, 'rgba(255,130,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(hx, hy, 26, 0, TAU); ctx.fill();
    ctx.restore();
  } else {
    const p = clamp((t - .58) / 2.1, 0, 1);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(tx, ty, 0, tx, ty, R.unit * (.18 + .25 * p));
    glow.addColorStop(0, `rgba(255,229,180,${(1 - p) * .9})`);
    glow.addColorStop(.3, `rgba(255,160,90,${(1 - p) * .5})`);
    glow.addColorStop(1, 'rgba(255,140,70,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(tx, ty, R.unit * (.18 + .25 * p), 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(255,213,158,${(1 - p) * .7})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(tx, ty, R.unit * p * .36, 0, TAU); ctx.stroke();
    ctx.strokeStyle = `rgba(255,235,205,${(1 - p) * .4})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(tx, ty, R.unit * p * .24, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  $('flash').style.opacity = t > .48 ? Math.max(0, (1 - (t - .48) / .8)) * .8 : 0;
  if (t > 3.1) { state.meteor = null; $('flash').style.opacity = 0; }
}

let resourceClock = 1e9, bgTime = 0;
function drawScene(dtReal, tReal) {
  if (state.terrainDirty && tReal - state.lastTerrainBuild > .22) buildTerrain();
  resourceClock += dtReal;
  if (resourceClock > .3 || state.bgDirty || !state.bgReady) {
    resourceClock = 0; bgTime = tReal;
    updateResourceVisual();
    renderBackground(tReal);
    state.bgReady = true;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(bgCanvas, 0, 0);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';

  ctx.save();
  if (state.meteor && state.meteor.t < .6) {
    const sh = (1 - state.meteor.t / .6) * 3.2;
    ctx.translate((Math.random() - .5) * sh, (Math.random() - .5) * sh);
  }

  // living organisms: draw the selected species last so it sits on top
  const sel = state.selectedSpecies;
  for (let pass = 0; pass < 2; pass++) {
    for (const a of state.agents) {
      if (a.dead) continue;
      const isSel = sel && a.sp === sel;
      if ((pass === 0) === isSel) continue;
      drawAgent(a, isSel, isSel ? 1 : (sel ? .7 : .95), tReal, false);
    }
  }
  if (state.hoverAgent && !state.hoverAgent.dead) drawAgent(state.hoverAgent, true, 1, tReal, true);
  drawFx(dtReal, tReal); drawMeteor(dtReal);
  ctx.restore();
}

/* ───────────────────────── interface ───────────────────────── */
const SVG_SEA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12c4.2-5.2 11.2-5.3 15.5 0-4.3 5.2-11.3 5.3-15.5 0Z" fill="currentColor"/><path d="M17.2 12l4.3-3.7v7.4Z" fill="currentColor" opacity=".62"/><path d="M8 6.3L10.2 8" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/><circle cx="7.7" cy="10.7" r="1.15" fill="#082029"/></svg>';
const SVG_LAND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.8 8.2L5.5 4.5M13.8 7.1l2.1-3.5M6 16.6l-2 3M11 18l-.7 3M15.4 17.1l2.2 2.6" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/><ellipse cx="11" cy="12.8" rx="6.4" ry="4.5" fill="currentColor"/><circle cx="17.1" cy="10.8" r="3.25" fill="currentColor"/><path d="M19 10.2l3.1-1.1M19.2 12l2.8 1.2" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><circle cx="18" cy="10.2" r=".9" fill="#082029"/></svg>';

let speciesRenderedAt = -99, lastRenderedLog = -1;
function barPct(v, lo, hi) { return Math.round(clamp((v - lo) / (hi - lo), .03, 1) * 100); }
function traitRow(label, pct, val) {
  return `<div class="trait"><span>${label}</span><div class="tbar"><i style="width:${pct}%"></i></div><em>${val}</em></div>`;
}
function renderSpeciesList() {
  const active = activeSpecies().sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const list = $('speciesList');
  list.innerHTML = active.map(sp => {
    const selected = sp === state.selectedSpecies;
    const diff = sp.count - sp.uiCount;
    const trend = diff > 1 ? '▲ +' + diff : diff < -1 ? '▼ ' + diff : '• steady';
    const trendClass = diff > 1 ? 'up' : diff < -1 ? 'down' : '';
    const g = sp.genome;
    const hygiene = sp.isNew ? ' · new lineage' : '';
    let detail = '';
    if (selected) {
      detail = `<div class="sp-detail">
        <div class="sp-traits">
          ${traitRow('Speed', barPct(g.speed, .38, 1.85), g.speed.toFixed(2))}
          ${traitRow('Size', barPct(g.size, .28, 1.72), g.size.toFixed(2))}
          ${traitRow('Senses', barPct(g.sense, .4, 1.75), g.sense.toFixed(2))}
          ${traitRow('Fertility', barPct(g.fertility, .45, 1.65), g.fertility.toFixed(2))}
          ${traitRow('Defense', barPct(g.defense, .3, 1.7), g.defense.toFixed(2))}
          ${traitRow('Diet', Math.round(g.diet * 100), Math.round(g.diet * 100) + '%')}
        </div>
        <p class="sp-note"><b>Niche ${g.tempOpt.toFixed(0)}°C</b> · ${sp.isNew ? 'branched lineage' : 'founder lineage'} · peak ${fmt(sp.peak)}</p>
      </div>`;
    }
    return `<button class="species-card${selected ? ' selected' : ''}" data-id="${sp.id}" style="--c:${sp.color}" aria-pressed="${selected}">
      <div class="sp-row">
        <span class="sp-swatch" style="color:${sp.color}">${sp.realm === 'sea' ? SVG_SEA : SVG_LAND}</span>
        <span class="sp-name"><strong>${sp.name}</strong><small>${typeLabel(sp)}${hygiene}</small></span>
        <span class="sp-count"><b>${fmt(sp.count)}</b><small class="${trendClass}">${trend}</small></span>
      </div>${detail}
    </button>`;
  }).join('');
  const extinct = state.species.filter(s => s.extinct && s.established).sort((a, b) => a.extinctAt - b.extinctAt);
  $('aliveCount').textContent = active.length;
  $('extinctCount').textContent = extinct.length === 0 ? '0 lineages lost' : `${extinct.length} lineage${extinct.length > 1 ? 's' : ''} lost`;
  $('extinctNames').textContent = extinct.length === 0 ? 'No extinctions yet. The world is still young.' :
    extinct.slice(-3).map(s => `${s.name} (${shortTime(s.extinctAt)})`).join(' · ') + (extinct.length > 3 ? ` · +${extinct.length - 3} more` : '');
  for (const sp of active) sp.uiCount = sp.count;
  speciesRenderedAt = state.realTime;
  state.uiDirty = false;
}
function renderLog() {
  if (lastRenderedLog === state.logVersion) return;
  lastRenderedLog = state.logVersion;
  $('log').innerHTML = state.events.slice(0, 5).map(e =>
    `<div class="log-item ${e.kind || ''}"><i></i><div>${e.text}<time>${e.stamp}</time></div></div>`
  ).join('');
}
function computeStats() {
  let wsum = 0, iceW = 0, plantSum = 0, algaeSum = 0, capL = 0, capS = 0;
  for (let cy = 0; cy < GH; cy++) {
    const w = Math.cos((90 - (cy + .5) / GH * 180) * Math.PI / 180);
    for (let cx = 0; cx < GW; cx++) {
      const c = cy * GW + cx;
      wsum += w;
      if (cellTemp[c] < -4) iceW += w * (isLand[c] ? 1 : .86);
      if (isLand[c]) { plantSum += plant[c]; capL += capNow[c]; }
      else { algaeSum += algae[c]; capS += capNow[c]; }
    }
  }
  const ice = clamp(iceW / wsum * 100, 0, 100);
  const bio = clamp((plantSum + algaeSum) / Math.max(.001, capL + capS) * 100, 0, 100);
  const oxygen = clamp(17 + bio * .76 + activeSpecies().length * 1.1, 0, 100);
  state.stats.ice = ice; state.stats.biomass = bio; state.stats.oxygen = oxygen;
}
const CLIMATE_LABELS = { '-6': 'Deep freeze', '-5': 'Deep freeze', '-4': 'Glacial world', '-3': 'Glacial world', '-2': 'Cooling world', '-1': 'Cooling world', '0': 'Balanced world', '1': 'Warming world', '2': 'Warming world', '3': 'Warm world', '4': 'Hot world', '5': 'Hot world', '6': 'Hothouse Earth', '7': 'Hothouse Earth', '8': 'Hothouse Earth' };
let lastClimateSlider = 0, climateLogTimer = 0;

function updateHud(dt, force = false) {
  state.hudClock = (state.hudClock || 0) + dt;
  if (!force && state.hudClock < .14) return;
  state.hudClock = 0;
  const alive = activeSpecies();
  if (state.uiDirty || force || state.realTime - speciesRenderedAt > 1.05) renderSpeciesList();
  renderLog();
  if (state.tick - (state.lastStatsTick || 0) >= 24 || force || !state.lastStatsTick) {
    state.lastStatsTick = state.tick;
    computeStats();
  }
  const st = state.stats, delta = state.globalTemp - BASE_TEMP;
  $('statSpecies').textContent = alive.length;
  $('statPop').textContent = fmt(state.agents.length);
  $('statTemp').textContent = state.globalTemp.toFixed(1) + '°C';
  $('vitalTemp').textContent = state.globalTemp.toFixed(1) + '°C';
  const badge = $('vitalDelta');
  badge.textContent = Math.abs(delta) < .15 ? 'BASELINE' : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}° ${delta > 0 ? 'ABOVE' : 'BELOW'} BASELINE`;
  badge.className = 'delta-badge' + (delta < -.4 ? ' cold' : delta > .4 ? ' hot' : '');
  $('vitalTempMarker').style.left = clamp((state.globalTemp + 10) / 42 * 100, 2, 98) + '%';
  $('vitalIce').textContent = Math.round(st.ice) + '%';
  $('barIce').style.width = clamp(st.ice, 1.5, 100) + '%';
  $('vitalBio').textContent = Math.round(st.biomass) + '%';
  $('barBio').style.width = clamp(st.biomass, 1.5, 100) + '%';
  $('vitalO2').textContent = Math.round(st.oxygen) + '%';
  $('barO2').style.width = clamp(st.oxygen, 1.5, 100) + '%';
  $('climateLabel').textContent = CLIMATE_LABELS[String(state.climateTarget)] || 'Balanced world';

  const p = state.period || periodFor(state.time);
  $('eraKicker').textContent = p.kicker;
  $('eraTitle').textContent = p.title;
  $('eraTime').textContent = shortTime(state.time);
  $('eraChip').style.setProperty('--era-color', p.color);

  const progress = clamp((540 - state.time) / 600, 0, 1);
  $('timeCaption').textContent = longTime(state.time);
  $('playhead').style.left = (progress * 100).toFixed(2) + '%';
  const elapsed = START_TIME - state.time;
  $('simMeta').textContent = `${fmt(Math.max(0, state.generation - 1))} births · ${elapsed >= 0 ? elapsed.toFixed(1) : '0.0'} Myr elapsed`;
  $('pauseBtn').classList.toggle('paused', state.paused);
  $('pauseBtn').setAttribute('aria-label', state.paused ? 'Resume simulation' : 'Pause simulation');
  $('pauseBtn').title = state.paused ? 'Resume (Space)' : 'Pause (Space)';

  for (const [key, btnId, coolId] of [['seed', 'seedBtn', 'seedCool'], ['mutate', 'mutateBtn', 'mutateCool'], ['meteor', 'meteorBtn', 'meteorCool']]) {
    const cd = state.cooldown[key];
    $(btnId).disabled = cd > 0;
    $(coolId).textContent = cd > 0 ? Math.ceil(cd) + 's' : '';
  }
  if (state.bannerUntil && state.realTime > state.bannerUntil) { $('epochBanner').classList.remove('show'); state.bannerUntil = 0; }
}

function showBanner(p, initial = false) {
  $('bannerKicker').textContent = p.kicker;
  $('bannerTitle').textContent = p.title;
  $('bannerSub').textContent = (initial ? longTime(state.time) + ' · ' : '') + p.blurb;
  $('epochBanner').classList.add('show');
  state.bannerUntil = state.realTime + (initial ? 6.2 : 4.8);
}
function showToast(title, text, color = '#f2c36f') {
  const toast = $('toast');
  toast.innerHTML = `<i style="background:${color};box-shadow:0 0 0 4px ${color}29"></i><span><b>${title}</b> — ${text}</span>`;
  toast.classList.add('show');
  const hint = $('mapHint'); if (hint && !state.hintHidden) hideHint();
  clearTimeout(state.toastT);
  state.toastT = setTimeout(() => toast.classList.remove('show'), 3400);
}
function shakeMap() {
  const el = $('mapWrap'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 560);
}
function hideHint() {
  if (state.hintHidden) return;
  state.hintHidden = true;
  $('mapHint').classList.add('hide');
}
function hideTip() { $('biomeTip').classList.remove('show'); }
function showTip(px, py, kicker, line1, line2) {
  const tip = $('biomeTip');
  tip.innerHTML = `<b>${kicker}</b><span>${line1}</span><small>${line2}</small>`;
  tip.classList.add('show');
  tip.style.left = clamp(px + 16, 8, Math.max(8, W - 240)) + 'px';
  tip.style.top = clamp(py, 58, Math.max(58, H - 58)) + 'px';
}
function pickAgent(px, py) {
  let best = null, bestD = Infinity;
  for (const a of state.agents) {
    if (a.dead) continue;
    const ax = R.x + a.x * R.w, ay = R.y + a.y * R.h;
    if (ax < R.x || ax > R.x + R.w || ay < R.y || ay > R.y + R.h) continue;
    const d = (ax - px) * (ax - px) + (ay - py) * (ay - py);
    const k = clamp(R.unit / 720, .68, 1.34);
    const thresh = Math.max(10, (2.15 + a.g.size * 2.4) * k * 2 + 3);
    if (d < thresh * thresh && d < bestD) { bestD = d; best = a; }
  }
  return best;
}
function describeAgent(a) {
  return {
    kicker: 'Living organism',
    line1: `${a.sp.name} · ${typeLabel(a.sp)}`,
    line2: `Energy ${Math.round(a.energy / a.maxE * 100)}% · age ${(a.age / TICK_RATE).toFixed(0)}s · niche ${a.g.tempOpt.toFixed(0)}°C`
  };
}
function describeCell(c) {
  const b = cellBiome[c], B = BIOMES[b];
  const lat = 90 - (Math.floor(c / GW) + .5) / GH * 180;
  const lon = ((c % GW) + .5) / GW * 360 - 180;
  const arr = isLand[c] ? plant : algae;
  const fill = Math.round(clamp(arr[c] / Math.max(.001, capNow[c]), 0, 1) * 100);
  return {
    kicker: B.name,
    line1: `${cellTemp[c].toFixed(1)}°C · ${isLand[c] ? 'land' : 'ocean'} · food ${fill}%`,
    line2: `${Math.abs(lat).toFixed(0)}°${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lon).toFixed(0)}°${lon >= 0 ? 'E' : 'W'}`
  };
}
function updateHover(px, py) {
  state.pointer.x = px; state.pointer.y = py;
  const a = pickAgent(px, py);
  state.hoverAgent = a;
  if (a) { const d = describeAgent(a); showTip(px, py, d.kicker, d.line1, d.line2); return; }
  const c = screenToCell(px, py);
  if (c < 0) { hideTip(); return; }
  const d = describeCell(c);
  showTip(px, py, d.kicker, d.line1, d.line2);
}
function selectSpecies(sp) {
  if (!sp || sp.extinct) return;
  if (state.selectedSpecies !== sp) { state.selectedSpecies = sp; state.uiDirty = true; }
  hideHint(); renderSpeciesList();
}
function setPaused(v) {
  state.paused = v;
  $('pauseBtn').classList.toggle('paused', v);
  $('pauseBtn').setAttribute('aria-label', v ? 'Resume simulation' : 'Pause simulation');
}
function setSpeed(v) {
  state.speed = v;
  document.querySelectorAll('.speed-group button').forEach(b => b.classList.toggle('on', +b.dataset.speed === v));
}

/* bind events */
function bindUI() {
  $('pauseBtn').addEventListener('click', () => setPaused(!state.paused));
  document.querySelectorAll('.speed-group button').forEach(b => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
  $('seedBtn').addEventListener('click', triggerSeed);
  $('mutateBtn').addEventListener('click', triggerMutation);
  $('meteorBtn').addEventListener('click', triggerMeteor);
  $('speciesList').addEventListener('click', e => {
    const card = e.target.closest('.species-card'); if (!card) return;
    selectSpecies(state.species.find(s => s.id === +card.dataset.id));
  });
  const slider = $('climateSlider');
  slider.addEventListener('input', () => {
    state.climateTarget = +slider.value;
    $('climateLabel').textContent = CLIMATE_LABELS[slider.value] || 'Balanced world';
    clearTimeout(climateLogTimer);
    climateLogTimer = setTimeout(() => {
      if (state.climateTarget === lastClimateSlider) return;
      const prev = lastClimateSlider; lastClimateSlider = state.climateTarget;
      if (Math.abs(prev - state.climateTarget) >= 2) addEvent(`Solar balance shifts ${state.climateTarget > prev ? 'warmer' : 'cooler'} (${state.climateTarget > 0 ? '+' : ''}${state.climateTarget}°C).`, state.climateTarget > 0 ? 'coral' : 'gold');
    }, 650);
    state.uiDirty = true;
  });

  // map interaction
  let lastPointerType = 'mouse';
  canvas.addEventListener('pointerdown', e => { lastPointerType = e.pointerType || 'mouse'; });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const rect = canvas.getBoundingClientRect();
    updateHover(e.clientX - rect.left, e.clientY - rect.top);
  });
  canvas.addEventListener('pointerleave', () => { state.hoverAgent = null; hideTip(); });
  canvas.addEventListener('click', e => {
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    hideHint();
    updateHover(px, py);
    const a = pickAgent(px, py);
    if (a) { selectSpecies(a.sp); }
    else if (lastPointerType === 'touch' || window.matchMedia('(hover:none)').matches) {
      clearTimeout(state.tipT);
      state.tipT = setTimeout(() => { state.hoverAgent = null; hideTip(); }, 3600);
    }
  });

  // guide
  const modal = $('guideModal');
  const openGuide = () => { modal.hidden = false; $('guideClose').focus(); };
  const closeGuide = () => { modal.hidden = true; };
  $('resetBtn').addEventListener('click', () => { resetWorld(); showToast('World reset', 'A fresh Devonian Earth begins', '#7edbb5'); });
  $('guideBtn').addEventListener('click', openGuide);
  $('guideClose').addEventListener('click', closeGuide);
  $('guideStart').addEventListener('click', closeGuide);
  modal.addEventListener('click', e => { if (e.target === modal) closeGuide(); });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !modal.hidden) { closeGuide(); return; }
    if (!modal.hidden) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'button' || tag === 'textarea') return;
    if (e.code === 'Space') { e.preventDefault(); setPaused(!state.paused); }
    else if (e.key === '1') setSpeed(1);
    else if (e.key === '2') setSpeed(2);
    else if (e.key === '4') setSpeed(4);
  });

  // responsive canvas sizing
  const relayout = () => { computeMapRect(); };
  window.addEventListener('resize', relayout);
  if (window.ResizeObserver) new ResizeObserver(relayout).observe($('mapWrap'));
  setTimeout(() => { hideHint(); }, 17000);
}

/* ───────────────────────── lifecycle ───────────────────────── */
function resetWorld() {
  state.species = []; state.agents = []; state.events = []; state.fx = []; state.meteor = null;
  state.time = START_TIME; state.tick = 0; state.generation = 1; state.nextSpeciesId = 1; nextAgentId = 1;
  state.paused = false; state.speed = 1; state.climateTarget = 0; state.climateNow = 0; state.orbit = 0;
  state.impact = 0; state.radiation = 0; state.globalTemp = BASE_TEMP; state.selectedSpecies = null; state.crowdAvg = 0;
  state.hoverAgent = null; state.deaths = { starved: 0, aged: 0, hunted: 0, impact: 0 };
  state.cooldown = { seed: 0, mutate: 0, meteor: 0 }; state.bannerUntil = 0; state.toastT = 0;
  state.stats = { ice: 0, biomass: 0, oxygen: 0, species: 7, pop: 0, history: [] };
  state.lastPeriod = ''; state.logVersion = 0; lastRenderedLog = -1; lastClimateSlider = 0;
  state.uiDirty = true; state.hudClock = 1; state.lastStatsTick = 0; speciesRenderedAt = -99;
  state.hintHidden = false; state.nextSpecToast = 0;
  usedNames.clear();
  biomeFieldClimate = -999; state.terrainClimate = -99; state.terrainDirty = true;
  state.bgReady = false; state.bgDirty = true; spriteCache.clear();
  initWorld();
  for (const f of FOUNDERS) {
    const sp = makeSpecies({ name: f.name, realm: f.realm, color: f.color, genome: f.g });
    sp.deaths = 0; sp.deathBy = {};
    placeFounders(sp, f.count);
  }
  state.selectedSpecies = state.species.find(s => s.name === 'Thallos prima') || state.species[0];
  state.period = periodFor(state.time); state.lastPeriod = state.period.key;
  $('climateSlider').value = 0;
  document.querySelectorAll('.speed-group button').forEach(b => b.classList.toggle('on', b.dataset.speed === '1'));
  $('mapHint').classList.remove('hide');
  updateClimateVisual(true);
  buildTerrain();
  addEvent('Seven founder lineages awaken in the Devonian world.', 'gold');
  addEvent('Life has taken hold in every sea and across the land.', '');
  showBanner(state.period, true);
  setPaused(false); setSpeed(1);
  updateHud(0, true);
}

let accum = 0, lastFrame = 0, lastBeat = 0;
function frame(now) {
  lastBeat = performance.now();
  const tReal = now / 1000;
  const dt = lastFrame ? Math.min(.08, Math.max(0, tReal - lastFrame)) : 0;
  lastFrame = tReal; state.realTime = tReal;
  if (!state.paused) {
    state.simSeconds += dt * state.speed;
    accum += dt * TICK_RATE * state.speed;
    let n = Math.min(10, Math.floor(accum));
    accum -= n;
    if (accum > 2) accum = 0;
    for (let i = 0; i < n; i++) simTick();
  }
  for (const k of ['seed', 'mutate', 'meteor']) if (state.cooldown[k] > 0) state.cooldown[k] = Math.max(0, state.cooldown[k] - dt);
  updateHud(dt);
  drawScene(dt, tReal);
  if (!frame._fallback) requestAnimationFrame(frame);
}
// Some embedded/headless browsers throttle rAF to near zero. Keep the living world running.
setInterval(() => {
  if (performance.now() - lastBeat > 110) { frame._fallback = true; frame(performance.now()); frame._fallback = false; }
}, 33);

window.TERRA = {
  state,
  getStats() {
    const alive = activeSpecies();
    return {
      time: +state.time.toFixed(2), temp: +state.globalTemp.toFixed(2), pop: state.agents.length, species: alive.length, generation: state.generation,
      ice: +state.stats.ice.toFixed(1), biomass: +state.stats.biomass.toFixed(1), oxygen: +state.stats.oxygen.toFixed(1), crowd: +(state.crowdAvg || 0).toFixed(2),
      list: alive.map(s => ({ name: s.name, realm: s.realm, type: s.dietType, count: s.count, g: s.genome })).sort((a, b) => b.count - a.count),
      extinct: state.species.filter(s => s.extinct && s.established).map(s => s.name), deaths: { ...state.deaths }, selected: state.selectedSpecies && state.selectedSpecies.name
    };
  },
  step(n = 1) { for (let i = 0; i < n; i++) simTick(); updateHud(0, true); },
  reset: resetWorld, triggerMeteor, triggerMutation, triggerSeed, selectSpecies, setPaused, setSpeed
};

computeMapRect();
buildClouds();
bindUI();
state.realTime = performance.now() / 1000;
resetWorld();
requestAnimationFrame(frame);
})();
