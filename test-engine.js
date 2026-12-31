'use strict';

const assert = require('node:assert/strict');
const Engine = require('./app.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function approx(actual, expected, tol, label) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected.toFixed(5)} ± ${tol}, got ${actual.toFixed(5)} (diff ${(actual - expected).toFixed(5)})`
  );
}

// 1. Verify zero tensor leftovers and all 26 pure exports present
const forbiddenExports = ['TENSOR_GU', 'TENSOR_GV', 'ATG_Q_MAX', 'computeTensorBridgeData'];
for (const key of forbiddenExports) {
  assert.equal(Engine[key], undefined, `Unexpected leftover tensor export: ${key}`);
}

const expectedExports = [
  'BASE_VIEW_HALF',
  'BASE_CROFTON_RADIUS',
  'MIN_DRAW_STEP',
  'DIST_GRID_SIZE',
  'MAX_STORED_SAMPLES',
  'EXACT_MESA_GU',
  'EXACT_MESA_GV',
  'PRESET_META',
  'createPresetStrokes',
  'chaikinOpenPass',
  'computeConvexHull',
  'polygonPerimeter',
  'buildGeometry',
  'runPlankTrialDropFloor',
  'runPlankTrialTossNoodle',
  'runCroftonTrial',
  'computeEstimates',
  'getCoordDomain',
  'formatAngleDegPi',
  'createDistributionTracker',
  'recordDistributionSample',
  'computeSmoothSurface',
  'sampleSurfaceAt',
  'computeExactMesa',
  'getLandmarkVertices',
  'computeAngleSlice'
];
assert.equal(Object.keys(Engine).length, expectedExports.length, `Expected ${expectedExports.length} Engine exports`);
for (const key of expectedExports) {
  assert.ok(Engine[key] !== undefined, `Missing Engine export: ${key}`);
}
console.log('1. Engine export surface verified (26 exports, 0 tensor leftovers).');

// 2. Verify exact geometry lengths and convex-hull perimeters for all 7 built-in shapes
const phi = (1 + Math.sqrt(5)) / 2;
const shapeExpectations = [
  { id: 'needle', L: 1.0, hull: 2.0, tol: 1e-4 },
  { id: 'triangle', L: 3.0, hull: 3.0, tol: 1e-4 },
  { id: 'square', L: 4.0, hull: 4.0, tol: 1e-4 },
  { id: 'circle', L: Math.PI, hull: Math.PI, tol: 5e-3 },
  { id: 'reuleaux', L: Math.PI, hull: Math.PI, tol: 5e-3 },
  { id: 'pentagram', L: 10 / phi, hull: 5.0, tol: 1e-3 },
  { id: 'pentagram-full', L: 5 * phi, hull: 5.0, tol: 1e-3 }
];

const geometries = {};
for (const spec of shapeExpectations) {
  const geom = Engine.buildGeometry(Engine.createPresetStrokes(spec.id));
  geometries[spec.id] = geom;
  approx(geom.totalLength, spec.L, spec.tol, `${spec.id} totalLength`);
  approx(geom.hullPerimeter, spec.hull, spec.tol, `${spec.id} hullPerimeter`);
}
console.log('2. Geometry lengths & hull perimeters verified for all 7 presets.');

// 3. Verify computeExactMesa volume integrals (Crofton: exact-n -> L, exact-hit -> hullPerimeter)
for (const id of ['needle', 'triangle', 'reuleaux', 'pentagram', 'pentagram-full']) {
  const geom = geometries[id];
  const R = geom.boundingRadius;
  const domain = Engine.getCoordDomain('crofton', 'drop-floor', 0.5, R);
  const mesaN = Engine.computeExactMesa(geom, domain, 'crofton', 'drop-floor', 0.5, R, 'exact-n');
  const mesaHit = Engine.computeExactMesa(geom, domain, 'crofton', 'drop-floor', 0.5, R, 'exact-hit');

  // Exact Crofton integral: ∫∫ n(θ,p) dp dθ = 2L, so estLength = vol/2 ≈ L
  approx(mesaN.volIntegral, 2 * geom.totalLength, 0.25, `${id} exact-n volIntegral`);
  approx(mesaN.estLength, geom.totalLength, 0.13, `${id} exact-n estLength`);

  // Exact 1-bit hull integral: ∫∫ 1[n >= 1] dp dθ = Perim(conv) for connected curves
  approx(mesaHit.volIntegral, geom.hullPerimeter, 0.18, `${id} exact-hit volIntegral`);
  approx(mesaHit.estHull, geom.hullPerimeter, 0.18, `${id} exact-hit estHull`);
}
console.log('3. computeExactMesa volume integrals verified (exact-n & exact-hit).');

// 4. Verify Barbier constant width w(θ) ≈ 1.000 on circle and reuleaux
for (const id of ['circle', 'reuleaux']) {
  const geom = geometries[id];
  for (const deg of [0, 17, 45, 60, 93, 125, 162, 180]) {
    const theta = (deg * Math.PI) / 180;
    const sl = Engine.computeAngleSlice(geom, theta, 'crofton', 'drop-floor', 0.5, geom.boundingRadius, 56);
    approx(sl.width, 1.0, 0.005, `${id} width at ${deg}°`);
    approx(sl.sliceArea, 2.0, 0.01, `${id} ∫n dp at ${deg}°`);
  }
}
console.log('4. Barbier constant-width caliper verified across 8 angles for circle & reuleaux.');

// 5. Verify Monte Carlo convergence (10,000 trials) in Crofton & Plank modes
const N = 10000;
const mcShapes = ['needle', 'triangle', 'circle', 'pentagram-full'];
for (const id of mcShapes) {
  const geom = geometries[id];
  const R = geom.boundingRadius;

  // Crofton
  const rngC = mulberry32(101 + id.length * 17);
  let crossC = 0;
  let hitsC = 0;
  for (let i = 0; i < N; i += 1) {
    const res = Engine.runCroftonTrial(geom, R, rngC, false);
    crossC += res.crossings;
    if (res.hit) hitsC += 1;
  }
  const estC = Engine.computeEstimates({
    mode: 'crofton',
    D: 0.5,
    R,
    totalTrials: N,
    totalCrossings: crossC,
    totalHits: hitsC,
    totalLength: geom.totalLength,
    hullPerimeter: geom.hullPerimeter
  });
  assert.ok(Math.abs(estC.lHat - geom.totalLength) / geom.totalLength < 0.035,
    `${id} Crofton L_hat=${estC.lHat.toFixed(4)} vs L=${geom.totalLength.toFixed(4)}`);
  assert.ok(Math.abs(estC.hullHat - geom.hullPerimeter) / geom.hullPerimeter < 0.035,
    `${id} Crofton Hull_hat=${estC.hullHat.toFixed(4)} vs Hull=${geom.hullPerimeter.toFixed(4)}`);

  // Plank (drop-floor)
  const rngP = mulberry32(202 + id.length * 31);
  let crossP = 0;
  for (let i = 0; i < N; i += 1) {
    crossP += Engine.runPlankTrialDropFloor(geom, 0.5, rngP, false).crossings;
  }
  const estP = Engine.computeEstimates({
    mode: 'plank',
    D: 0.5,
    R,
    totalTrials: N,
    totalCrossings: crossP,
    totalHits: 0,
    totalLength: geom.totalLength,
    hullPerimeter: geom.hullPerimeter
  });
  assert.ok(Math.abs(estP.lHat - geom.totalLength) / geom.totalLength < 0.035,
    `${id} Plank L_hat=${estP.lHat.toFixed(4)} vs L=${geom.totalLength.toFixed(4)}`);
}
console.log('5. Monte Carlo convergence verified (10,000 trials in Crofton & Plank modes).');
console.log('ALL ENGINE TESTS PASSED.');
