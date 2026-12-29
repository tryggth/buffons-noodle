(function (global) {
  'use strict';

  /* ==========================================================================
   * Part A: Pure Math & Geometry Engine (Node-testable, zero DOM dependencies)
   * ========================================================================== */

  const BASE_VIEW_HALF = 1.35;
  const BASE_CROFTON_RADIUS = 1.25;
  const MIN_DRAW_STEP = 0.015;
  const EPS = 1e-12;

  const PRESET_META = {
    needle: { label: 'Unit Needle', note: 'Straight segment · L = 1.0000' },
    triangle: { label: 'Equilateral △', note: 'Side 1 · Perimeter = 3.0000' },
    square: { label: 'Unit Square', note: 'Side 1 · Perimeter = 4.0000' },
    circle: { label: 'Circle (diam 1)', note: '128-gon · Perimeter ≈ π' },
    reuleaux: { label: 'Reuleaux Triangle', note: 'Width 1 · Barbier: ≈ π' },
    pentagram: { label: 'Pentagram (Outline)', note: '10 arm edges · L = 10/φ ≈ 6.1803' },
    'pentagram-full': { label: 'Full Pentagram', note: '5 chords · L = 5φ ≈ 8.0902' },
    freehand: { label: 'Freehand Noodle', note: 'Exact smoothed polyline' }
  };

  function createPresetStrokes(presetId) {
    switch (presetId) {
      case 'needle':
        return [[{ x: -0.5, y: 0 }, { x: 0.5, y: 0 }]];

      case 'triangle': {
        const s3 = Math.sqrt(3);
        const a = { x: 0, y: 1 / s3 };
        const b = { x: -0.5, y: -1 / (2 * s3) };
        const c = { x: 0.5, y: -1 / (2 * s3) };
        return [[a, b, c, { x: a.x, y: a.y }]];
      }

      case 'square':
        return [[
          { x: -0.5, y: -0.5 },
          { x: 0.5, y: -0.5 },
          { x: 0.5, y: 0.5 },
          { x: -0.5, y: 0.5 },
          { x: -0.5, y: -0.5 }
        ]];

      case 'circle': {
        const n = 128;
        const r = 0.5;
        const pts = [];
        for (let k = 0; k < n; k += 1) {
          const ang = (2 * Math.PI * k) / n;
          pts.push({ x: r * Math.cos(ang), y: r * Math.sin(ang) });
        }
        pts.push({ x: pts[0].x, y: pts[0].y });
        return [pts];
      }

      case 'reuleaux': {
        const s3 = Math.sqrt(3);
        const A = { x: 0, y: 1 / s3 };
        const B = { x: -0.5, y: -1 / (2 * s3) };
        const C = { x: 0.5, y: -1 / (2 * s3) };
        const segsPerArc = 48;
        const arcs = [
          { center: A, startDeg: 240, endDeg: 300 }, // B -> C
          { center: B, startDeg: 0, endDeg: 60 },    // C -> A
          { center: C, startDeg: 120, endDeg: 180 }  // A -> B
        ];
        const pts = [];
        for (let aIdx = 0; aIdx < arcs.length; aIdx += 1) {
          const arc = arcs[aIdx];
          for (let j = 0; j < segsPerArc; j += 1) {
            const deg = arc.startDeg + ((arc.endDeg - arc.startDeg) * j) / segsPerArc;
            const rad = (deg * Math.PI) / 180;
            pts.push({ x: arc.center.x + Math.cos(rad), y: arc.center.y + Math.sin(rad) });
          }
        }
        pts.push({ x: pts[0].x, y: pts[0].y });
        return [pts];
      }

      case 'pentagram': {
        const phi = (1 + Math.sqrt(5)) * 0.5;
        const rOut = 1 / (2 * Math.sin(Math.PI / 5));
        const rIn = rOut / (phi * phi);
        const pts = [];
        for (let k = 0; k < 10; k += 1) {
          const r = k % 2 === 0 ? rOut : rIn;
          const ang = Math.PI / 2 + (k * Math.PI) / 5;
          pts.push({ x: r * Math.cos(ang), y: r * Math.sin(ang) });
        }
        pts.push({ x: pts[0].x, y: pts[0].y });
        return [pts];
      }

      case 'pentagram-full': {
        const rOut = 1 / (2 * Math.sin(Math.PI / 5));
        const pts = [];
        for (let k = 0; k <= 5; k += 1) {
          const idx = (k * 2) % 5;
          const ang = Math.PI / 2 + (idx * 2 * Math.PI) / 5;
          pts.push({ x: rOut * Math.cos(ang), y: rOut * Math.sin(ang) });
        }
        return [pts];
      }

      case 'freehand':
      default:
        return [];
    }
  }

  function chaikinOpenPass(rawPoints) {
    if (!Array.isArray(rawPoints) || rawPoints.length < 3) {
      return Array.isArray(rawPoints) ? rawPoints.map((p) => ({ x: p.x, y: p.y })) : [];
    }
    const out = [{ x: rawPoints[0].x, y: rawPoints[0].y }];
    for (let i = 0; i < rawPoints.length - 1; i += 1) {
      const p0 = rawPoints[i];
      const p1 = rawPoints[i + 1];
      out.push({ x: 0.75 * p0.x + 0.25 * p1.x, y: 0.75 * p0.y + 0.25 * p1.y });
      out.push({ x: 0.25 * p0.x + 0.75 * p1.x, y: 0.25 * p0.y + 0.75 * p1.y });
    }
    const last = rawPoints[rawPoints.length - 1];
    out.push({ x: last.x, y: last.y });
    return out;
  }

  function cross2D(o, a, b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  }

  function computeConvexHull(points) {
    if (!Array.isArray(points) || points.length === 0) return [];
    const sorted = points
      .map((p) => ({ x: p.x, y: p.y }))
      .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

    const unique = [];
    for (let i = 0; i < sorted.length; i += 1) {
      const p = sorted[i];
      if (unique.length === 0) {
        unique.push(p);
      } else {
        const prev = unique[unique.length - 1];
        if (Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-9) {
          unique.push(p);
        }
      }
    }

    if (unique.length <= 2) return unique;

    const lower = [];
    for (let i = 0; i < unique.length; i += 1) {
      while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], unique[i]) <= EPS) {
        lower.pop();
      }
      lower.push(unique[i]);
    }

    const upper = [];
    for (let i = unique.length - 1; i >= 0; i -= 1) {
      while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], unique[i]) <= EPS) {
        upper.pop();
      }
      upper.push(unique[i]);
    }

    lower.pop();
    upper.pop();
    const hull = lower.concat(upper);
    return hull.length >= 2 ? hull : [unique[0], unique[unique.length - 1]];
  }

  function polygonPerimeter(hull) {
    if (!Array.isArray(hull) || hull.length < 2) return 0;
    let sum = 0;
    for (let i = 0; i < hull.length; i += 1) {
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      sum += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return sum;
  }

  function buildGeometry(strokes) {
    const cleanStrokes = [];
    const segments = [];
    const allVertices = [];
    let totalLength = 0;
    let maxRadius = 0;

    for (let sIdx = 0; sIdx < strokes.length; sIdx += 1) {
      const stroke = strokes[sIdx];
      if (!Array.isArray(stroke) || stroke.length < 2) continue;
      const copy = [];
      for (let i = 0; i < stroke.length; i += 1) {
        const pt = { x: stroke[i].x, y: stroke[i].y };
        copy.push(pt);
        allVertices.push(pt);
        const r = Math.hypot(pt.x, pt.y);
        if (r > maxRadius) maxRadius = r;
      }
      cleanStrokes.push(copy);
      for (let i = 0; i < copy.length - 1; i += 1) {
        const p1 = copy[i];
        const p2 = copy[i + 1];
        const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (len > EPS) {
          segments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, len });
          totalLength += len;
        }
      }
    }

    const hull = computeConvexHull(allVertices);
    const hullPerimeter = polygonPerimeter(hull);
    const boundingRadius = Math.max(BASE_CROFTON_RADIUS, Math.ceil((maxRadius + 0.08) * 20) / 20);
    const isExpanded = boundingRadius > BASE_CROFTON_RADIUS + 1e-9;

    return {
      strokes: cleanStrokes,
      segments,
      totalLength,
      hull,
      hullPerimeter,
      maxRadius,
      boundingRadius,
      isExpanded,
      pieceCount: cleanStrokes.length
    };
  }

  function runPlankTrialDropFloor(geom, D, rng, collectPoints) {
    const theta = rng() * Math.PI;
    const phi = rng() * D;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const segs = geom.segments;
    let crossings = 0;
    const points = collectPoints ? [] : null;

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const q1 = (s.x1 * ct + s.y1 * st - phi) / D;
      const q2 = (s.x2 * ct + s.y2 * st - phi) / D;
      const f1 = Math.floor(q1);
      const f2 = Math.floor(q2);
      const cnt = Math.abs(f2 - f1);
      if (cnt > 0) {
        crossings += cnt;
        if (collectPoints) {
          const lo = f1 < f2 ? f1 + 1 : f2 + 1;
          const hi = f1 < f2 ? f2 : f1;
          const dq = q2 - q1;
          for (let k = lo; k <= hi; k += 1) {
            const t = (k - q1) / dq;
            points.push({
              x: s.x1 + t * (s.x2 - s.x1),
              y: s.y1 + t * (s.y2 - s.y1)
            });
          }
        }
      }
    }

    return { kind: 'plank-drop', crossings, hit: crossings >= 1, theta, phi, points };
  }

  function runPlankTrialTossNoodle(geom, D, rng, collectPoints, viewHalf) {
    const theta = rng() * 2 * Math.PI;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const yShift = (rng() - 0.5) * D;
    const half = typeof viewHalf === 'number' && viewHalf > 0 ? viewHalf : BASE_VIEW_HALF;
    const xAmp = Math.min(0.22, Math.max(0, half - geom.maxRadius - 0.06));
    const xShift = (rng() * 2 - 1) * xAmp;
    const segs = geom.segments;
    let crossings = 0;
    const points = collectPoints ? [] : null;

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const y1p = s.x1 * st + s.y1 * ct + yShift;
      const y2p = s.x2 * st + s.y2 * ct + yShift;
      const q1 = y1p / D;
      const q2 = y2p / D;
      const f1 = Math.floor(q1);
      const f2 = Math.floor(q2);
      const cnt = Math.abs(f2 - f1);
      if (cnt > 0) {
        crossings += cnt;
        if (collectPoints) {
          const x1p = s.x1 * ct - s.y1 * st + xShift;
          const x2p = s.x2 * ct - s.y2 * st + xShift;
          const lo = f1 < f2 ? f1 + 1 : f2 + 1;
          const hi = f1 < f2 ? f2 : f1;
          const dq = q2 - q1;
          for (let k = lo; k <= hi; k += 1) {
            const t = (k - q1) / dq;
            points.push({
              x: x1p + t * (x2p - x1p),
              y: k * D
            });
          }
        }
      }
    }

    let transformedStrokes = null;
    let transformedHull = null;
    if (collectPoints) {
      transformedStrokes = geom.strokes.map((stroke) =>
        stroke.map((pt) => ({
          x: pt.x * ct - pt.y * st + xShift,
          y: pt.x * st + pt.y * ct + yShift
        }))
      );
      transformedHull = geom.hull.map((pt) => ({
        x: pt.x * ct - pt.y * st + xShift,
        y: pt.x * st + pt.y * ct + yShift
      }));
    }

    return {
      kind: 'plank-toss',
      crossings,
      hit: crossings >= 1,
      theta,
      xShift,
      yShift,
      transformedStrokes,
      transformedHull,
      points
    };
  }

  function runCroftonTrial(geom, R, rng, collectPoints) {
    const theta = rng() * Math.PI;
    const p = (rng() * 2 - 1) * R;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const segs = geom.segments;
    let crossings = 0;
    const points = collectPoints ? [] : null;

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const s1 = s.x1 * ct + s.y1 * st - p;
      const s2 = s.x2 * ct + s.y2 * st - p;
      if ((s1 <= 0 && s2 > 0) || (s1 > 0 && s2 <= 0)) {
        crossings += 1;
        if (collectPoints) {
          const t = s1 / (s1 - s2);
          points.push({
            x: s.x1 + t * (s.x2 - s.x1),
            y: s.y1 + t * (s.y2 - s.y1)
          });
        }
      }
    }

    return { kind: 'crofton', crossings, hit: crossings >= 1, theta, p, points };
  }

  function computeEstimates(stats) {
    const { mode, D, R, totalTrials, totalCrossings, totalHits, totalLength, hullPerimeter } = stats;
    if (!totalTrials || totalTrials <= 0) {
      return {
        lHat: null,
        hullHat: null,
        relErrorPct: null,
        hullRelErrorPct: null,
        avgCrossings: null,
        hitRate: null
      };
    }

    const avgCrossings = totalCrossings / totalTrials;
    const hitRate = totalHits / totalTrials;
    const lHat = mode === 'plank'
      ? (Math.PI * D * 0.5) * avgCrossings
      : Math.PI * R * avgCrossings;
    const hullHat = mode === 'crofton'
      ? 2 * Math.PI * R * hitRate
      : null;

    const relErrorPct = totalLength > EPS
      ? ((lHat - totalLength) / totalLength) * 100
      : null;
    const hullRelErrorPct = hullHat !== null && hullPerimeter > EPS
      ? ((hullHat - hullPerimeter) / hullPerimeter) * 100
      : null;

    return {
      lHat,
      hullHat,
      relErrorPct,
      hullRelErrorPct,
      avgCrossings,
      hitRate
    };
  }

  const DIST_GRID_SIZE = 28;
  const MAX_STORED_SAMPLES = 40000;

  function getCoordDomain(mode, perspective, D, R) {
    if (mode === 'crofton') {
      return {
        uMin: 0,
        uMax: Math.PI,
        vMin: -R,
        vMax: R,
        uLabel: 'θ',
        vLabel: 'p',
        area: 2 * Math.PI * R
      };
    }
    if (perspective === 'toss-noodle') {
      return {
        uMin: 0,
        uMax: 2 * Math.PI,
        vMin: -D * 0.5,
        vMax: D * 0.5,
        uLabel: 'θ',
        vLabel: 'y',
        area: 2 * Math.PI * D
      };
    }
    return {
      uMin: 0,
      uMax: Math.PI,
      vMin: 0,
      vMax: D,
      uLabel: 'θ',
      vLabel: 'φ',
      area: Math.PI * D
    };
  }

  function formatAngleDegPi(rad) {
    const deg = Math.round((rad * 180) / Math.PI);
    const piFrac = (rad / Math.PI).toFixed(2);
    return deg + '° (' + piFrac + 'π)';
  }

  function createDistributionTracker(domain, gridSize) {
    const G = gridSize || DIST_GRID_SIZE;
    return {
      G,
      domain,
      countGrid: new Float64Array(G * G),
      crossGrid: new Float64Array(G * G),
      totalCount: 0,
      samplesU: new Float32Array(MAX_STORED_SAMPLES),
      samplesV: new Float32Array(MAX_STORED_SAMPLES),
      samplesN: new Uint16Array(MAX_STORED_SAMPLES),
      storedCount: 0,
      lastSample: null
    };
  }

  function recordDistributionSample(tracker, u, v, crossings, rng) {
    const G = tracker.G;
    const d = tracker.domain;
    const uf = (u - d.uMin) / (d.uMax - d.uMin);
    const vf = (v - d.vMin) / (d.vMax - d.vMin);
    const iu = Math.max(0, Math.min(G - 1, Math.floor(uf * G)));
    const iv = Math.max(0, Math.min(G - 1, Math.floor(vf * G)));
    const idx = iv * G + iu;
    tracker.countGrid[idx] += 1;
    tracker.crossGrid[idx] += crossings;
    tracker.totalCount += 1;

    if (tracker.storedCount < MAX_STORED_SAMPLES) {
      const sIdx = tracker.storedCount;
      tracker.samplesU[sIdx] = u;
      tracker.samplesV[sIdx] = v;
      tracker.samplesN[sIdx] = crossings;
      tracker.storedCount += 1;
    } else {
      const randFn = typeof rng === 'function' ? rng : Math.random;
      const j = Math.floor(randFn() * tracker.totalCount);
      if (j < MAX_STORED_SAMPLES) {
        tracker.samplesU[j] = u;
        tracker.samplesV[j] = v;
        tracker.samplesN[j] = crossings;
      }
    }

    tracker.lastSample = { u, v, n: crossings };
  }

  function buildGaussianKernel(sigma) {
    const rad = Math.max(1, Math.ceil(sigma * 3));
    const len = rad * 2 + 1;
    const kernel = new Float64Array(len);
    let sum = 0;
    const invTwoSig2 = 0.5 / (sigma * sigma);
    for (let k = -rad; k <= rad; k += 1) {
      const w = Math.exp(-k * k * invTwoSig2);
      kernel[k + rad] = w;
      sum += w;
    }
    for (let i = 0; i < len; i += 1) {
      kernel[i] /= sum;
    }
    return { kernel, rad };
  }

  function convolve2D(grid, G, kernelObj) {
    const k = kernelObj.kernel;
    const rad = kernelObj.rad;
    const tmp = new Float64Array(G * G);
    const out = new Float64Array(G * G);

    // Horizontal pass (zero-padded outside [0, G-1])
    for (let r = 0; r < G; r += 1) {
      const rowOff = r * G;
      for (let c = 0; c < G; c += 1) {
        let acc = 0;
        const lo = Math.max(-rad, -c);
        const hi = Math.min(rad, G - 1 - c);
        for (let d = lo; d <= hi; d += 1) {
          acc += grid[rowOff + c + d] * k[d + rad];
        }
        tmp[rowOff + c] = acc;
      }
    }

    // Vertical pass (zero-padded outside [0, G-1])
    for (let r = 0; r < G; r += 1) {
      const rowOff = r * G;
      const lo = Math.max(-rad, -r);
      const hi = Math.min(rad, G - 1 - r);
      for (let c = 0; c < G; c += 1) {
        let acc = 0;
        for (let d = lo; d <= hi; d += 1) {
          acc += tmp[(r + d) * G + c] * k[d + rad];
        }
        out[rowOff + c] = acc;
      }
    }

    return out;
  }

  function computeSmoothSurface(tracker, zMode, overrideSigma) {
    const G = tracker.G;
    const d = tracker.domain;
    const N = tracker.totalCount;
    const du = (d.uMax - d.uMin) / G;
    const dv = (d.vMax - d.vMin) / G;
    const uniformHeight = 1 / d.area;
    const values = new Float64Array(G * G);

    if (N <= 0) {
      return { G, values, minVal: 0, maxVal: 0, uniformHeight, domain: d };
    }

    const sigma = typeof overrideSigma === 'number' && overrideSigma > 0
      ? overrideSigma
      : (N < 60 ? 2.5 : N < 600 ? 1.9 : 1.45);
    const kernelObj = buildGaussianKernel(sigma);

    const smoothCount = convolve2D(tracker.countGrid, G, kernelObj);
    let minVal = Infinity;
    let maxVal = -Infinity;

    if (zMode === 'crossings') {
      const smoothCross = convolve2D(tracker.crossGrid, G, kernelObj);
      for (let i = 0; i < G * G; i += 1) {
        const val = smoothCount[i] > 1e-9 ? smoothCross[i] / smoothCount[i] : 0;
        values[i] = val;
        if (val < minVal) minVal = val;
        if (val > maxVal) maxVal = val;
      }
    } else {
      const ones = new Float64Array(G * G);
      ones.fill(1);
      const smoothOnes = convolve2D(ones, G, kernelObj);
      const scale = 1 / (N * du * dv);
      for (let i = 0; i < G * G; i += 1) {
        const val = smoothOnes[i] > 1e-12 ? (smoothCount[i] / smoothOnes[i]) * scale : 0;
        values[i] = val;
        if (val < minVal) minVal = val;
        if (val > maxVal) maxVal = val;
      }
    }

    if (!Number.isFinite(minVal)) minVal = 0;
    if (!Number.isFinite(maxVal)) maxVal = 0;

    return { G, values, minVal, maxVal, uniformHeight, domain: d };
  }

  function sampleSurfaceAt(surface, u, v) {
    const G = surface.G;
    const d = surface.domain;
    const fx = Math.max(0, Math.min(G - 1, ((u - d.uMin) / (d.uMax - d.uMin)) * G - 0.5));
    const fy = Math.max(0, Math.min(G - 1, ((v - d.vMin) / (d.vMax - d.vMin)) * G - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(G - 1, x0 + 1);
    const y1 = Math.min(G - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const vals = surface.values;
    const v00 = vals[y0 * G + x0];
    const v10 = vals[y0 * G + x1];
    const v01 = vals[y1 * G + x0];
    const v11 = vals[y1 * G + x1];
    const top = v00 * (1 - tx) + v10 * tx;
    const bot = v01 * (1 - tx) + v11 * tx;
    return top * (1 - ty) + bot * ty;
  }

  const Engine = {
    BASE_VIEW_HALF,
    BASE_CROFTON_RADIUS,
    MIN_DRAW_STEP,
    DIST_GRID_SIZE,
    MAX_STORED_SAMPLES,
    PRESET_META,
    createPresetStrokes,
    chaikinOpenPass,
    computeConvexHull,
    polygonPerimeter,
    buildGeometry,
    runPlankTrialDropFloor,
    runPlankTrialTossNoodle,
    runCroftonTrial,
    computeEstimates,
    getCoordDomain,
    formatAngleDegPi,
    createDistributionTracker,
    recordDistributionSample,
    computeSmoothSurface,
    sampleSurfaceAt
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Engine;
  }
  global.BuffonNoodle = Engine;

  /* ==========================================================================
   * Part B: Interactive Canvas UI Controller (browser only)
   * ========================================================================== */

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const COLORS = {
    bg: '#F7F3EB',
    surface: '#FFFDF9',
    ink: '#1B365D',
    accent: '#C85A32',
    teal: '#1E7F74',
    border: '#C7C0B3',
    muted: '#52606D',
    slate: '#6B7785'
  };

  const MAX_HISTORY_POINTS = 360;
  const MAX_LINE_TRAIL = 60;
  const MAX_TOSSED_TRAIL = 2;
  const MAX_SCATTER_DRAW = 1800;
  const DEFAULT_CAMERA = { yaw: -0.68, pitch: 0.46 };

  const initialGeometry = buildGeometry(createPresetStrokes('needle'));

  const state = {
    mode: 'crofton',           // 'crofton' | 'plank'
    perspective: 'drop-floor', // 'drop-floor' | 'toss-noodle'
    D: 0.50,
    activePreset: 'needle',
    freehandStrokes: [],
    geometry: initialGeometry,
    showHull: false,
    multiStroke: false,
    stageView: '2d',           // '2d' | '3d'
    showCoords: true,
    zMode: 'density',          // 'density' | 'crossings'
    camera: { yaw: DEFAULT_CAMERA.yaw, pitch: DEFAULT_CAMERA.pitch },
    isOrbiting: false,
    orbitPointerId: null,
    orbitLastX: 0,
    orbitLastY: 0,
    distTracker: createDistributionTracker(
      getCoordDomain('crofton', 'drop-floor', 0.50, initialGeometry.boundingRadius)
    ),
    totalTrials: 0,
    totalCrossings: 0,
    totalHits: 0,
    history: [],               // [{ n, lHat, hullHat }]
    historyStep: 1,
    lastTrial: null,
    lineTrail: [],             // Mode A recent lines [{ theta, p, hit }]
    tossedTrail: [],           // Mode B2 ghost strokes
    autoRunning: false,
    rafId: null,
    lastFrameTs: 0,
    trialAccumulator: 0,
    isDrawing: false,
    activePointerId: null,
    currentRawStroke: [],
    lockedViewHalf: null
  };

  const dom = {};
  let mainSize = { w: 600, h: 600 };
  let chartSize = { w: 500, h: 200 };
  let mainCtx = null;
  let chartCtx = null;

  function cacheDom() {
    dom.modePlankBtn = document.getElementById('modePlankBtn');
    dom.modeCroftonBtn = document.getElementById('modeCroftonBtn');
    dom.plankControls = document.getElementById('plankControls');
    dom.croftonControls = document.getElementById('croftonControls');
    dom.plankSpacingReadout = document.getElementById('plankSpacingReadout');
    dom.plankSpacingRange = document.getElementById('plankSpacingRange');
    dom.spacingButtons = Array.from(document.querySelectorAll('[data-spacing]'));
    dom.perspectiveButtons = Array.from(document.querySelectorAll('[data-perspective]'));
    dom.croftonRadiusReadout = document.getElementById('croftonRadiusReadout');
    dom.autoExpandBadge = document.getElementById('autoExpandBadge');

    dom.presetButtons = Array.from(document.querySelectorAll('[data-preset]'));
    dom.showHullToggle = document.getElementById('showHullToggle');
    dom.freehandToolbar = document.getElementById('freehandToolbar');
    dom.multiStrokeToggle = document.getElementById('multiStrokeToggle');
    dom.strokeCountBadge = document.getElementById('strokeCountBadge');
    dom.clearDrawingBtn = document.getElementById('clearDrawingBtn');

    dom.btnToss1 = document.getElementById('btnToss1');
    dom.btnToss10 = document.getElementById('btnToss10');
    dom.btnToss100 = document.getElementById('btnToss100');
    dom.btnToss1000 = document.getElementById('btnToss1000');
    dom.btnAutoRun = document.getElementById('btnAutoRun');
    dom.btnResetTosses = document.getElementById('btnResetTosses');
    dom.speedSlider = document.getElementById('speedSlider');
    dom.speedLabel = document.getElementById('speedLabel');

    dom.mainCanvasWrap = document.getElementById('mainCanvasWrap');
    dom.mainCanvas = document.getElementById('mainCanvas');
    dom.stageInfoBadge = document.getElementById('stageInfoBadge');
    dom.lastTossBadge = document.getElementById('lastTossBadge');
    dom.coordReadoutBadge = document.getElementById('coordReadoutBadge');
    dom.drawPromptOverlay = document.getElementById('drawPromptOverlay');

    dom.view2dBtn = document.getElementById('view2dBtn');
    dom.view3dBtn = document.getElementById('view3dBtn');
    dom.stage2dTools = document.getElementById('stage2dTools');
    dom.stage3dTools = document.getElementById('stage3dTools');
    dom.showCoordsToggle = document.getElementById('showCoordsToggle');
    dom.zModeButtons = Array.from(document.querySelectorAll('[data-zmode]'));
    dom.reset3dViewBtn = document.getElementById('reset3dViewBtn');

    dom.readoutGrid = document.getElementById('readoutGrid');
    dom.valTrueLength = document.getElementById('valTrueLength');
    dom.subTrueLength = document.getElementById('subTrueLength');
    dom.labelEstimate = document.getElementById('labelEstimate');
    dom.valEstimate = document.getElementById('valEstimate');
    dom.valRelError = document.getElementById('valRelError');
    dom.valTrials = document.getElementById('valTrials');
    dom.valCrossings = document.getElementById('valCrossings');
    dom.valAvgCrossings = document.getElementById('valAvgCrossings');

    dom.hullReadoutCard = document.getElementById('hullReadoutCard');
    dom.hullCardTitle = document.getElementById('hullCardTitle');
    dom.valHullPerim = document.getElementById('valHullPerim');
    dom.hullModeBCol = document.getElementById('hullModeBCol');
    dom.hullModeACol = document.getElementById('hullModeACol');
    dom.valHullEst = document.getElementById('valHullEst');
    dom.valHalfPerim = document.getElementById('valHalfPerim');
    dom.valHullSub = document.getElementById('valHullSub');

    dom.chartLegend = document.getElementById('chartLegend');
    dom.legendHullEst = document.getElementById('legendHullEst');
    dom.legendHullTrue = document.getElementById('legendHullTrue');
    dom.chartCanvasWrap = document.getElementById('chartCanvasWrap');
    dom.chartCanvas = document.getElementById('chartCanvas');

    dom.formulaDisplay = document.getElementById('formulaDisplay');
    dom.appTooltip = document.getElementById('appTooltip');

    mainCtx = dom.mainCanvas.getContext('2d');
    chartCtx = dom.chartCanvas.getContext('2d');
  }

  /* ---------- Interactive Hover / Focus Tooltips ---------- */

  let activeTooltipEl = null;
  let activeTooltipSig = '';

  function getTooltipSpec(key) {
    const R = state.geometry.boundingRadius.toFixed(2);
    const D = state.D.toFixed(2);
    const piR = (Math.PI * state.geometry.boundingRadius).toFixed(4);

    switch (key) {
      case 'shape-needle':
        return {
          title: 'Unit Needle (Straight Segment)',
          tone: 'teal',
          lines: [
            'Line segment from <span class="tooltip-math">(−0.5, 0)</span> to <span class="tooltip-math">(0.5, 0)</span>, centered at the origin (1 segment).',
            'Exact length <span class="tooltip-math">L = 1.0000</span>. Its degenerate 1D rubber-band convex hull runs out and back, so <span class="tooltip-math">Perim(conv) = 2.0000</span>.',
            'Every hitting line crosses once (<span class="tooltip-math">n = 1</span>), ignoring zero-measure collinear lines.'
          ]
        };

      case 'shape-triangle':
        return {
          title: 'Unit Equilateral Triangle',
          tone: 'teal',
          lines: [
            'Closed triangle of side length <span class="tooltip-math">1</span>, centroid at <span class="tooltip-math">(0, 0)</span>, with vertices <span class="tooltip-math">(0, 1/√3)</span> and <span class="tooltip-math">(±0.5, −1/(2√3))</span> (circumradius <span class="tooltip-math">≈ 0.5774</span>).',
            'Exact perimeter <span class="tooltip-math">L = 3.0000</span>. Convex, so <span class="tooltip-math">Perim(conv) = 3.0000</span> and half-perimeter <span class="tooltip-math">δ<sub>mw</sub> = 1.5000</span>.'
          ]
        };

      case 'shape-square':
        return {
          title: 'Unit Square',
          tone: 'teal',
          lines: [
            'Closed axis-aligned square <span class="tooltip-math">[−0.5, 0.5] × [−0.5, 0.5]</span> of side length <span class="tooltip-math">1</span>, centered at <span class="tooltip-math">(0, 0)</span> (corner radius <span class="tooltip-math">√2/2 ≈ 0.7071</span>).',
            'Exact perimeter <span class="tooltip-math">L = 4.0000</span>. Convex, so <span class="tooltip-math">Perim(conv) = 4.0000</span> and half-perimeter <span class="tooltip-math">δ<sub>mw</sub> = 2.0000</span>.'
          ]
        };

      case 'shape-circle':
        return {
          title: 'Circle (Diameter 1)',
          tone: 'teal',
          lines: [
            'Regular <span class="tooltip-math">128</span>-gon inscribed in <span class="tooltip-math">x² + y² = 0.5²</span> (radius <span class="tooltip-math">r = 0.5</span>, diameter <span class="tooltip-math">d = 1</span>).',
            'Polygonal length <span class="tooltip-math">L = 128·sin(π/128) ≈ 3.1413</span> (smooth limit <span class="tooltip-math">π ≈ 3.1416</span>).',
            'Constant width <span class="tooltip-math">1</span> in every direction; convex, so <span class="tooltip-math">Perim(conv) = L</span>.'
          ]
        };

      case 'shape-reuleaux':
        return {
          title: 'Reuleaux Triangle (Width 1)',
          tone: 'teal',
          lines: [
            'Three <span class="tooltip-math">60°</span> circular arcs of radius <span class="tooltip-math">1</span> centered at the equilateral vertices <span class="tooltip-math">(0, 1/√3)</span> and <span class="tooltip-math">(±0.5, −1/(2√3))</span>.',
            'Discretized into <span class="tooltip-math">3 × 48 = 144</span> chords (<span class="tooltip-math">L ≈ 3.1415</span>; exact smooth perimeter <span class="tooltip-math">3·(π/3)·1 = π ≈ 3.1416</span>).',
            'Constant width <span class="tooltip-math">1</span>: by Barbier’s Theorem, it has the exact same perimeter as the diameter-<span class="tooltip-math">1</span> circle.'
          ]
        };

      case 'shape-pentagram':
        return {
          title: 'Pentagram (Outline Only)',
          tone: 'teal',
          lines: [
            'Regular non-convex 10-edge outline of a <span class="tooltip-math">{5/2}</span> pentagram inscribed in a unit-side regular pentagon: outer tip radius <span class="tooltip-math tooltip-nowrap">R<sub>out</sub> = 1/(2 sin 36°) ≈ 0.8507</span> and inner valley radius <span class="tooltip-math tooltip-nowrap">R<sub>in</sub> = R<sub>out</sub>/φ² ≈ 0.3249</span>.',
            'Exact length <span class="tooltip-math tooltip-nowrap">L = 10/φ ≈ 6.1803</span> (10 edges of length <span class="tooltip-math">1/φ</span>) vs. convex hull <span class="tooltip-math tooltip-nowrap">Perim(conv) = 5.0000</span>.',
            'Because the interior pentagon is omitted, lines cross <span class="tooltip-math">2</span> or <span class="tooltip-math">4</span> times, separating <span class="tooltip-math"><span class="hat">L</span></span> from 1-bit <span class="tooltip-math"><span class="hat">Hull</span></span>.'
          ]
        };

      case 'shape-pentagram-full':
        return {
          title: 'Full Pentagram (With Interior Lines)',
          tone: 'teal',
          lines: [
            'Classic unicursal <span class="tooltip-math">{5/2}</span> star formed by drawing all 5 straight diagonals (<span class="tooltip-math tooltip-nowrap">V<sub>0</sub> → V<sub>2</sub> → V<sub>4</sub> → V<sub>1</sub> → V<sub>3</sub> → V<sub>0</sub></span>) of the unit-side regular pentagon (<span class="tooltip-math tooltip-nowrap">R<sub>out</sub> ≈ 0.8507</span>).',
            'Exact length <span class="tooltip-math tooltip-nowrap">L = 5φ ≈ 8.0902</span>: the outline (<span class="tooltip-math tooltip-nowrap">10/φ ≈ 6.1803</span>) plus the 5 interior pentagon chords (<span class="tooltip-math tooltip-nowrap">5/φ² ≈ 1.9098</span>).',
            'Shares the exact same convex hull (<span class="tooltip-math tooltip-nowrap">Perim(conv) = 5.0000</span>) as the outline — so 1-bit <span class="tooltip-math"><span class="hat">Hull</span></span> stays at <span class="tooltip-math">5</span> while <span class="tooltip-math"><span class="hat">L</span></span> detects all interior lines!'
          ]
        };

      case 'shape-freehand':
        return {
          title: 'Freehand Noodle (Exact Polyline)',
          tone: 'teal',
          lines: [
            'Sketch one or more open/closed strokes directly on the canvas (toggle multi-stroke for a broken noodle).',
            'Pointer samples are filtered at world step <span class="tooltip-math">≥ 0.015</span> and smoothed with 1 pass of endpoint-preserving open Chaikin corner-cutting (<span class="tooltip-math tooltip-nowrap">Q = ¾P<sub>i</sub> + ¼P<sub>i+1</sub></span>, <span class="tooltip-math tooltip-nowrap">R = ¼P<sub>i</sub> + ¾P<sub>i+1</sub></span>).',
            'Both true length <span class="tooltip-math">L</span> and line crossings use that exact segment list — zero discretization bias.'
          ]
        };

      case 'metric-true-length':
        return {
          title: 'True Length (<em>L</em>)',
          tone: 'teal',
          lines: [
            'Exact Euclidean arc length <span class="tooltip-math tooltip-nowrap">L = ∑ ‖p<sub>i+1</sub> − p<sub>i</sub>‖</span> summed across every straight segment of the active shape or smoothed freehand strokes.',
            'Line-crossing tests run on this identical segment list so Monte Carlo estimates target <span class="tooltip-math">L</span> without discretization error.'
          ]
        };

      case 'metric-estimate':
        if (state.mode === 'crofton') {
          return {
            title: 'Crofton Estimate (<span class="hat">L</span>)',
            tone: 'accent',
            lines: [
              'Unbiased arc-length estimate from random Hesse-normal lines <span class="tooltip-math tooltip-nowrap">x cos θ + y sin θ = p</span> with <span class="tooltip-math tooltip-nowrap">θ ~ Unif[0, π)</span> and <span class="tooltip-math tooltip-nowrap">p ~ Unif[−R, R]</span> (here <span class="tooltip-math tooltip-nowrap">R = ' + R + '</span>, <span class="tooltip-math tooltip-nowrap">πR ≈ ' + piR + '</span>).',
              'Formula: <span class="tooltip-math tooltip-nowrap"><span class="hat">L</span> = π · R · (Total Crossings / N)</span>. Counts <em>every</em> crossing <span class="tooltip-math tooltip-nowrap">n(γ, ℓ)</span> (including <span class="tooltip-math">n = 2, 4, 6, …</span> on folds), so <span class="tooltip-math tooltip-nowrap">E[<span class="hat">L</span>] = L</span> even for non-convex or disconnected curves.',
              'The percentage below shows signed relative error: <span class="tooltip-math tooltip-nowrap">(<span class="hat">L</span> − L) / L</span>.'
            ]
          };
        }
        return {
          title: 'Buffon Estimate (<span class="hat">L</span>)',
          tone: 'accent',
          lines: [
            'Unbiased arc-length estimate from parallel planks spaced by <span class="tooltip-math tooltip-nowrap">D = ' + D + '</span> (uniform angle and uniform phase over a full period <span class="tooltip-math">[0, D)</span>).',
            'Formula: <span class="tooltip-math tooltip-nowrap"><span class="hat">L</span> = (π · D / 2) · (Total Crossings / N)</span>. By linearity of expectation over segments, <span class="tooltip-math tooltip-nowrap">E[crossings] = 2L / (πD)</span>, so <span class="tooltip-math tooltip-nowrap">E[<span class="hat">L</span>] = L</span> for any curve.',
            'The percentage below shows signed relative error: <span class="tooltip-math tooltip-nowrap">(<span class="hat">L</span> − L) / L</span>.'
          ]
        };

      case 'metric-trials':
        return {
          title: 'Tosses (<em>N</em>) &amp; Total Crossings',
          tone: 'teal',
          lines: [
            'Cumulative independent trials <span class="tooltip-math">N</span> and summed intersection count <span class="tooltip-math tooltip-nowrap">∑ n<sub>i</sub></span> across all trials since the last reset.',
            'The mean <span class="tooltip-math tooltip-nowrap">Avg = (∑ n<sub>i</sub>) / N</span> is multiplied by <span class="tooltip-math tooltip-nowrap">' + (state.mode === 'crofton' ? 'πR' : 'πD / 2') + '</span> to produce <span class="tooltip-math"><span class="hat">L</span></span>.'
          ]
        };

      case 'metric-hull':
        if (state.mode === 'crofton') {
          return {
            title: 'Hull Perimeter vs. 1-Bit Hit/Miss Estimate',
            tone: 'teal',
            lines: [
              '<span class="tooltip-math">Perim(conv)</span> is the exact perimeter of the rubber-band convex hull <span class="tooltip-math">conv(γ)</span> (Andrew’s 2D monotone chain on all vertices; out-and-back <span class="tooltip-math">2L</span> for a straight segment).',
              '<span class="tooltip-math tooltip-nowrap">1-Bit <span class="hat">Hull</span> = 2π · R · (Hits / N)</span> keeps only 1 bit per line (<span class="tooltip-math tooltip-nowrap">1[n ≥ 1]</span>, hit vs. miss) with <span class="tooltip-math tooltip-nowrap">R = ' + R + '</span>.',
              'For any <em>connected</em> curve inside <span class="tooltip-math tooltip-nowrap">B(0, R)</span>, every hitting line enters and exits <span class="tooltip-math">conv(γ)</span> twice, so <span class="tooltip-math tooltip-nowrap">E[<span class="hat">Hull</span>] = Perim(conv)</span>. Disconnected pieces let lines slip through gaps (<span class="tooltip-math tooltip-nowrap">E[<span class="hat">Hull</span>] ≤ Perim(conv)</span>).'
            ]
          };
        }
        return {
          title: 'Rubber-Band Convex Hull & Half-Perimeter',
          tone: 'teal',
          lines: [
            '<span class="tooltip-math">Perim(conv)</span> is the exact perimeter of the rubber-band convex hull <span class="tooltip-math">conv(γ)</span> (Andrew’s 2D monotone chain on all vertices; out-and-back <span class="tooltip-math">2L</span> for a straight segment).',
            '<span class="tooltip-math">Half-Perim δ<sub>mw</sub> = ½ Perim(conv)</span> is the normalized mean-width diversity, equal to the Crofton measure <span class="tooltip-math">μ(L(conv))</span> of all lines hitting the hull.',
            'Comparing <span class="tooltip-math">L</span> against <span class="tooltip-math">Perim(conv)</span> reveals any non-convex excess length tucked inside the hull.'
          ]
        };

      case 'toggle-coords':
        return {
          title: 'Coordinate Geometry Overlay',
          tone: 'teal',
          lines: [
            'Illustrates the two random coordinates generated for the latest (top) displayed line directly on the arena.',
            'Shows the angle <span class="tooltip-math">θ</span> of the normal ray from the origin in degrees and π-radians, plus the signed perpendicular offset (<span class="tooltip-math">p</span>, <span class="tooltip-math">φ</span>, or <span class="tooltip-math">y</span>) and right-angle mark.'
          ]
        };

      case 'zmode-density':
        return {
          title: '3D Sampling Density f(θ, p)',
          tone: 'teal',
          lines: [
            'Boundary-corrected 2D Gaussian kernel density estimate over all generated coordinate pairs.',
            'Because coordinates are sampled uniformly over the rectangle, this smooth surface converges to the flat dashed reference plane at <span class="tooltip-math tooltip-nowrap">f = 1 / Area</span>.'
          ]
        };

      case 'zmode-crossings':
        return {
          title: '3D Crossing-Count Surface n(θ, p)',
          tone: 'accent',
          lines: [
            'Smoothed Nadaraya–Watson surface estimating the average intersection count <span class="tooltip-math tooltip-nowrap">n(γ, ℓ)</span> at each coordinate pair.',
            'By the Cauchy–Crofton identity, the volume under this surface equals <span class="tooltip-math tooltip-nowrap">2 · L(γ)</span>.'
          ]
        };

      default:
        return null;
    }
  }

  function renderTooltipContent(spec) {
    dom.appTooltip.classList.toggle('is-teal', spec.tone === 'teal');
    const bodyHtml = spec.lines.map((line) => '<p>' + line + '</p>').join('');
    dom.appTooltip.innerHTML =
      '<div class="tooltip-title">' + spec.title + '</div>' +
      '<div class="tooltip-body">' + bodyHtml + '</div>';
  }

  function positionTooltip(anchor) {
    const tip = dom.appTooltip;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 10;

    // Reset max-width comfortably within narrow screens
    tip.style.maxWidth = Math.min(410, vw - 2 * margin) + 'px';
    const tipRect = tip.getBoundingClientRect();
    const tw = tipRect.width;
    const th = tipRect.height;

    let left = rect.left + rect.width * 0.5 - tw * 0.5;
    left = Math.max(margin, Math.min(vw - tw - margin, left));

    // Prefer above the anchor; flip below if there is not enough room
    let top = rect.top - th - gap;
    if (top < margin) {
      top = rect.bottom + gap;
    }
    if (top + th > vh - margin) {
      top = Math.max(margin, vh - th - margin);
    }

    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
  }

  function showTooltipFor(el) {
    if (!dom.appTooltip || !el) return;
    const key = el.getAttribute('data-tooltip-key');
    const spec = getTooltipSpec(key);
    if (!spec) return;

    if (activeTooltipEl && activeTooltipEl !== el) {
      activeTooltipEl.removeAttribute('aria-describedby');
    }
    activeTooltipEl = el;
    activeTooltipSig = key + '|' + state.mode + '|' + state.D.toFixed(2) + '|' + state.geometry.boundingRadius.toFixed(2);
    el.setAttribute('aria-describedby', 'appTooltip');

    renderTooltipContent(spec);
    dom.appTooltip.hidden = false;
    positionTooltip(el);
    dom.appTooltip.classList.add('is-visible');
  }

  function refreshActiveTooltip() {
    if (!activeTooltipEl || !dom.appTooltip || dom.appTooltip.hidden) return;
    const key = activeTooltipEl.getAttribute('data-tooltip-key');
    const sig = key + '|' + state.mode + '|' + state.D.toFixed(2) + '|' + state.geometry.boundingRadius.toFixed(2);
    if (sig === activeTooltipSig) return;
    activeTooltipSig = sig;
    const spec = getTooltipSpec(key);
    if (!spec) return;
    renderTooltipContent(spec);
    positionTooltip(activeTooltipEl);
  }

  function hideTooltip() {
    if (!dom.appTooltip) return;
    dom.appTooltip.classList.remove('is-visible');
    dom.appTooltip.hidden = true;
    if (activeTooltipEl) {
      activeTooltipEl.removeAttribute('aria-describedby');
      activeTooltipEl = null;
      activeTooltipSig = '';
    }
  }

  /* ---------- View / Coordinate Helpers ---------- */

  function getViewHalf() {
    if (state.isDrawing && state.lockedViewHalf !== null) {
      return state.lockedViewHalf;
    }
    const g = state.geometry;
    if (state.mode === 'crofton') {
      return Math.max(BASE_VIEW_HALF, g.boundingRadius + 0.12);
    }
    if (state.perspective === 'toss-noodle') {
      return Math.max(BASE_VIEW_HALF, g.maxRadius + state.D * 0.5 + 0.12);
    }
    return Math.max(BASE_VIEW_HALF, g.maxRadius + 0.15);
  }

  function worldToScreen(wx, wy, viewHalf) {
    const scale = Math.min(mainSize.w, mainSize.h) / (2 * viewHalf);
    return {
      x: mainSize.w * 0.5 + wx * scale,
      y: mainSize.h * 0.5 - wy * scale,
      scale
    };
  }

  function screenToWorld(sx, sy, viewHalf) {
    const scale = Math.min(mainSize.w, mainSize.h) / (2 * viewHalf);
    return {
      x: (sx - mainSize.w * 0.5) / scale,
      y: -(sy - mainSize.h * 0.5) / scale
    };
  }

  function speedSliderToRate(val) {
    const t = Math.max(0, Math.min(1, Number(val) / 100));
    const raw = 2 * Math.pow(1500 / 2, t);
    if (raw < 10) return Math.round(raw);
    if (raw < 100) return Math.round(raw / 5) * 5;
    return Math.round(raw / 25) * 25;
  }

  function formatInt(n) {
    return Math.round(n).toLocaleString('en-US');
  }

  function formatSignedPct(pct) {
    if (pct === null || !Number.isFinite(pct)) return '—';
    const sign = pct > 0 ? '+' : pct < 0 ? '−' : '';
    return sign + Math.abs(pct).toFixed(2) + '%';
  }

  /* ---------- Canvas Resizing (HiDPI) ---------- */

  function resizeCanvas(canvas, ctx, wrap, store) {
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    store.w = w;
    store.h = h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resizeAll() {
    resizeCanvas(dom.mainCanvas, mainCtx, dom.mainCanvasWrap, mainSize);
    resizeCanvas(dom.chartCanvas, chartCtx, dom.chartCanvasWrap, chartSize);
    renderMainCanvas();
    renderChartCanvas();
  }

  /* ---------- Simulation Logic ---------- */

  function stopAutoRun() {
    state.autoRunning = false;
    state.trialAccumulator = 0;
    state.lastFrameTs = 0;
    if (state.rafId !== null) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    dom.btnAutoRun.classList.remove('is-running');
    dom.btnAutoRun.textContent = 'Auto-Run';
    dom.btnAutoRun.setAttribute('aria-pressed', 'false');
  }

  function startAutoRun() {
    if (state.geometry.segments.length === 0) return;
    if (state.autoRunning) return;
    state.autoRunning = true;
    state.lastFrameTs = 0;
    state.trialAccumulator = 0;
    dom.btnAutoRun.classList.add('is-running');
    dom.btnAutoRun.textContent = 'Pause';
    dom.btnAutoRun.setAttribute('aria-pressed', 'true');
    state.rafId = window.requestAnimationFrame(autoRunTick);
  }

  function toggleAutoRun() {
    if (state.autoRunning) {
      stopAutoRun();
    } else {
      startAutoRun();
    }
  }

  function autoRunTick(ts) {
    if (!state.autoRunning) return;
    if (state.lastFrameTs === 0) {
      state.lastFrameTs = ts;
    }
    const dt = Math.min(0.1, Math.max(0, (ts - state.lastFrameTs) / 1000));
    state.lastFrameTs = ts;
    const rate = speedSliderToRate(dom.speedSlider.value);
    state.trialAccumulator += rate * dt;
    const count = Math.floor(state.trialAccumulator);
    if (count > 0) {
      state.trialAccumulator -= count;
      runBatch(count, false);
    }
    state.rafId = window.requestAnimationFrame(autoRunTick);
  }

  function recordHistoryPoint() {
    const est = computeEstimates({
      mode: state.mode,
      D: state.D,
      R: state.geometry.boundingRadius,
      totalTrials: state.totalTrials,
      totalCrossings: state.totalCrossings,
      totalHits: state.totalHits,
      totalLength: state.geometry.totalLength,
      hullPerimeter: state.geometry.hullPerimeter
    });
    if (est.lHat === null) return;
    state.history.push({ n: state.totalTrials, lHat: est.lHat, hullHat: est.hullHat });
    while (state.history.length > MAX_HISTORY_POINTS) {
      state.historyStep *= 2;
      const step = state.historyStep;
      state.history = state.history.filter((pt) => pt.n % step === 0);
    }
  }

  function runSingleTrial(collectPoints, viewHalf) {
    if (state.mode === 'plank') {
      if (state.perspective === 'drop-floor') {
        return runPlankTrialDropFloor(state.geometry, state.D, Math.random, collectPoints);
      }
      return runPlankTrialTossNoodle(state.geometry, state.D, Math.random, collectPoints, viewHalf);
    }
    return runCroftonTrial(state.geometry, state.geometry.boundingRadius, Math.random, collectPoints);
  }

  function runBatch(count, emphasizeSingle) {
    if (state.geometry.segments.length === 0 || count <= 0) return;
    const viewHalf = getViewHalf();
    const trailStart = state.mode === 'crofton' ? Math.max(0, count - 4) : count;
    let lastTrialResult = null;

    for (let i = 0; i < count; i += 1) {
      const isLast = i === count - 1;
      const collect = isLast || (state.mode === 'plank' && state.perspective === 'toss-noodle' && i >= count - 3);
      const res = runSingleTrial(collect, viewHalf);
      state.totalTrials += 1;
      state.totalCrossings += res.crossings;
      if (res.hit) state.totalHits += 1;

      const sampleU = res.theta;
      const sampleV = res.kind === 'crofton' ? res.p : (res.kind === 'plank-drop' ? res.phi : res.yShift);
      recordDistributionSample(state.distTracker, sampleU, sampleV, res.crossings, Math.random);

      if (state.mode === 'crofton' && i >= trailStart) {
        state.lineTrail.push({ theta: res.theta, p: res.p, hit: res.hit });
        if (state.lineTrail.length > MAX_LINE_TRAIL) {
          state.lineTrail.shift();
        }
      }

      if (state.mode === 'plank' && state.perspective === 'toss-noodle' && collect && !isLast) {
        state.tossedTrail.push(res.transformedStrokes);
        if (state.tossedTrail.length > MAX_TOSSED_TRAIL) {
          state.tossedTrail.shift();
        }
      }

      if (state.totalTrials % state.historyStep === 0) {
        recordHistoryPoint();
      }
      if (isLast) {
        lastTrialResult = res;
      }
    }

    if (state.mode === 'plank' && state.perspective === 'toss-noodle' && state.lastTrial && state.lastTrial.transformedStrokes) {
      if (count === 1) {
        state.tossedTrail.push(state.lastTrial.transformedStrokes);
        if (state.tossedTrail.length > MAX_TOSSED_TRAIL) {
          state.tossedTrail.shift();
        }
      }
    }

    state.lastTrial = lastTrialResult;
    updateReadouts(Boolean(emphasizeSingle));
    renderMainCanvas();
    renderChartCanvas();
  }

  function resetTosses() {
    stopAutoRun();
    state.totalTrials = 0;
    state.totalCrossings = 0;
    state.totalHits = 0;
    state.history = [];
    state.historyStep = 1;
    state.lastTrial = null;
    state.lineTrail = [];
    state.tossedTrail = [];
    state.distTracker = createDistributionTracker(
      getCoordDomain(state.mode, state.perspective, state.D, state.geometry.boundingRadius)
    );
    dom.lastTossBadge.classList.remove('pulse');
    updateReadouts(false);
    renderMainCanvas();
    renderChartCanvas();
  }

  function syncStageViewUi() {
    const is3d = state.stageView === '3d';
    dom.view2dBtn.classList.toggle('is-active', !is3d);
    dom.view2dBtn.setAttribute('aria-selected', String(!is3d));
    dom.view3dBtn.classList.toggle('is-active', is3d);
    dom.view3dBtn.setAttribute('aria-selected', String(is3d));
    dom.stage2dTools.hidden = is3d;
    dom.stage3dTools.hidden = !is3d;
    document.body.classList.toggle('view-3d', is3d);
    if (!is3d) {
      state.isOrbiting = false;
      state.orbitPointerId = null;
      document.body.classList.remove('is-orbiting');
    }
    dom.zModeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.zmode === state.zMode);
    });
  }

  function setStageView(view) {
    if (view === state.stageView) return;
    state.stageView = view;
    syncStageViewUi();
    updateReadouts(false);
    renderMainCanvas();
  }

  function setZMode(zMode) {
    if (zMode === state.zMode) return;
    state.zMode = zMode;
    syncStageViewUi();
    updateReadouts(false);
    renderMainCanvas();
  }

  function reset3dView() {
    state.camera.yaw = DEFAULT_CAMERA.yaw;
    state.camera.pitch = DEFAULT_CAMERA.pitch;
    renderMainCanvas();
  }

  function selectPreset(presetId) {
    state.activePreset = presetId;
    if (presetId === 'freehand') {
      if (state.stageView === '3d') {
        state.stageView = '2d';
        syncStageViewUi();
      }
      state.geometry = buildGeometry(state.freehandStrokes);
      document.body.classList.add('draw-mode');
    } else {
      state.geometry = buildGeometry(createPresetStrokes(presetId));
      document.body.classList.remove('draw-mode');
    }
    state.isDrawing = false;
    state.currentRawStroke = [];
    state.lockedViewHalf = null;
    updatePresetUi();
    resetTosses();
  }

  function syncModeUi() {
    const mode = state.mode;
    dom.modePlankBtn.classList.toggle('is-active', mode === 'plank');
    dom.modePlankBtn.setAttribute('aria-selected', String(mode === 'plank'));
    dom.modeCroftonBtn.classList.toggle('is-active', mode === 'crofton');
    dom.modeCroftonBtn.setAttribute('aria-selected', String(mode === 'crofton'));
    dom.plankControls.hidden = mode !== 'plank';
    dom.croftonControls.hidden = mode !== 'crofton';
    dom.legendHullEst.hidden = mode !== 'crofton';
    dom.legendHullTrue.hidden = mode !== 'crofton';
  }

  function setMode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    syncModeUi();
    resetTosses();
  }

  function setPlankSpacing(val) {
    const num = Math.round(Math.min(1.0, Math.max(0.25, Number(val))) * 4) / 4;
    if (!Number.isFinite(num)) return;
    state.D = num;
    dom.plankSpacingRange.value = num.toFixed(2);
    dom.plankSpacingReadout.textContent = 'D = ' + num.toFixed(2);
    dom.spacingButtons.forEach((btn) => {
      const target = Number(btn.dataset.spacing);
      btn.classList.toggle('is-active', Math.abs(target - num) < 1e-6);
    });
    resetTosses();
  }

  function setPerspective(perspective) {
    if (perspective === state.perspective) return;
    state.perspective = perspective;
    dom.perspectiveButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.perspective === perspective);
    });
    resetTosses();
  }

  function clearDrawing() {
    state.freehandStrokes = [];
    state.currentRawStroke = [];
    state.isDrawing = false;
    state.lockedViewHalf = null;
    if (state.activePreset === 'freehand') {
      state.geometry = buildGeometry([]);
    }
    updatePresetUi();
    resetTosses();
  }

  /* ---------- UI Updates ---------- */

  function updatePresetUi() {
    dom.presetButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.preset === state.activePreset);
    });
    const inFreehand = state.activePreset === 'freehand';
    dom.freehandToolbar.hidden = !inFreehand;
    const pieces = state.freehandStrokes.filter((s) => s.length >= 2).length;
    dom.strokeCountBadge.textContent = pieces === 1 ? '1 piece' : pieces + ' pieces';
    dom.drawPromptOverlay.hidden = !(inFreehand && state.geometry.segments.length === 0 && !state.isDrawing);
  }

  function pulseLastTossBadge() {
    dom.lastTossBadge.classList.remove('pulse');
    void dom.lastTossBadge.offsetWidth;
    dom.lastTossBadge.classList.add('pulse');
  }

  function updateReadouts(pulse) {
    const g = state.geometry;
    const hasGeom = g.segments.length > 0;
    const R = g.boundingRadius;
    const est = computeEstimates({
      mode: state.mode,
      D: state.D,
      R,
      totalTrials: state.totalTrials,
      totalCrossings: state.totalCrossings,
      totalHits: state.totalHits,
      totalLength: g.totalLength,
      hullPerimeter: g.hullPerimeter
    });

    // Enable/disable action buttons based on geometry
    [dom.btnToss1, dom.btnToss10, dom.btnToss100, dom.btnToss1000, dom.btnAutoRun].forEach((b) => {
      b.disabled = !hasGeom;
    });
    if (!hasGeom && state.autoRunning) stopAutoRun();

    // Prompt overlay
    dom.drawPromptOverlay.hidden = !(state.stageView === '2d' && state.activePreset === 'freehand' && !hasGeom && !state.isDrawing);
    const pieceCount = g.pieceCount;
    dom.strokeCountBadge.textContent = pieceCount === 1 ? '1 piece' : pieceCount + ' pieces';

    // Stage badges
    const domain = getCoordDomain(state.mode, state.perspective, state.D, R);
    if (state.stageView === '3d') {
      const zLabel = state.zMode === 'density'
        ? 'Density f(' + domain.uLabel + ', ' + domain.vLabel + ')'
        : 'Crossings n(' + domain.uLabel + ', ' + domain.vLabel + ')';
      dom.stageInfoBadge.textContent = '3D · ' + zLabel;
    } else if (state.mode === 'plank') {
      const pLabel = state.perspective === 'drop-floor' ? 'Drop Floor' : 'Toss Noodle';
      dom.stageInfoBadge.textContent = 'Plank Floor · D = ' + state.D.toFixed(2) + ' · ' + pLabel;
    } else {
      dom.stageInfoBadge.textContent = 'Cauchy–Crofton · R = ' + R.toFixed(2);
    }
    dom.croftonRadiusReadout.textContent = 'R = ' + R.toFixed(2);
    dom.autoExpandBadge.hidden = !g.isExpanded;

    // Bottom-left coordinate / 3D summary pill
    if (state.stageView === '3d') {
      const nTotal = state.distTracker.totalCount;
      const shown = Math.min(nTotal, MAX_SCATTER_DRAW);
      dom.coordReadoutBadge.hidden = false;
      if (nTotal === 0) {
        dom.coordReadoutBadge.textContent = '0 points · Drag to rotate';
      } else if (nTotal > shown) {
        dom.coordReadoutBadge.textContent = 'Showing ' + formatInt(shown) + ' of ' + formatInt(nTotal) + ' pts · Drag to rotate';
      } else {
        dom.coordReadoutBadge.textContent = formatInt(nTotal) + (nTotal === 1 ? ' point' : ' points') + ' · Drag to rotate';
      }
    } else if (state.showCoords && state.lastTrial && state.totalTrials > 0) {
      const t = state.lastTrial;
      const vVal = t.kind === 'crofton' ? t.p : (t.kind === 'plank-drop' ? t.phi : t.yShift);
      const sign = t.kind === 'plank-drop' ? '' : (vVal > 0 ? '+' : vVal < 0 ? '−' : '');
      const vStr = sign + Math.abs(vVal).toFixed(2);
      dom.coordReadoutBadge.hidden = false;
      dom.coordReadoutBadge.textContent = 'θ = ' + formatAngleDegPi(t.theta) + ' · ' + domain.vLabel + ' = ' + vStr;
    } else {
      dom.coordReadoutBadge.hidden = true;
    }

    if (!state.lastTrial || state.totalTrials === 0) {
      dom.lastTossBadge.className = 'stage-hud stage-hud-right is-idle';
      dom.lastTossBadge.textContent = hasGeom ? 'Ready — press +1 Toss' : 'Sketch a noodle first';
    } else {
      const n = state.lastTrial.crossings;
      const word = n === 1 ? 'crossing' : 'crossings';
      if (state.mode === 'crofton') {
        dom.lastTossBadge.className = 'stage-hud stage-hud-right ' + (n > 0 ? 'is-hit' : 'is-miss');
        dom.lastTossBadge.textContent = (n > 0 ? 'Hit · ' : 'Miss · ') + n + ' ' + word;
      } else {
        dom.lastTossBadge.className = 'stage-hud stage-hud-right ' + (n > 0 ? 'is-hit' : 'is-miss');
        dom.lastTossBadge.textContent = 'Last toss: ' + n + ' ' + word;
      }
      if (pulse) pulseLastTossBadge();
    }

    // Main numeric cards
    const meta = PRESET_META[state.activePreset] || PRESET_META.freehand;
    dom.valTrueLength.textContent = hasGeom ? g.totalLength.toFixed(4) : '0.0000';
    if (state.activePreset === 'freehand') {
      dom.subTrueLength.textContent = hasGeom
        ? pieceCount + (pieceCount === 1 ? ' stroke' : ' strokes') + ' · ' + g.segments.length + ' segs'
        : 'Draw on canvas';
    } else {
      dom.subTrueLength.textContent = meta.note;
    }

    dom.labelEstimate.innerHTML = state.mode === 'plank'
      ? 'Buffon Estimate (<span class="hat">L</span>)'
      : 'Crofton Estimate (<span class="hat">L</span>)';

    if (est.lHat === null) {
      dom.valEstimate.textContent = '—';
      dom.valRelError.textContent = 'No tosses yet';
      dom.valRelError.className = 'metric-sub error-badge';
      dom.valAvgCrossings.textContent = 'Avg crossings / toss: —';
    } else {
      dom.valEstimate.textContent = est.lHat.toFixed(4);
      const errStr = formatSignedPct(est.relErrorPct);
      dom.valRelError.textContent = errStr + ' vs. true L';
      const absErr = est.relErrorPct !== null ? Math.abs(est.relErrorPct) : 99;
      dom.valRelError.className = 'metric-sub error-badge ' + (absErr <= 2.5 ? 'is-good' : 'is-warn');
      dom.valAvgCrossings.textContent = 'Avg crossings / toss: ' + est.avgCrossings.toFixed(3);
    }

    dom.valTrials.textContent = formatInt(state.totalTrials);
    dom.valCrossings.textContent = formatInt(state.totalCrossings);

    // Hull / Mode B card
    const showHullCard = state.showHull || state.mode === 'crofton';
    dom.hullReadoutCard.hidden = !showHullCard;
    dom.readoutGrid.classList.toggle('has-hull', showHullCard);

    if (showHullCard) {
      dom.valHullPerim.textContent = hasGeom ? g.hullPerimeter.toFixed(4) : '—';
      if (state.mode === 'crofton') {
        dom.hullCardTitle.textContent = 'Hull Perimeter vs. 1-Bit Hit/Miss';
        dom.hullModeBCol.hidden = false;
        dom.hullModeACol.hidden = true;
        if (est.hullHat === null) {
          dom.valHullEst.textContent = '—';
          dom.valHullSub.textContent = pieceCount > 1
            ? 'Disconnected noodle: 1-bit detects conv hull gaps'
            : 'Hits = 0 / 0 · 2πR·P(hit) estimates Perim(conv)';
        } else {
          dom.valHullEst.textContent = est.hullHat.toFixed(4);
          const pct = (est.hitRate * 100).toFixed(1) + '%';
          const err = formatSignedPct(est.hullRelErrorPct);
          dom.valHullSub.textContent = 'Hits: ' + formatInt(state.totalHits) + ' (' + pct + ') · ' + err +
            (pieceCount > 1 ? ' · gap-sensitive!' : '');
        }
      } else {
        dom.hullCardTitle.textContent = 'Rubber-Band Convex Hull';
        dom.hullModeBCol.hidden = true;
        dom.hullModeACol.hidden = false;
        dom.valHalfPerim.textContent = hasGeom ? (g.hullPerimeter * 0.5).toFixed(4) : '—';
        if (!hasGeom) {
          dom.valHullSub.textContent = 'Draw to compare L and Perim(conv)';
        } else {
          const excess = g.totalLength - g.hullPerimeter;
          if (excess > 1e-3) {
            dom.valHullSub.textContent = 'Non-convex excess: L − Perim(conv) = +' + excess.toFixed(4);
          } else if (g.hullPerimeter > g.totalLength + 1e-3) {
            dom.valHullSub.textContent = 'Open/broken curve: out-and-back rubber band';
          } else {
            dom.valHullSub.textContent = 'Convex closed curve: L = Perim(conv)';
          }
        }
      }
    }

    // Formula footer
    if (state.mode === 'plank') {
      const base = '<span class="formula-eq"><span class="hat">L</span> = (&pi; &middot; <em>D</em> / 2) &middot; (Crossings / Tosses)</span>';
      if (state.totalTrials > 0 && est.lHat !== null) {
        const sub = '<span class="formula-sub">(&pi; &middot; ' + state.D.toFixed(2) + ' / 2) &middot; (' +
          formatInt(state.totalCrossings) + ' / ' + formatInt(state.totalTrials) + ') = <strong>' +
          est.lHat.toFixed(4) + '</strong></span>';
        dom.formulaDisplay.innerHTML = base + sub;
      } else {
        dom.formulaDisplay.innerHTML = base + '<span class="formula-sub"><em>D</em> = ' + state.D.toFixed(2) +
          ' &middot; Press <strong>+1 Toss</strong> or <strong>Auto-Run</strong> to sample</span>';
      }
    } else {
      const eq = '<span class="formula-eq"><span class="hat">L</span> = &pi;<em>R</em> &middot; (Crossings / Lines)' +
        ' <span class="formula-sep">|</span> <span class="hat">Hull</span> = 2&pi;<em>R</em> &middot; (Hits / Lines)</span>';
      if (state.totalTrials > 0 && est.lHat !== null) {
        const sub = '<span class="formula-sub"><em>R</em> = ' + R.toFixed(2) +
          ' &middot; <span class="hat">L</span> = <strong>' + est.lHat.toFixed(4) + '</strong>' +
          ' &middot; <span class="hat">Hull</span> = <strong>' + est.hullHat.toFixed(4) + '</strong></span>';
        dom.formulaDisplay.innerHTML = eq + sub;
      } else {
        dom.formulaDisplay.innerHTML = eq + '<span class="formula-sub"><em>R</em> = ' + R.toFixed(2) +
          ' &middot; Single random line counts all crossings vs. 1-bit hit/miss</span>';
      }
    }

    refreshActiveTooltip();
  }

  /* ---------- Main Canvas Drawing ---------- */

  function drawLineNormalToScreen(ctx, theta, p, viewHalf, strokeStyle, lineWidth, dash) {
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const span = viewHalf * 2.2;
    const x0 = p * ct;
    const y0 = p * st;
    const dx = -st;
    const dy = ct;
    const a = worldToScreen(x0 - dx * span, y0 - dy * span, viewHalf);
    const b = worldToScreen(x0 + dx * span, y0 + dy * span, viewHalf);
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawStrokes(ctx, strokes, viewHalf, strokeStyle, lineWidth, alpha) {
    if (!strokes || strokes.length === 0) return;
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let s = 0; s < strokes.length; s += 1) {
      const pts = strokes[s];
      if (pts.length < 2) continue;
      ctx.beginPath();
      const first = worldToScreen(pts[0].x, pts[0].y, viewHalf);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length; i += 1) {
        const sc = worldToScreen(pts[i].x, pts[i].y, viewHalf);
        ctx.lineTo(sc.x, sc.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHullOverlay(ctx, hull, viewHalf) {
    if (!hull || hull.length < 2) return;
    ctx.save();
    ctx.beginPath();
    const p0 = worldToScreen(hull[0].x, hull[0].y, viewHalf);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < hull.length; i += 1) {
      const pt = worldToScreen(hull[i].x, hull[i].y, viewHalf);
      ctx.lineTo(pt.x, pt.y);
    }
    if (hull.length >= 3) {
      ctx.closePath();
      ctx.fillStyle = 'rgba(30, 127, 116, 0.10)';
      ctx.fill();
    }
    ctx.strokeStyle = COLORS.teal;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.restore();
  }

  function drawCrossingDots(ctx, points, viewHalf) {
    if (!points || points.length === 0) return;
    for (let i = 0; i < points.length; i += 1) {
      const sc = worldToScreen(points[i].x, points[i].y, viewHalf);
      // Soft terracotta outer glow
      ctx.save();
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 11.5, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(200, 90, 50, 0.24)';
      ctx.fill();

      // White halo ring for high contrast against navy & plank lines
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 6.8, 0, 2 * Math.PI);
      ctx.fillStyle = '#FFFDF9';
      ctx.fill();

      // Solid terracotta core
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 4.9, 0, 2 * Math.PI);
      ctx.fillStyle = COLORS.accent;
      ctx.fill();
      ctx.restore();
    }
  }

  function drawScaleBarAndAxes(ctx, viewHalf) {
    const w = mainSize.w;
    const h = mainSize.h;
    const origin = worldToScreen(0, 0, viewHalf);

    // Subtle origin axes
    ctx.save();
    ctx.strokeStyle = 'rgba(27, 54, 93, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, origin.y);
    ctx.lineTo(w, origin.y);
    ctx.moveTo(origin.x, 0);
    ctx.lineTo(origin.x, h);
    ctx.stroke();

    // Scale bar: 1.0 unit
    const barPx = 1.0 * origin.scale;
    const xRight = w - 18;
    const xLeft = xRight - barPx;
    const yBar = h - 18;
    ctx.strokeStyle = 'rgba(27, 54, 93, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xLeft, yBar - 4);
    ctx.lineTo(xLeft, yBar + 4);
    ctx.moveTo(xLeft, yBar);
    ctx.lineTo(xRight, yBar);
    ctx.moveTo(xRight, yBar - 4);
    ctx.lineTo(xRight, yBar + 4);
    ctx.stroke();

    ctx.font = '700 12px ' + getComputedStyle(document.body).fontFamily;
    ctx.fillStyle = 'rgba(27, 54, 93, 0.78)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('1.0 unit', (xLeft + xRight) * 0.5, yBar - 4);
    ctx.restore();
  }

  function drawPlankBackgroundDropFloor(ctx, viewHalf) {
    const D = state.D;
    const hasLast = state.lastTrial && state.lastTrial.kind === 'plank-drop';
    const theta = hasLast ? state.lastTrial.theta : Math.PI * 0.5;
    const phi = hasLast ? state.lastTrial.phi : 0;
    const maxDist = viewHalf * Math.SQRT2 + D;
    const kMin = Math.floor((-maxDist - phi) / D) - 1;
    const kMax = Math.ceil((maxDist - phi) / D) + 1;

    // Subtle alternating wood-plank bands on the latest drop
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const span = viewHalf * 2.4;
    for (let k = kMin; k <= kMax; k += 1) {
      if (Math.abs(k) % 2 === 0) {
        const p1 = phi + k * D;
        const p2 = phi + (k + 1) * D;
        const c1 = worldToScreen(p1 * ct + (-st) * span, p1 * st + ct * span, viewHalf);
        const c2 = worldToScreen(p1 * ct - (-st) * span, p1 * st - ct * span, viewHalf);
        const c3 = worldToScreen(p2 * ct - (-st) * span, p2 * st - ct * span, viewHalf);
        const c4 = worldToScreen(p2 * ct + (-st) * span, p2 * st + ct * span, viewHalf);
        ctx.save();
        ctx.fillStyle = hasLast ? 'rgba(235, 226, 209, 0.42)' : 'rgba(235, 226, 209, 0.25)';
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.lineTo(c4.x, c4.y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    const lineColor = hasLast ? 'rgba(130, 114, 92, 0.72)' : 'rgba(130, 114, 92, 0.36)';
    for (let k = kMin; k <= kMax; k += 1) {
      drawLineNormalToScreen(ctx, theta, phi + k * D, viewHalf, lineColor, hasLast ? 1.8 : 1.2, hasLast ? null : [5, 5]);
    }
  }

  function drawPlankBackgroundFixedHorizontal(ctx, viewHalf) {
    const D = state.D;
    const kMin = Math.floor(-viewHalf / D) - 1;
    const kMax = Math.ceil(viewHalf / D) + 1;
    const w = mainSize.w;

    for (let k = kMin; k <= kMax; k += 1) {
      const yTop = worldToScreen(0, (k + 1) * D, viewHalf).y;
      const yBot = worldToScreen(0, k * D, viewHalf).y;
      if (Math.abs(k) % 2 === 0) {
        ctx.fillStyle = 'rgba(235, 226, 209, 0.46)';
        ctx.fillRect(0, yTop, w, yBot - yTop);
      }
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(130, 114, 92, 0.78)';
    ctx.lineWidth = 1.9;
    for (let k = kMin; k <= kMax; k += 1) {
      const y = worldToScreen(0, k * D, viewHalf).y;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCroftonBackdrop(ctx, viewHalf) {
    const R = state.geometry.boundingRadius;
    const center = worldToScreen(0, 0, viewHalf);
    const radiusPx = R * center.scale;

    // Subtle cream tint inside bounding circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusPx, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(239, 233, 220, 0.36)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 96, 109, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 6]);
    ctx.stroke();
    ctx.restore();

    // Label R near top-left edge of circle
    const labelAngle = 2.38;
    const lx = center.x + (radiusPx + 14) * Math.cos(labelAngle);
    const ly = center.y - (radiusPx + 14) * Math.sin(labelAngle);
    ctx.save();
    ctx.font = '700 12px ' + getComputedStyle(document.body).fontFamily;
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('R = ' + R.toFixed(2), lx, ly);
    ctx.restore();

    // Trail of recent lines
    const len = state.lineTrail.length;
    for (let i = 0; i < len; i += 1) {
      const entry = state.lineTrail[i];
      // Skip duplicating the exact latest line drawn boldly below
      if (i === len - 1 && state.lastTrial && state.lastTrial.kind === 'crofton') continue;
      const age = (i + 1) / Math.max(1, len);
      if (entry.hit) {
        drawLineNormalToScreen(ctx, entry.theta, entry.p, viewHalf, 'rgba(30, 127, 116, ' + (0.09 + 0.19 * age).toFixed(3) + ')', 1.25, null);
      } else {
        drawLineNormalToScreen(ctx, entry.theta, entry.p, viewHalf, 'rgba(107, 119, 133, ' + (0.07 + 0.12 * age).toFixed(3) + ')', 1.0, null);
      }
    }

    // Latest random line highlighted
    if (state.lastTrial && state.lastTrial.kind === 'crofton') {
      const t = state.lastTrial;
      if (t.hit) {
        drawLineNormalToScreen(ctx, t.theta, t.p, viewHalf, 'rgba(200, 90, 50, 0.28)', 6.5, null);
        drawLineNormalToScreen(ctx, t.theta, t.p, viewHalf, COLORS.accent, 2.4, null);
      } else {
        drawLineNormalToScreen(ctx, t.theta, t.p, viewHalf, COLORS.slate, 2.0, [8, 6]);
      }
    }
  }

  /* ---------- Coordinate Geometry Overlay (2D Arena) ---------- */

  function drawPillLabel(ctx, sx, sy, text, opts) {
    const o = opts || {};
    const bg = o.bg || 'rgba(255, 253, 249, 0.95)';
    const border = o.border || 'rgba(30, 127, 116, 0.55)';
    const fg = o.fg || COLORS.ink;
    const font = o.font || ('700 12px ' + getComputedStyle(document.body).fontFamily);
    ctx.save();
    ctx.font = font;
    const tw = ctx.measureText(text).width;
    const padX = 7;
    const ph = 20;
    const pw = tw + padX * 2;
    const margin = 8;
    const cx = Math.max(margin + pw * 0.5, Math.min(mainSize.w - margin - pw * 0.5, sx));
    const cy = Math.max(margin + ph * 0.5, Math.min(mainSize.h - margin - ph * 0.5, sy));
    const rx = cx - pw * 0.5;
    const ry = cy - ph * 0.5;
    const r = 6;
    ctx.beginPath();
    ctx.moveTo(rx + r, ry);
    ctx.lineTo(rx + pw - r, ry);
    ctx.quadraticCurveTo(rx + pw, ry, rx + pw, ry + r);
    ctx.lineTo(rx + pw, ry + ph - r);
    ctx.quadraticCurveTo(rx + pw, ry + ph, rx + pw - r, ry + ph);
    ctx.lineTo(rx + r, ry + ph);
    ctx.quadraticCurveTo(rx, ry + ph, rx, ry + ph - r);
    ctx.lineTo(rx, ry + r);
    ctx.quadraticCurveTo(rx, ry, rx + r, ry);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  function drawArrowHead(ctx, tipX, tipY, angleScreen, color, size) {
    const s = size || 7;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - s * Math.cos(angleScreen - 0.42), tipY - s * Math.sin(angleScreen - 0.42));
    ctx.lineTo(tipX - s * Math.cos(angleScreen + 0.42), tipY - s * Math.sin(angleScreen + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRightAngleMark(ctx, hx, hy, ux, uy, tx, ty, viewHalf, color, signTowardOrigin) {
    const sz = Math.min(0.095, viewHalf * 0.072);
    const p1 = worldToScreen(hx + ux * signTowardOrigin * sz, hy + uy * signTowardOrigin * sz, viewHalf);
    const p2 = worldToScreen(hx + ux * signTowardOrigin * sz + tx * sz, hy + uy * signTowardOrigin * sz + ty * sz, viewHalf);
    const p3 = worldToScreen(hx + tx * sz, hy + ty * sz, viewHalf);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawCoordinateOverlay(ctx, viewHalf) {
    const t = state.lastTrial;
    if (!t || !state.showCoords || state.isDrawing) return;

    const AMBER = '#B45309';

    if (t.kind === 'plank-toss') {
      const cxW = t.xShift;
      const cyW = t.yShift;
      const cSc = worldToScreen(cxW, cyW, viewHalf);
      const footSc = worldToScreen(cxW, 0, viewHalf);
      const refEndSc = worldToScreen(cxW + 0.36, cyW, viewHalf);
      const theta = t.theta;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      const dirEndSc = worldToScreen(cxW + 0.34 * ct, cyW + 0.34 * st, viewHalf);

      // Highlight reference horizontal plank y = 0 near foot
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 127, 116, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, footSc.y);
      ctx.lineTo(mainSize.w, footSc.y);
      ctx.stroke();
      ctx.restore();

      // Vertical offset y from y = 0 to tossed center
      const yColor = cyW >= 0 ? COLORS.teal : AMBER;
      ctx.save();
      ctx.strokeStyle = yColor;
      ctx.lineWidth = 2.3;
      if (cyW < 0) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(footSc.x, footSc.y);
      ctx.lineTo(cSc.x, cSc.y);
      ctx.stroke();
      ctx.restore();

      // Right-angle mark at (xShift, 0)
      if (Math.abs(cyW) > 0.02) {
        drawRightAngleMark(ctx, cxW, 0, 0, 1, 1, 0, viewHalf, yColor, cyW >= 0 ? 1 : -1);
      }

      // Reference +x ray and orientation vector arrow
      ctx.save();
      ctx.strokeStyle = 'rgba(27, 54, 93, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cSc.x, cSc.y);
      ctx.lineTo(refEndSc.x, refEndSc.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cSc.x, cSc.y);
      ctx.lineTo(dirEndSc.x, dirEndSc.y);
      ctx.stroke();
      ctx.restore();
      drawArrowHead(ctx, dirEndSc.x, dirEndSc.y, -theta, COLORS.ink, 7);

      // Counterclockwise angle arc
      const arcR = 0.21 * cSc.scale;
      ctx.save();
      ctx.fillStyle = 'rgba(30, 127, 116, 0.14)';
      ctx.beginPath();
      ctx.moveTo(cSc.x, cSc.y);
      ctx.arc(cSc.x, cSc.y, arcR, 0, -theta, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = COLORS.teal;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(cSc.x, cSc.y, arcR, 0, -theta, true);
      ctx.stroke();
      ctx.restore();

      // Center & foot markers
      ctx.save();
      ctx.beginPath();
      ctx.arc(footSc.x, footSc.y, 4, 0, 2 * Math.PI);
      ctx.fillStyle = yColor;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cSc.x, cSc.y, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = COLORS.ink;
      ctx.fill();
      ctx.strokeStyle = '#FFFDF9';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      const midAng = theta * 0.5;
      const thSc = worldToScreen(cxW + 0.36 * Math.cos(midAng), cyW + 0.36 * Math.sin(midAng), viewHalf);
      drawPillLabel(ctx, thSc.x, thSc.y, 'θ = ' + formatAngleDegPi(theta), { border: COLORS.teal, fg: COLORS.teal });

      const signY = cyW > 0 ? '+' : cyW < 0 ? '−' : '';
      const yMidSc = worldToScreen(cxW - 0.22, cyW * 0.5, viewHalf);
      drawPillLabel(ctx, yMidSc.x, yMidSc.y, 'y = ' + signY + Math.abs(cyW).toFixed(2), { border: yColor, fg: yColor });
      return;
    }

    // Mode A (crofton) or Mode B1 (plank-drop) share Hesse normal coordinates from origin (0, 0)
    const theta = t.theta;
    const offset = t.kind === 'crofton' ? t.p : t.phi;
    const offsetName = t.kind === 'crofton' ? 'p' : 'φ';
    const isNeg = offset < 0;
    const pColor = isNeg ? AMBER : COLORS.teal;

    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const hx = offset * ct;
    const hy = offset * st;
    const oSc = worldToScreen(0, 0, viewHalf);
    const hSc = worldToScreen(hx, hy, viewHalf);
    const refLen = Math.min(0.46, viewHalf * 0.34);
    const refEndSc = worldToScreen(refLen, 0, viewHalf);

    // Highlight k = 0 reference plank line in plank-drop mode so φ clearly targets it
    if (t.kind === 'plank-drop') {
      drawLineNormalToScreen(ctx, theta, offset, viewHalf, 'rgba(30, 127, 116, 0.72)', 2.4, null);
    }

    // Dashed +x reference axis ray from origin
    ctx.save();
    ctx.strokeStyle = 'rgba(27, 54, 93, 0.52)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(oSc.x, oSc.y);
    ctx.lineTo(refEndSc.x, refEndSc.y);
    ctx.stroke();
    ctx.restore();

    // Ensure +u_theta ray is always visible even if p <= 0 or |p| is small
    const posRayLen = 0.42;
    if (offset < 0.28) {
      const uEndSc = worldToScreen(posRayLen * ct, posRayLen * st, viewHalf);
      ctx.save();
      ctx.strokeStyle = COLORS.teal;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(oSc.x, oSc.y);
      ctx.lineTo(uEndSc.x, uEndSc.y);
      ctx.stroke();
      ctx.restore();
      drawArrowHead(ctx, uEndSc.x, uEndSc.y, -theta, COLORS.teal, 7);
    }

    // Counterclockwise angle arc from +x to +u_theta
    const arcWorldR = Math.min(0.24, Math.max(0.15, viewHalf * 0.17));
    const arcPx = arcWorldR * oSc.scale;
    ctx.save();
    ctx.fillStyle = 'rgba(30, 127, 116, 0.14)';
    ctx.beginPath();
    ctx.moveTo(oSc.x, oSc.y);
    ctx.arc(oSc.x, oSc.y, arcPx, 0, -theta, true);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = COLORS.teal;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(oSc.x, oSc.y, arcPx, 0, -theta, true);
    ctx.stroke();
    ctx.restore();

    if (theta > 0.12) {
      const arrowX = oSc.x + arcPx * Math.cos(-theta);
      const arrowY = oSc.y + arcPx * Math.sin(-theta);
      drawArrowHead(ctx, arrowX, arrowY, -theta - Math.PI * 0.5, COLORS.teal, 6.2);
    }

    // Perpendicular offset segment O -> H
    ctx.save();
    ctx.strokeStyle = pColor;
    ctx.lineWidth = 2.8;
    if (isNeg) ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(oSc.x, oSc.y);
    ctx.lineTo(hSc.x, hSc.y);
    ctx.stroke();
    ctx.restore();

    // Right-angle square at foot H between OH and line l_{theta, offset}
    drawRightAngleMark(ctx, hx, hy, ct, st, -st, ct, viewHalf, pColor, offset >= 0 ? -1 : 1);

    // Origin dot & foot dot H
    ctx.save();
    ctx.beginPath();
    ctx.arc(oSc.x, oSc.y, 4.6, 0, 2 * Math.PI);
    ctx.fillStyle = COLORS.ink;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#FFFDF9';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(hSc.x, hSc.y, 4.6, 0, 2 * Math.PI);
    ctx.fillStyle = pColor;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#FFFDF9';
    ctx.stroke();
    ctx.restore();

    // θ label along mid-angle
    const midAng = theta * 0.5;
    const thDist = arcWorldR + 0.16;
    const thSc = worldToScreen(thDist * Math.cos(midAng), thDist * Math.sin(midAng), viewHalf);
    drawPillLabel(ctx, thSc.x, thSc.y, 'θ = ' + formatAngleDegPi(theta), { border: COLORS.teal, fg: COLORS.teal });

    // p / φ label offset perpendicular to OH (on side opposite θ label)
    const signOff = t.kind === 'plank-drop' ? '' : (offset > 0 ? '+' : offset < 0 ? '−' : '');
    const offText = offsetName + ' = ' + signOff + Math.abs(offset).toFixed(2);
    const midFrac = Math.abs(offset) < 0.22 ? 1.0 : 0.52;
    const basePx = hx * midFrac;
    const basePy = hy * midFrac;
    // Choose normal side (-st, ct) or (+st, -ct) farther from thSc
    const candA = worldToScreen(basePx - st * 0.18, basePy + ct * 0.18, viewHalf);
    const candB = worldToScreen(basePx + st * 0.18, basePy - ct * 0.18, viewHalf);
    const dA = Math.hypot(candA.x - thSc.x, candA.y - thSc.y);
    const dB = Math.hypot(candB.x - thSc.x, candB.y - thSc.y);
    const pLab = dA >= dB ? candA : candB;
    drawPillLabel(ctx, pLab.x, pLab.y, offText, { border: pColor, fg: pColor });
  }

  /* ---------- 3D Distribution View Renderer ---------- */

  function lerpColor(c1, c2, t) {
    const f = Math.max(0, Math.min(1, t));
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * f);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * f);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * f);
    return [r, g, b];
  }

  function surfaceColorRamp(t) {
    // Academic palette ramp: sand -> teal -> terracotta
    const sand = [238, 229, 211];
    const teal = [36, 146, 134];
    const terra = [200, 90, 50];
    if (t < 0.55) {
      return lerpColor(sand, teal, t / 0.55);
    }
    return lerpColor(teal, terra, (t - 0.55) / 0.45);
  }

  function formatUTick(val, uMax) {
    if (Math.abs(val) < 1e-6) return '0';
    const frac = val / Math.PI;
    if (Math.abs(frac - 0.5) < 0.02) return 'π/2';
    if (Math.abs(frac - 1.0) < 0.02) return 'π';
    if (Math.abs(frac - 1.5) < 0.02) return '3π/2';
    if (Math.abs(frac - 2.0) < 0.02) return '2π';
    return (uMax > Math.PI * 1.1 ? frac.toFixed(1) : frac.toFixed(2)) + 'π';
  }

  function render3DCanvas() {
    if (!mainCtx) return;
    const ctx = mainCtx;
    const w = mainSize.w;
    const h = mainSize.h;
    const tracker = state.distTracker;
    const d = tracker.domain;
    const N = tracker.totalCount;
    const isDensity = state.zMode === 'density';

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = COLORS.surface;
    ctx.fillRect(0, 0, w, h);

    // Compute smooth surface
    const surface = computeSmoothSurface(tracker, state.zMode);
    const uniformH = surface.uniformHeight;
    let zMax;
    if (isDensity) {
      zMax = N > 0 ? Math.max(uniformH * 1.9, surface.maxVal * 1.16) : uniformH * 2.0;
    } else {
      zMax = N > 0 ? Math.max(2, Math.ceil(surface.maxVal * 1.08)) : 4;
    }
    if (zMax <= 0) zMax = 1;

    const toNormX = (u) => ((u - d.uMin) / (d.uMax - d.uMin)) * 2 - 1;
    const toNormY = (v) => ((v - d.vMin) / (d.vMax - d.vMin)) * 2 - 1;
    const toNormZ = (z) => Math.max(0, Math.min(1.08, z / zMax));

    // Camera orthonormal basis
    const yaw = state.camera.yaw;
    const pitch = state.camera.pitch;
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const camDist = 4.6;
    const boxScale = Math.min(w, h) * 0.258;
    const centerX = w * 0.505;
    const centerY = h * 0.62;
    const zScale = 1.28;

    const project = (nx, ny, nz) => {
      const zScaled = nz * zScale;
      const rx = nx * cyaw - ny * syaw;
      const ry = nx * syaw + ny * cyaw;
      const camX = rx;
      const camY = zScaled * cp + ry * sp;
      const camZ = zScaled * sp - ry * cp;
      const persp = camDist / (camDist - camZ);
      return {
        x: centerX + camX * persp * boxScale,
        y: centerY - camY * persp * boxScale,
        camZ
      };
    };

    // Draw base floor quad (z = 0)
    const b00 = project(-1, -1, 0);
    const b10 = project(1, -1, 0);
    const b11 = project(1, 1, 0);
    const b01 = project(-1, 1, 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(b00.x, b00.y);
    ctx.lineTo(b10.x, b10.y);
    ctx.lineTo(b11.x, b11.y);
    ctx.lineTo(b01.x, b01.y);
    ctx.closePath();
    ctx.fillStyle = '#F3EDE1';
    ctx.fill();
    ctx.strokeStyle = 'rgba(130, 114, 92, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Base grid lines
    ctx.strokeStyle = 'rgba(27, 54, 93, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      const f = -1 + i * 0.5;
      const ga = project(f, -1, 0);
      const gb = project(f, 1, 0);
      ctx.beginPath();
      ctx.moveTo(ga.x, ga.y);
      ctx.lineTo(gb.x, gb.y);
      ctx.stroke();
      const gc = project(-1, f, 0);
      const gd = project(1, f, 0);
      ctx.beginPath();
      ctx.moveTo(gc.x, gc.y);
      ctx.lineTo(gd.x, gd.y);
      ctx.stroke();
    }
    ctx.restore();

    // Determine the two back vertical walls (smallest camZ at midpoint)
    const walls = [
      { id: 'y-neg', mid: project(0, -1, 0.5).camZ, p0: [-1, -1], p1: [1, -1] },
      { id: 'y-pos', mid: project(0, 1, 0.5).camZ, p0: [-1, 1], p1: [1, 1] },
      { id: 'x-neg', mid: project(-1, 0, 0.5).camZ, p0: [-1, -1], p1: [-1, 1] },
      { id: 'x-pos', mid: project(1, 0, 0.5).camZ, p0: [1, -1], p1: [1, 1] }
    ].sort((a, b) => a.mid - b.mid);
    const backWalls = [walls[0], walls[1]];

    backWalls.forEach((wall) => {
      const c0 = project(wall.p0[0], wall.p0[1], 0);
      const c1 = project(wall.p1[0], wall.p1[1], 0);
      const c2 = project(wall.p1[0], wall.p1[1], 1);
      const c3 = project(wall.p0[0], wall.p0[1], 1);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.lineTo(c3.x, c3.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(239, 233, 220, 0.34)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 114, 92, 0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Horizontal Z gridlines on back wall
      ctx.strokeStyle = 'rgba(27, 54, 93, 0.08)';
      for (let i = 1; i <= 4; i += 1) {
        const zf = i * 0.25;
        const l0 = project(wall.p0[0], wall.p0[1], zf);
        const l1 = project(wall.p1[0], wall.p1[1], zf);
        ctx.beginPath();
        ctx.moveTo(l0.x, l0.y);
        ctx.lineTo(l1.x, l1.y);
        ctx.stroke();
      }
      ctx.restore();
    });

    // Plot actual generated coordinate pairs on base plane Z = 0
    const stored = tracker.storedCount;
    if (stored > 0) {
      const step = Math.max(1, Math.ceil(stored / MAX_SCATTER_DRAW));
      ctx.save();
      for (let i = 0; i < stored; i += step) {
        const u = tracker.samplesU[i];
        const v = tracker.samplesV[i];
        const n = tracker.samplesN[i];
        const spPt = project(toNormX(u), toNormY(v), 0);
        if (n === 0) {
          ctx.fillStyle = 'rgba(107, 119, 133, 0.56)';
        } else if (n <= 2) {
          ctx.fillStyle = 'rgba(30, 127, 116, 0.72)';
        } else {
          ctx.fillStyle = 'rgba(200, 90, 50, 0.84)';
        }
        ctx.beginPath();
        ctx.arc(spPt.x, spPt.y, stored > 600 ? 2.1 : 2.9, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }

    // In density mode, draw uniform reference plane perimeter at back walls first
    const uNormZ = toNormZ(uniformH);
    const drawUniformPerimeter = (subsetWalls, alpha) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 127, 116, ' + alpha + ')';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([6, 5]);
      subsetWalls.forEach((wall) => {
        const a = project(wall.p0[0], wall.p0[1], uNormZ);
        const b = project(wall.p1[0], wall.p1[1], uNormZ);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      });
      ctx.restore();
    };
    if (isDensity) {
      drawUniformPerimeter(backWalls, 0.82);
    }

    // Smooth shaded 3D surface (back-to-front painter's sort)
    if (N > 0) {
      const G = surface.G;
      const vals = surface.values;
      const pts = new Array(G * G);
      for (let iv = 0; iv < G; iv += 1) {
        const vNorm = ((iv + 0.5) / G) * 2 - 1;
        for (let iu = 0; iu < G; iu += 1) {
          const uNorm = ((iu + 0.5) / G) * 2 - 1;
          const idx = iv * G + iu;
          const zNorm = toNormZ(vals[idx]);
          pts[idx] = {
            ...project(uNorm, vNorm, zNorm),
            wx: uNorm,
            wy: vNorm,
            wz: zNorm * zScale,
            rawZ: vals[idx]
          };
        }
      }

      const colorMax = isDensity ? Math.max(uniformH * 1.4, surface.maxVal) : Math.max(2, surface.maxVal);
      const colorMin = isDensity ? Math.min(surface.minVal, uniformH * 0.5) : 0;
      const colorSpan = Math.max(1e-6, colorMax - colorMin);
      const lightDir = [-0.45, -0.55, 0.70];
      const lightLen = Math.hypot(lightDir[0], lightDir[1], lightDir[2]);
      const lx = lightDir[0] / lightLen;
      const ly = lightDir[1] / lightLen;
      const lz = lightDir[2] / lightLen;

      const quads = [];
      for (let iv = 0; iv < G - 1; iv += 1) {
        for (let iu = 0; iu < G - 1; iu += 1) {
          const a = pts[iv * G + iu];
          const b = pts[iv * G + (iu + 1)];
          const c = pts[(iv + 1) * G + (iu + 1)];
          const e = pts[(iv + 1) * G + iu];
          const avgCamZ = (a.camZ + b.camZ + c.camZ + e.camZ) * 0.25;
          const avgRawZ = (a.rawZ + b.rawZ + c.rawZ + e.rawZ) * 0.25;

          // Surface normal for directional shading
          const v1x = c.wx - a.wx;
          const v1y = c.wy - a.wy;
          const v1z = c.wz - a.wz;
          const v2x = e.wx - b.wx;
          const v2y = e.wy - b.wy;
          const v2z = e.wz - b.wz;
          let nx = v1y * v2z - v1z * v2y;
          let ny = v1z * v2x - v1x * v2z;
          let nz = v1x * v2y - v1y * v2x;
          if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const nLen = Math.hypot(nx, ny, nz) || 1;
          const ndl = Math.max(0, (nx * lx + ny * ly + nz * lz) / nLen);
          const shade = 0.78 + 0.30 * ndl;

          const tCol = isDensity
            ? (avgRawZ - colorMin) / colorSpan
            : Math.min(1, avgRawZ / colorSpan);
          const rgb = surfaceColorRamp(tCol);
          const r = Math.min(255, Math.round(rgb[0] * shade));
          const g = Math.min(255, Math.round(rgb[1] * shade));
          const bl = Math.min(255, Math.round(rgb[2] * shade));

          quads.push({ a, b, c, e, avgCamZ, fill: 'rgba(' + r + ',' + g + ',' + bl + ',0.78)' });
        }
      }

      quads.sort((q1, q2) => q1.avgCamZ - q2.avgCamZ);
      ctx.save();
      ctx.strokeStyle = 'rgba(27, 54, 93, 0.16)';
      ctx.lineWidth = 0.7;
      for (let i = 0; i < quads.length; i += 1) {
        const q = quads[i];
        ctx.beginPath();
        ctx.moveTo(q.a.x, q.a.y);
        ctx.lineTo(q.b.x, q.b.y);
        ctx.lineTo(q.c.x, q.c.y);
        ctx.lineTo(q.e.x, q.e.y);
        ctx.closePath();
        ctx.fillStyle = q.fill;
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Front uniform reference perimeter edges drawn cleanly over surface
    if (isDensity) {
      drawUniformPerimeter([walls[2], walls[3]], 0.52);
    }

    // Latest generated sample drop-pin (floor ring -> vertical pin -> surface dot)
    if (tracker.lastSample && N > 0) {
      const ls = tracker.lastSample;
      const nx = toNormX(ls.u);
      const ny = toNormY(ls.v);
      const surfZ = sampleSurfaceAt(surface, ls.u, ls.v);
      const fPt = project(nx, ny, 0);
      const sPt = project(nx, ny, toNormZ(surfZ));

      ctx.save();
      ctx.beginPath();
      ctx.arc(fPt.x, fPt.y, 6.2, 0, 2 * Math.PI);
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.beginPath();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = COLORS.accent;
      ctx.lineWidth = 2.0;
      ctx.moveTo(fPt.x, fPt.y);
      ctx.lineTo(sPt.x, sPt.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(sPt.x, sPt.y, 8.5, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(200, 90, 50, 0.25)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sPt.x, sPt.y, 4.8, 0, 2 * Math.PI);
      ctx.fillStyle = COLORS.accent;
      ctx.fill();
      ctx.strokeStyle = '#FFFDF9';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Dynamic front edges for X (θ) and Y (p/φ/y) ticks & titles
    const xFrontY = project(0, -1, 0).camZ >= project(0, 1, 0).camZ ? -1 : 1;
    const yFrontX = project(-1, 0, 0).camZ >= project(1, 0, 0).camZ ? -1 : 1;
    const fontFamily = getComputedStyle(document.body).fontFamily;

    ctx.save();
    ctx.font = '600 11px ' + fontFamily;
    ctx.fillStyle = COLORS.muted;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1.6;

    // θ axis edge
    const xA = project(-1, xFrontY, 0);
    const xB = project(1, xFrontY, 0);
    ctx.beginPath();
    ctx.moveTo(xA.x, xA.y);
    ctx.lineTo(xB.x, xB.y);
    ctx.stroke();
    for (let i = 0; i <= 2; i += 1) {
      const f = i / 2;
      const nx = f * 2 - 1;
      const tk = project(nx, xFrontY, 0);
      const out = project(nx, xFrontY * 1.12, 0);
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(formatUTick(d.uMin + f * (d.uMax - d.uMin), d.uMax), out.x + (i === 0 ? 4 : 0), out.y + 6);
      ctx.beginPath();
      ctx.moveTo(tk.x, tk.y);
      ctx.lineTo((tk.x + out.x) * 0.5, (tk.y + out.y) * 0.5);
      ctx.stroke();
    }
    const xMid = project(0, xFrontY * 1.30, 0);
    ctx.font = '700 13px ' + fontFamily;
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('Angle θ', xMid.x, xMid.y + 4);

    // v (p / φ / y) axis edge
    const yA = project(yFrontX, -1, 0);
    const yB = project(yFrontX, 1, 0);
    ctx.beginPath();
    ctx.moveTo(yA.x, yA.y);
    ctx.lineTo(yB.x, yB.y);
    ctx.stroke();
    ctx.font = '600 11px ' + fontFamily;
    for (let i = 0; i <= 2; i += 1) {
      const f = i / 2;
      const ny = f * 2 - 1;
      const vVal = d.vMin + f * (d.vMax - d.vMin);
      const tk = project(yFrontX, ny, 0);
      const out = project(yFrontX * 1.14, ny, 0);
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = out.x >= tk.x ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(vVal.toFixed(2), out.x, out.y);
      ctx.beginPath();
      ctx.moveTo(tk.x, tk.y);
      ctx.lineTo((tk.x + out.x) * 0.5, (tk.y + out.y) * 0.5);
      ctx.stroke();
    }
    const yMid = project(yFrontX * 1.32, 0, 0);
    ctx.font = '700 13px ' + fontFamily;
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = yMid.x >= centerX ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    const vTitle = d.vLabel === 'p' ? 'Offset p' : (d.vLabel === 'φ' ? 'Phase φ' : 'Shift y');
    ctx.fillText(vTitle, yMid.x, yMid.y);

    // Z vertical axis on leftmost vertical corner of the box
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    let zCorner = corners[0];
    let minSx = project(zCorner[0], zCorner[1], 0).x;
    for (let i = 1; i < corners.length; i += 1) {
      const sx = project(corners[i][0], corners[i][1], 0).x;
      if (sx < minSx) {
        minSx = sx;
        zCorner = corners[i];
      }
    }
    const zBot = project(zCorner[0], zCorner[1], 0);
    const zTop = project(zCorner[0], zCorner[1], 1);
    ctx.beginPath();
    ctx.moveTo(zBot.x, zBot.y);
    ctx.lineTo(zTop.x, zTop.y);
    ctx.stroke();

    ctx.font = '600 11px ' + fontFamily;
    const zTicks = isDensity ? 4 : Math.min(6, Math.max(2, Math.round(zMax)));
    for (let i = 0; i <= zTicks; i += 1) {
      const zf = i / zTicks;
      const ptZ = project(zCorner[0], zCorner[1], zf);
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(isDensity ? (zf * zMax).toFixed(2) : String(Math.round(zf * zMax * 10) / 10), ptZ.x - 9, ptZ.y - (i === 0 ? 4 : 0));
      ctx.beginPath();
      ctx.moveTo(ptZ.x, ptZ.y);
      ctx.lineTo(ptZ.x - 4, ptZ.y);
      ctx.stroke();
    }
    ctx.font = '700 12.5px ' + fontFamily;
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(isDensity ? 'Density f' : 'Crossings n', zTop.x + 8, zTop.y - 10);
    ctx.restore();

    // Uniform reference label pill in density mode
    if (isDensity) {
      const uCornerRight = corners.reduce((best, c) =>
        project(c[0], c[1], 0).x > project(best[0], best[1], 0).x ? c : best
      , corners[0]);
      const uPt = project(uCornerRight[0], uCornerRight[1], uNormZ);
      drawPillLabel(ctx, Math.min(w - 72, uPt.x - 6), uPt.y - 12, 'Uniform ' + uniformH.toFixed(3), {
        border: COLORS.teal,
        fg: COLORS.teal,
        font: '700 11px ' + fontFamily
      });
    }

    // Bottom-right compact scatter dot legend (opposite bottom-left point count badge)
    const legY = h - 22;
    ctx.save();
    ctx.font = '700 11.5px ' + fontFamily;
    ctx.textBaseline = 'middle';
    const items = [
      { label: 'n = 0', color: 'rgba(107, 119, 133, 0.78)' },
      { label: 'n = 1–2', color: 'rgba(30, 127, 116, 0.9)' },
      { label: 'n ≥ 3', color: COLORS.accent }
    ];
    let lx = w - 16;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const it = items[i];
      const tw = ctx.measureText(it.label).width;
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'right';
      ctx.fillText(it.label, lx, legY);
      lx -= tw + 8;
      ctx.beginPath();
      ctx.arc(lx, legY, 3.8, 0, 2 * Math.PI);
      ctx.fillStyle = it.color;
      ctx.fill();
      lx -= 16;
    }
    ctx.restore();

    // Empty-state prompt
    if (N === 0) {
      drawPillLabel(ctx, w * 0.5, h * 0.44, 'Run tosses to plot generated coordinates & 3D surface', {
        border: COLORS.border,
        fg: COLORS.muted,
        font: '600 13px ' + fontFamily
      });
    }
  }

  function renderMainCanvas() {
    if (!mainCtx) return;
    if (state.stageView === '3d') {
      render3DCanvas();
      return;
    }
    const ctx = mainCtx;
    const w = mainSize.w;
    const h = mainSize.h;
    const viewHalf = getViewHalf();
    const g = state.geometry;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = COLORS.surface;
    ctx.fillRect(0, 0, w, h);

    if (state.mode === 'plank') {
      if (state.perspective === 'drop-floor') {
        drawPlankBackgroundDropFloor(ctx, viewHalf);
        drawScaleBarAndAxes(ctx, viewHalf);
        if (state.showHull) drawHullOverlay(ctx, g.hull, viewHalf);
        drawStrokes(ctx, g.strokes, viewHalf, COLORS.ink, 3.4, 1);
      } else {
        drawPlankBackgroundFixedHorizontal(ctx, viewHalf);
        drawScaleBarAndAxes(ctx, viewHalf);
        // Ghost trail of prior tossed noodles
        for (let i = 0; i < state.tossedTrail.length; i += 1) {
          const alpha = 0.14 + 0.10 * i;
          drawStrokes(ctx, state.tossedTrail[i], viewHalf, COLORS.ink, 2.2, alpha);
        }
        if (state.lastTrial && state.lastTrial.kind === 'plank-toss' && state.lastTrial.transformedStrokes) {
          if (state.showHull) drawHullOverlay(ctx, state.lastTrial.transformedHull, viewHalf);
          drawStrokes(ctx, state.lastTrial.transformedStrokes, viewHalf, COLORS.ink, 3.4, 1);
        } else {
          if (state.showHull) drawHullOverlay(ctx, g.hull, viewHalf);
          drawStrokes(ctx, g.strokes, viewHalf, COLORS.ink, 3.4, 1);
        }
      }
    } else {
      drawCroftonBackdrop(ctx, viewHalf);
      drawScaleBarAndAxes(ctx, viewHalf);
      if (state.showHull) drawHullOverlay(ctx, g.hull, viewHalf);
      drawStrokes(ctx, g.strokes, viewHalf, COLORS.ink, 3.4, 1);
    }

    // Active live freehand stroke while dragging
    if (state.isDrawing && state.currentRawStroke.length >= 2) {
      drawStrokes(ctx, [state.currentRawStroke], viewHalf, COLORS.accent, 3.6, 0.92);
      const startPt = worldToScreen(state.currentRawStroke[0].x, state.currentRawStroke[0].y, viewHalf);
      ctx.save();
      ctx.beginPath();
      ctx.arc(startPt.x, startPt.y, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = COLORS.accent;
      ctx.fill();
      ctx.restore();
    }

    // Geometric coordinate interpretation overlay for the latest (top) line
    drawCoordinateOverlay(ctx, viewHalf);

    // Crossing dots on top so they always pop
    if (state.lastTrial && state.lastTrial.points && state.lastTrial.points.length > 0 && !state.isDrawing) {
      drawCrossingDots(ctx, state.lastTrial.points, viewHalf);
    }
  }

  /* ---------- Convergence Chart Drawing ---------- */

  function renderChartCanvas() {
    if (!chartCtx) return;
    const ctx = chartCtx;
    const w = chartSize.w;
    const h = chartSize.h;
    const g = state.geometry;
    const L = g.totalLength;
    const hullP = g.hullPerimeter;
    const isCrofton = state.mode === 'crofton';

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = COLORS.surface;
    ctx.fillRect(0, 0, w, h);

    const padL = 50;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const plotW = Math.max(40, w - padL - padR);
    const plotH = Math.max(40, h - padT - padB);

    const refVals = [];
    if (L > 0) refVals.push(L);
    if (isCrofton && hullP > 0) refVals.push(hullP);
    if (refVals.length === 0) refVals.push(1);

    let hist = state.history;
    if (state.totalTrials > 0 && (hist.length === 0 || hist[hist.length - 1].n < state.totalTrials)) {
      const curEst = computeEstimates({
        mode: state.mode,
        D: state.D,
        R: g.boundingRadius,
        totalTrials: state.totalTrials,
        totalCrossings: state.totalCrossings,
        totalHits: state.totalHits,
        totalLength: L,
        hullPerimeter: hullP
      });
      if (curEst.lHat !== null) {
        hist = hist.concat([{ n: state.totalTrials, lHat: curEst.lHat, hullHat: curEst.hullHat }]);
      }
    }
    let yMin = Math.min.apply(null, refVals) * 0.6;
    let yMax = Math.max.apply(null, refVals) * 1.45;
    if (hist.length > 0) {
      // Bound outliers from very first 1-3 tosses while keeping trajectory readable
      const refCap = Math.max.apply(null, refVals) * 2.2;
      for (let i = 0; i < hist.length; i += 1) {
        const v = hist[i].lHat;
        if (v < yMin) yMin = Math.max(0, v);
        if (v > yMax) yMax = Math.min(refCap, v * 1.06);
        if (isCrofton && hist[i].hullHat !== null) {
          const hv = hist[i].hullHat;
          if (hv < yMin) yMin = Math.max(0, hv);
          if (hv > yMax) yMax = Math.min(refCap, hv * 1.06);
        }
      }
    }
    yMin = Math.max(0, yMin);
    if (yMax - yMin < 0.25) {
      yMax = yMin + 0.5;
    }

    const xMax = Math.max(10, state.totalTrials);
    const toX = (n) => padL + (n / xMax) * plotW;
    const toY = (v) => {
      const clamped = Math.max(yMin, Math.min(yMax, v));
      return padT + plotH - ((clamped - yMin) / (yMax - yMin)) * plotH;
    };

    // Gridlines & Y ticks
    ctx.save();
    ctx.font = '600 11px ' + getComputedStyle(document.body).fontFamily;
    ctx.fillStyle = COLORS.muted;
    ctx.strokeStyle = 'rgba(199, 192, 179, 0.55)';
    ctx.lineWidth = 1;
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i += 1) {
      const val = yMin + ((yMax - yMin) * i) / yTicks;
      const py = toY(val);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + plotW, py);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(val.toFixed(2), padL - 7, py);
    }

    // X ticks
    const xTicks = 4;
    for (let i = 0; i <= xTicks; i += 1) {
      const n = Math.round((xMax * i) / xTicks);
      const px = toX(n);
      ctx.textAlign = i === 0 ? 'left' : i === xTicks ? 'right' : 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(n.toLocaleString('en-US'), px, padT + plotH + 6);
    }

    // Axes frame
    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + plotH);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();
    ctx.restore();

    // True hull perimeter reference line in Mode B
    if (isCrofton && hullP > 0 && Math.abs(hullP - L) > 0.02) {
      const pyH = toY(hullP);
      ctx.save();
      ctx.strokeStyle = COLORS.teal;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, pyH);
      ctx.lineTo(padL + plotW, pyH);
      ctx.stroke();
      ctx.restore();
    }

    // True L reference line
    if (L > 0) {
      const pyL = toY(L);
      ctx.save();
      ctx.strokeStyle = COLORS.teal;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(padL, pyL);
      ctx.lineTo(padL + plotW, pyL);
      ctx.stroke();
      ctx.restore();
    }

    // Empty message
    if (hist.length === 0) {
      ctx.save();
      ctx.font = '600 13px ' + getComputedStyle(document.body).fontFamily;
      ctx.fillStyle = 'rgba(82, 96, 109, 0.72)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Run tosses to watch L̂ converge to true arc length L', padL + plotW * 0.5, padT + plotH * 0.5);
      ctx.restore();
      return;
    }

    // Mode B 1-bit Hull_hat trace
    if (isCrofton) {
      ctx.save();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.0;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < hist.length; i += 1) {
        if (hist[i].hullHat === null) continue;
        const px = toX(hist[i].n);
        const py = toY(hist[i].hullHat);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Main L_hat trace
    ctx.save();
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < hist.length; i += 1) {
      const px = toX(hist[i].n);
      const py = toY(hist[i].lHat);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Terminal marker dot
    const last = hist[hist.length - 1];
    const lastX = toX(last.n);
    const lastY = toY(last.lHat);
    ctx.beginPath();
    ctx.arc(lastX, lastY, 4.5, 0, 2 * Math.PI);
    ctx.fillStyle = COLORS.accent;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#FFFDF9';
    ctx.stroke();
    ctx.restore();

    // Reference label pill(s) drawn last on the right so early spikes never overlap them
    const drawRefPill = (yVal, text, alignBelow) => {
      const py = toY(yVal);
      ctx.save();
      ctx.font = '700 11px ' + getComputedStyle(document.body).fontFamily;
      const tw = ctx.measureText(text).width;
      const lx = padL + plotW - tw - 14;
      let ly = alignBelow ? py + 13 : py - 13;
      ly = Math.max(padT + 9, Math.min(padT + plotH - 9, ly));
      ctx.fillStyle = 'rgba(255, 253, 249, 0.94)';
      ctx.strokeStyle = 'rgba(30, 127, 116, 0.30)';
      ctx.lineWidth = 1;
      ctx.fillRect(lx - 3, ly - 8, tw + 8, 16);
      ctx.strokeRect(lx - 3, ly - 8, tw + 8, 16);
      ctx.fillStyle = COLORS.teal;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, lx + 1, ly + 0.5);
      ctx.restore();
    };
    const showHullRef = isCrofton && hullP > 0 && Math.abs(hullP - L) > 0.02;
    if (L > 0) {
      drawRefPill(L, 'L = ' + L.toFixed(2), showHullRef && hullP > L);
    }
    if (showHullRef && Math.abs(toY(hullP) - toY(L)) >= 20) {
      drawRefPill(hullP, 'Hull = ' + hullP.toFixed(2), hullP <= L);
    }
  }

  /* ---------- Freehand Pointer Events ---------- */

  function pointerEventToWorld(ev) {
    const rect = dom.mainCanvas.getBoundingClientRect();
    const sx = ev.clientX - rect.left;
    const sy = ev.clientY - rect.top;
    return screenToWorld(sx, sy, getViewHalf());
  }

  function handlePointerDown(ev) {
    if (state.activePreset !== 'freehand') return;
    if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;
    ev.preventDefault();
    stopAutoRun();
    state.lockedViewHalf = getViewHalf();
    state.isDrawing = true;
    state.activePointerId = ev.pointerId;
    if (dom.mainCanvas.setPointerCapture) {
      try {
        dom.mainCanvas.setPointerCapture(ev.pointerId);
      } catch (_) {
        /* ignore synthetic pointer errors */
      }
    }
    if (!state.multiStroke) {
      state.freehandStrokes = [];
      state.geometry = buildGeometry([]);
    }
    const pt = pointerEventToWorld(ev);
    state.currentRawStroke = [pt];
    dom.drawPromptOverlay.hidden = true;
    renderMainCanvas();
  }

  function handlePointerMove(ev) {
    if (!state.isDrawing || ev.pointerId !== state.activePointerId) return;
    ev.preventDefault();
    const pt = pointerEventToWorld(ev);
    const prev = state.currentRawStroke[state.currentRawStroke.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= MIN_DRAW_STEP) {
      state.currentRawStroke.push(pt);
      renderMainCanvas();
    }
  }

  function finishStroke(ev) {
    if (!state.isDrawing || (ev && ev.pointerId !== state.activePointerId)) return;
    if (ev && dom.mainCanvas.releasePointerCapture) {
      try {
        dom.mainCanvas.releasePointerCapture(ev.pointerId);
      } catch (_) {
        /* ignore */
      }
    }
    const raw = state.currentRawStroke;
    state.isDrawing = false;
    state.activePointerId = null;
    state.currentRawStroke = [];
    state.lockedViewHalf = null;

    if (raw.length >= 2) {
      let rawLen = 0;
      for (let i = 0; i < raw.length - 1; i += 1) {
        rawLen += Math.hypot(raw[i + 1].x - raw[i].x, raw[i + 1].y - raw[i].y);
      }
      if (rawLen >= 0.005) {
        const smoothed = chaikinOpenPass(raw);
        state.freehandStrokes.push(smoothed);
      }
    }

    state.geometry = buildGeometry(state.freehandStrokes);
    updatePresetUi();
    resetTosses();
  }

  /* ---------- Event Wiring ---------- */

  function bindEvents() {
    dom.modePlankBtn.addEventListener('click', () => setMode('plank'));
    dom.modeCroftonBtn.addEventListener('click', () => setMode('crofton'));

    dom.spacingButtons.forEach((btn) => {
      btn.addEventListener('click', () => setPlankSpacing(btn.dataset.spacing));
    });
    dom.plankSpacingRange.addEventListener('input', (ev) => {
      setPlankSpacing(ev.target.value);
    });

    dom.perspectiveButtons.forEach((btn) => {
      btn.addEventListener('click', () => setPerspective(btn.dataset.perspective));
    });

    dom.presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => selectPreset(btn.dataset.preset));
    });

    dom.showHullToggle.addEventListener('change', (ev) => {
      state.showHull = ev.target.checked;
      updateReadouts(false);
      renderMainCanvas();
    });

    dom.multiStrokeToggle.addEventListener('change', (ev) => {
      state.multiStroke = ev.target.checked;
    });

    dom.clearDrawingBtn.addEventListener('click', clearDrawing);

    dom.btnToss1.addEventListener('click', () => runBatch(1, true));
    dom.btnToss10.addEventListener('click', () => runBatch(10, false));
    dom.btnToss100.addEventListener('click', () => runBatch(100, false));
    dom.btnToss1000.addEventListener('click', () => runBatch(1000, false));
    dom.btnAutoRun.addEventListener('click', toggleAutoRun);
    dom.btnResetTosses.addEventListener('click', resetTosses);

    dom.speedSlider.addEventListener('input', () => {
      dom.speedLabel.textContent = formatInt(speedSliderToRate(dom.speedSlider.value)) + ' /s';
    });

    dom.view2dBtn.addEventListener('click', () => setStageView('2d'));
    dom.view3dBtn.addEventListener('click', () => setStageView('3d'));
    dom.showCoordsToggle.addEventListener('change', (ev) => {
      state.showCoords = ev.target.checked;
      updateReadouts(false);
      renderMainCanvas();
    });
    dom.zModeButtons.forEach((btn) => {
      btn.addEventListener('click', () => setZMode(btn.dataset.zmode));
    });
    dom.reset3dViewBtn.addEventListener('click', reset3dView);

    dom.mainCanvas.addEventListener('pointerdown', (ev) => {
      hideTooltip();
      if (state.stageView === '3d') {
        if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;
        ev.preventDefault();
        state.isOrbiting = true;
        state.orbitPointerId = ev.pointerId;
        state.orbitLastX = ev.clientX;
        state.orbitLastY = ev.clientY;
        document.body.classList.add('is-orbiting');
        if (dom.mainCanvas.setPointerCapture) {
          try { dom.mainCanvas.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        }
        return;
      }
      handlePointerDown(ev);
    });
    dom.mainCanvas.addEventListener('pointermove', (ev) => {
      if (state.isOrbiting && ev.pointerId === state.orbitPointerId) {
        ev.preventDefault();
        const dx = ev.clientX - state.orbitLastX;
        const dy = ev.clientY - state.orbitLastY;
        state.orbitLastX = ev.clientX;
        state.orbitLastY = ev.clientY;
        state.camera.yaw += dx * 0.0085;
        state.camera.pitch = Math.max(0.14, Math.min(1.35, state.camera.pitch + dy * 0.0075));
        renderMainCanvas();
        return;
      }
      handlePointerMove(ev);
    });
    const endOrbitOrStroke = (ev) => {
      if (state.isOrbiting && (!ev || ev.pointerId === state.orbitPointerId)) {
        if (ev && dom.mainCanvas.releasePointerCapture) {
          try { dom.mainCanvas.releasePointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
        }
        state.isOrbiting = false;
        state.orbitPointerId = null;
        document.body.classList.remove('is-orbiting');
        return;
      }
      finishStroke(ev);
    };
    dom.mainCanvas.addEventListener('pointerup', endOrbitOrStroke);
    dom.mainCanvas.addEventListener('pointercancel', endOrbitOrStroke);

    document.querySelectorAll('[data-tooltip-key]').forEach((el) => {
      el.addEventListener('mouseenter', () => showTooltipFor(el));
      el.addEventListener('mouseleave', hideTooltip);
      el.addEventListener('focusin', () => showTooltipFor(el));
      el.addEventListener('focusout', hideTooltip);
    });

    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        hideTooltip();
        return;
      }
      const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
      if (ev.code === 'Space') {
        ev.preventDefault();
        toggleAutoRun();
      } else if (ev.key === 't' || ev.key === 'T') {
        ev.preventDefault();
        runBatch(1, true);
      } else if (ev.key === 'r' || ev.key === 'R') {
        ev.preventDefault();
        resetTosses();
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(resizeAll);
      ro.observe(dom.mainCanvasWrap);
      ro.observe(dom.chartCanvasWrap);
    }
    window.addEventListener('resize', () => {
      hideTooltip();
      resizeAll();
    });
    window.addEventListener('scroll', hideTooltip, { passive: true });
  }

  function init() {
    cacheDom();
    bindEvents();
    syncModeUi();
    syncStageViewUi();
    dom.speedLabel.textContent = formatInt(speedSliderToRate(dom.speedSlider.value)) + ' /s';
    updatePresetUi();
    updateReadouts(false);
    resizeAll();
    // Expose lightweight debug handle for automated verification
    global.BuffonApp = {
      getState: () => ({
        mode: state.mode,
        perspective: state.perspective,
        D: state.D,
        R: state.geometry.boundingRadius,
        stageView: state.stageView,
        zMode: state.zMode,
        showCoords: state.showCoords,
        camera: { yaw: state.camera.yaw, pitch: state.camera.pitch },
        sampleCount: state.distTracker.totalCount,
        lastSample: state.distTracker.lastSample,
        activePreset: state.activePreset,
        totalLength: state.geometry.totalLength,
        hullPerimeter: state.geometry.hullPerimeter,
        pieceCount: state.geometry.pieceCount,
        segmentCount: state.geometry.segments.length,
        totalTrials: state.totalTrials,
        totalCrossings: state.totalCrossings,
        totalHits: state.totalHits,
        historyLen: state.history.length,
        historyStep: state.historyStep,
        historySpan: state.history.length >= 2
          ? [state.history[0].n, state.history[1].n, state.history[state.history.length - 1].n]
          : [],
        autoRunning: state.autoRunning
      })
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
