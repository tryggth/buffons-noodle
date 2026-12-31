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

  const DIST_GRID_SIZE = 36;
  const MAX_STORED_SAMPLES = 40000;
  const EXACT_MESA_GU = 64;
  const EXACT_MESA_GV = 56;

  const BRAID_PALETTE = [
    '#C85A32', // terracotta
    '#1E7F74', // steinteal
    '#1B365D', // inknavy
    '#B45309', // amber
    '#7B4B94', // plum
    '#2A7B50', // forest
    '#4A6FA5', // steelblue
    '#9E3B5B'  // berry
  ];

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
      : (N < 80 ? 2.1 : N < 800 ? 1.5 : 1.15);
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

  function addIntervalToDiff(diff, Gv, vMin, dv, lo, hi, delta) {
    if (hi <= lo) return;
    let j0 = Math.ceil((lo - vMin) / dv - 0.5);
    let j1 = Math.ceil((hi - vMin) / dv - 0.5);
    if (j0 < 0) j0 = 0;
    if (j1 > Gv) j1 = Gv;
    if (j1 > j0) {
      diff[j0] += delta;
      diff[j1] -= delta;
    }
  }

  function addPeriodicIntervalToDiff(diff, Gv, vMin, vMax, dv, D, lo, hi, delta) {
    const span = hi - lo;
    if (span <= 0) return;
    const wraps = Math.floor(span / D);
    if (wraps > 0) {
      diff[0] += wraps * delta;
      diff[Gv] -= wraps * delta;
    }
    const rem = span - wraps * D;
    if (rem <= EPS) return;
    const aRel = (((lo - vMin) % D) + D) % D;
    const a = vMin + aRel;
    const b = a + rem;
    if (b <= vMax) {
      addIntervalToDiff(diff, Gv, vMin, dv, a, b, delta);
    } else {
      addIntervalToDiff(diff, Gv, vMin, dv, a, vMax, delta);
      addIntervalToDiff(diff, Gv, vMin, dv, vMin, vMin + (b - vMax), delta);
    }
  }

  function computeExactMesa(geom, domain, mode, perspective, D, R, surfaceKind, optGu, optGv) {
    const Gu = optGu || EXACT_MESA_GU;
    const Gv = optGv || EXACT_MESA_GV;
    const d = domain || getCoordDomain(mode, perspective, D, R);
    const du = (d.uMax - d.uMin) / Gu;
    const dv = (d.vMax - d.vMin) / Gv;
    const values = new Float64Array(Gu * Gv);
    const segs = geom && geom.segments ? geom.segments : [];
    const diff = new Int32Array(Gv + 1);
    const isHitOnly = surfaceKind === 'exact-hit';
    let sum = 0;
    let maxVal = 0;

    for (let iu = 0; iu < Gu; iu += 1) {
      const u = d.uMin + (iu + 0.5) * du;
      const ct = Math.cos(u);
      const st = Math.sin(u);
      diff.fill(0);

      for (let sIdx = 0; sIdx < segs.length; sIdx += 1) {
        const s = segs[sIdx];
        if (mode === 'crofton') {
          const p1 = s.x1 * ct + s.y1 * st;
          const p2 = s.x2 * ct + s.y2 * st;
          addIntervalToDiff(diff, Gv, d.vMin, dv, Math.min(p1, p2), Math.max(p1, p2), 1);
        } else if (perspective === 'toss-noodle') {
          const y1 = s.x1 * st + s.y1 * ct;
          const y2 = s.x2 * st + s.y2 * ct;
          const yLo = Math.min(y1, y2);
          const yHi = Math.max(y1, y2);
          addPeriodicIntervalToDiff(diff, Gv, d.vMin, d.vMax, dv, D, -yHi, -yLo, 1);
        } else {
          const p1 = s.x1 * ct + s.y1 * st;
          const p2 = s.x2 * ct + s.y2 * st;
          addPeriodicIntervalToDiff(diff, Gv, d.vMin, d.vMax, dv, D, Math.min(p1, p2), Math.max(p1, p2), 1);
        }
      }

      let acc = 0;
      for (let iv = 0; iv < Gv; iv += 1) {
        acc += diff[iv];
        const v = isHitOnly ? (acc >= 1 ? 1 : 0) : (acc > 0 ? acc : 0);
        values[iv * Gu + iu] = v;
        sum += v;
        if (v > maxVal) maxVal = v;
      }
    }

    const volIntegral = sum * du * dv;
    const estLength = mode === 'plank' && perspective === 'toss-noodle'
      ? volIntegral * 0.25
      : volIntegral * 0.5;
    const estHull = mode === 'crofton' && isHitOnly ? volIntegral : null;

    return {
      Gu,
      Gv,
      values,
      minVal: 0,
      maxVal,
      volIntegral,
      estLength,
      estHull,
      domain: d,
      surfaceKind
    };
  }

  function getLandmarkVertices(presetId, geom) {
    if (!geom || !geom.segments || geom.segments.length === 0) return [];
    const s3 = Math.sqrt(3);
    let raw = [];

    if (presetId === 'needle') {
      raw = [
        { x: -0.5, y: 0, label: 'A' },
        { x: 0.5, y: 0, label: 'B' }
      ];
    } else if (presetId === 'triangle' || presetId === 'reuleaux') {
      raw = [
        { x: 0, y: 1 / s3, label: 'A' },
        { x: -0.5, y: -1 / (2 * s3), label: 'B' },
        { x: 0.5, y: -1 / (2 * s3), label: 'C' }
      ];
    } else if (presetId === 'square') {
      raw = [
        { x: -0.5, y: -0.5, label: '1' },
        { x: 0.5, y: -0.5, label: '2' },
        { x: 0.5, y: 0.5, label: '3' },
        { x: -0.5, y: 0.5, label: '4' }
      ];
    } else if (presetId === 'pentagram' || presetId === 'pentagram-full') {
      const rOut = 1 / (2 * Math.sin(Math.PI / 5));
      for (let k = 0; k < 5; k += 1) {
        const ang = Math.PI / 2 + (k * 2 * Math.PI) / 5;
        raw.push({ x: rOut * Math.cos(ang), y: rOut * Math.sin(ang), label: 'V' + (k + 1) });
      }
    } else if (presetId === 'circle') {
      raw = [
        { x: 0.5, y: 0, label: 'E' },
        { x: 0, y: 0.5, label: 'N' },
        { x: -0.5, y: 0, label: 'W' },
        { x: 0, y: -0.5, label: 'S' }
      ];
    } else if (geom.hull && geom.hull.length >= 2) {
      const h = geom.hull;
      const cap = 8;
      if (h.length <= cap) {
        raw = h.map((pt, i) => ({ x: pt.x, y: pt.y, label: String(i + 1) }));
      } else {
        for (let i = 0; i < cap; i += 1) {
          const idx = Math.floor((i * h.length) / cap);
          raw.push({ x: h[idx].x, y: h[idx].y, label: String(i + 1) });
        }
      }
    }

    return raw.map((pt, i) => ({
      x: pt.x,
      y: pt.y,
      label: pt.label,
      color: BRAID_PALETTE[i % BRAID_PALETTE.length]
    }));
  }

  function computeAngleSlice(geom, theta, mode, perspective, D, R, optGv) {
    const Gv = optGv || EXACT_MESA_GV;
    const d = getCoordDomain(mode, perspective, D, R);
    const dv = (d.vMax - d.vMin) / Gv;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const segs = geom && geom.segments ? geom.segments : [];
    const diff = new Int32Array(Gv + 1);
    let pMin = Infinity;
    let pMax = -Infinity;
    let sliceArea = 0;

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      const p1 = s.x1 * ct + s.y1 * st;
      const p2 = s.x2 * ct + s.y2 * st;
      if (p1 < pMin) pMin = p1;
      if (p2 < pMin) pMin = p2;
      if (p1 > pMax) pMax = p1;
      if (p2 > pMax) pMax = p2;

      if (mode === 'crofton') {
        const lo = Math.min(p1, p2);
        const hi = Math.max(p1, p2);
        sliceArea += hi - lo;
        addIntervalToDiff(diff, Gv, d.vMin, dv, lo, hi, 1);
      } else if (perspective === 'toss-noodle') {
        const y1 = s.x1 * st + s.y1 * ct;
        const y2 = s.x2 * st + s.y2 * ct;
        const lo = Math.min(y1, y2);
        const hi = Math.max(y1, y2);
        sliceArea += hi - lo;
        addPeriodicIntervalToDiff(diff, Gv, d.vMin, d.vMax, dv, D, -hi, -lo, 1);
      } else {
        const lo = Math.min(p1, p2);
        const hi = Math.max(p1, p2);
        sliceArea += hi - lo;
        addPeriodicIntervalToDiff(diff, Gv, d.vMin, d.vMax, dv, D, lo, hi, 1);
      }
    }

    if (!Number.isFinite(pMin)) {
      pMin = 0;
      pMax = 0;
    }

    const profile = new Float64Array(Gv);
    let acc = 0;
    let maxN = 0;
    for (let iv = 0; iv < Gv; iv += 1) {
      acc += diff[iv];
      profile[iv] = acc > 0 ? acc : 0;
      if (profile[iv] > maxN) maxN = profile[iv];
    }

    return {
      theta,
      domain: d,
      pMin,
      pMax,
      width: Math.max(0, pMax - pMin),
      sliceArea,
      profile,
      maxN
    };
  }

  const Engine = {
    BASE_VIEW_HALF,
    BASE_CROFTON_RADIUS,
    MIN_DRAW_STEP,
    DIST_GRID_SIZE,
    MAX_STORED_SAMPLES,
    EXACT_MESA_GU,
    EXACT_MESA_GV,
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
    sampleSurfaceAt,
    computeExactMesa,
    getLandmarkVertices,
    computeAngleSlice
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
    zMode: 'exact-n',          // 'exact-n' | 'exact-hit' | 'crossings' | 'density'
    showBraid: true,
    sliceEnabled: false,
    sliceDeg: 60,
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
    dom.sliceHudBadge = document.getElementById('sliceHudBadge');
    dom.lastTossBadge = document.getElementById('lastTossBadge');
    dom.coordReadoutBadge = document.getElementById('coordReadoutBadge');
    dom.drawPromptOverlay = document.getElementById('drawPromptOverlay');

    dom.view2dBtn = document.getElementById('view2dBtn');
    dom.view3dBtn = document.getElementById('view3dBtn');
    dom.stageSliceTools = document.getElementById('stageSliceTools');
    dom.stage2dTools = document.getElementById('stage2dTools');
    dom.stageOrbitTools = document.getElementById('stageOrbitTools');
    dom.stageSubbar = document.getElementById('stageSubbar');
    dom.stage3dControls = document.getElementById('stage3dControls');
    dom.showCoordsToggle = document.getElementById('showCoordsToggle');
    dom.zModeButtons = Array.from(document.querySelectorAll('[data-zmode]'));
    dom.showBraidToggle = document.getElementById('showBraidToggle');
    dom.sliceToggle = document.getElementById('sliceToggle');
    dom.sliceThetaSlider = document.getElementById('sliceThetaSlider');
    dom.sliceThetaReadout = document.getElementById('sliceThetaReadout');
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

    dom.startTourBtn = document.getElementById('startTourBtn');
    dom.tourOverlay = document.getElementById('tourOverlay');
    dom.tourBackdropSvg = document.getElementById('tourBackdropSvg');
    dom.tourMaskBg = document.getElementById('tourMaskBg');
    dom.tourMaskHoles = document.getElementById('tourMaskHoles');
    dom.tourBackdropRect = document.getElementById('tourBackdropRect');
    dom.tourCompanionsLayer = document.getElementById('tourCompanionsLayer');
    dom.tourSpotlight = document.getElementById('tourSpotlight');
    dom.tourPopover = document.getElementById('tourPopover');
    dom.tourArrow = document.getElementById('tourArrow');
    dom.tourActButtons = Array.from(document.querySelectorAll('[data-tour-act]'));
    dom.tourCloseBtn = document.getElementById('tourCloseBtn');
    dom.tourStepBadge = document.getElementById('tourStepBadge');
    dom.tourActSubtitle = document.getElementById('tourActSubtitle');
    dom.tourTitle = document.getElementById('tourTitle');
    dom.tourBody = document.getElementById('tourBody');
    dom.tourCallout = document.getElementById('tourCallout');
    dom.tourSkipBtn = document.getElementById('tourSkipBtn');
    dom.tourPrevBtn = document.getElementById('tourPrevBtn');
    dom.tourNextBtn = document.getElementById('tourNextBtn');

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
          title: '3D Sampled KDE n(θ, p)',
          tone: 'accent',
          lines: [
            'Empirical smoothed Nadaraya–Watson surface estimating the average intersection count <span class="tooltip-math tooltip-nowrap">n(γ, ℓ)</span> directly from your Monte Carlo tosses.',
            'As <span class="tooltip-math">N</span> grows, it converges to the crisp terraced <strong>Exact Mesa n</strong> (whose volume equals <span class="tooltip-math tooltip-nowrap">2 · L(γ)</span>).'
          ]
        };

      case 'zmode-exact-n':
        return {
          title: 'Exact Terraced Mesa n(θ, p)',
          tone: 'teal',
          lines: [
            'Deterministic <span class="tooltip-math tooltip-nowrap">64 × 56</span> exact crossing-count surface computed via an <span class="tooltip-math">O(1)</span>-per-segment difference-array sweep — renders immediately at <span class="tooltip-math">N = 0</span>.',
            'Each integer terrace counts exactly how many times line <span class="tooltip-math tooltip-nowrap">ℓ<sub>θ,p</sub></span> intersects the curve (<span class="tooltip-math">0, 1, 2, 3, 4, …</span>). Total Crofton volume equals <span class="tooltip-math tooltip-nowrap">2 · L(γ)</span>.'
          ]
        };

      case 'zmode-exact-hit':
        return {
          title: '1-Bit Hull Slab 1[n(θ, p) ≥ 1]',
          tone: 'teal',
          lines: [
            'Shaves all upper stories <span class="tooltip-math">n &gt; 1</span> down to a single 1-story indicator slab marking every line that hits the curve at least once.',
            'Compare <span class="tooltip-math">Full Pentagram</span>’s multi-story interior towers collapsing onto the exact same unit-pentagon slab as the outline — volume equals <span class="tooltip-math">Perim(conv)</span> for any connected curve.'
          ]
        };

      case 'toggle-braid':
        return {
          title: 'Vertex Sine-Wave Braid',
          tone: 'teal',
          lines: [
            'Each landmark point <span class="tooltip-math tooltip-nowrap">(x<sub>k</sub>, y<sub>k</sub>)</span> in the 2D arena becomes a dual sine wave <span class="tooltip-math tooltip-nowrap">p<sub>k</sub>(θ) = x<sub>k</sub> cos θ + y<sub>k</sub> sin θ</span> on the <span class="tooltip-math">(θ, p)</span> floor.',
            'Where two sine waves cross, the corresponding line <span class="tooltip-math">ℓ<sub>θ,p</sub></span> passes straight through both vertices — defining the exact cliff edges of the mesa.'
          ]
        };

      case 'toggle-slice':
        return {
          title: 'Interactive Angle-Slice Caliper',
          tone: 'accent',
          lines: [
            'Draws parallel support caliper lines at normal angle <span class="tooltip-math">θ</span> in <strong>2D Drop Arena</strong> and cuts the matching vertical cross-section across the mesa in <strong>3D Crofton Mesa</strong>.',
            'Watch <span class="tooltip-math">w(θ)</span> stay locked at <span class="tooltip-math">1.000</span> on both <span class="tooltip-math">Circle</span> and <span class="tooltip-math">Reuleaux △</span> (Barbier’s Theorem!).'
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
    if (tourState.isOpen) return;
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
    if (tourState.isOpen) {
      scheduleTourPosition();
    }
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
    const view = state.stageView;
    const is2d = view === '2d';
    const is3d = !is2d;

    dom.view2dBtn.classList.toggle('is-active', is2d);
    dom.view2dBtn.setAttribute('aria-selected', String(is2d));
    dom.view3dBtn.classList.toggle('is-active', is3d);
    dom.view3dBtn.setAttribute('aria-selected', String(is3d));

    dom.stageSliceTools.hidden = false;
    dom.stage2dTools.hidden = !is2d;
    dom.stageOrbitTools.hidden = is2d;
    dom.stageSubbar.hidden = is2d;
    dom.stage3dControls.hidden = !is3d;

    document.body.classList.toggle('view-3d', is3d);
    document.body.classList.toggle('draw-mode', is2d && state.activePreset === 'freehand');
    if (is2d) {
      state.isOrbiting = false;
      state.orbitPointerId = null;
      document.body.classList.remove('is-orbiting');
    }

    dom.zModeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.zmode === state.zMode);
    });
    dom.showBraidToggle.checked = state.showBraid;
    dom.sliceToggle.checked = state.sliceEnabled;
    dom.sliceThetaSlider.value = String(state.sliceDeg);
    dom.sliceThetaReadout.textContent = state.sliceDeg + '°';
  }

  function setStageView(view) {
    const next = view === '3d' ? '3d' : '2d';
    if (next === state.stageView) return;
    state.stageView = next;
    syncStageViewUi();
    updateReadouts(false);
    if (next === '2d') {
      resizeCanvas(dom.chartCanvas, chartCtx, dom.chartCanvasWrap, chartSize);
      renderChartCanvas();
    }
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
      if (state.stageView !== '2d') {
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
      const zNames = {
        'exact-n': 'Exact Mesa n(' + domain.uLabel + ', ' + domain.vLabel + ')',
        'exact-hit': '1-Bit Hull 1[n ≥ 1]',
        crossings: 'Sampled KDE n(' + domain.uLabel + ', ' + domain.vLabel + ')',
        density: 'Uniform PDF f(' + domain.uLabel + ', ' + domain.vLabel + ')'
      };
      dom.stageInfoBadge.textContent = '3D · ' + (zNames[state.zMode] || zNames['exact-n']);
    } else if (state.mode === 'plank') {
      const pLabel = state.perspective === 'drop-floor' ? 'Drop Floor' : 'Toss Noodle';
      dom.stageInfoBadge.textContent = 'Plank Floor · D = ' + state.D.toFixed(2) + ' · ' + pLabel;
    } else {
      dom.stageInfoBadge.textContent = 'Cauchy–Crofton · R = ' + R.toFixed(2);
    }
    dom.croftonRadiusReadout.textContent = 'R = ' + R.toFixed(2);
    dom.autoExpandBadge.hidden = !g.isExpanded;

    // Slice caliper HUD pill (visible in 2D or 3D when Slice θ is enabled)
    if (state.sliceEnabled && hasGeom) {
      const thetaRad = (state.sliceDeg * Math.PI) / 180;
      const sl = computeAngleSlice(g, thetaRad, state.mode, state.perspective, state.D, R, 56);
      dom.sliceHudBadge.hidden = false;
      dom.sliceHudBadge.textContent = 'Slice θ = ' + state.sliceDeg + '° · w(θ) = ' + sl.width.toFixed(3) + ' · ∫n dp = ' + sl.sliceArea.toFixed(3);
    } else {
      dom.sliceHudBadge.hidden = true;
    }

    // Bottom-left coordinate / 3D summary pill
    if (state.stageView === '3d') {
      const nTotal = state.distTracker.totalCount;
      const shown = Math.min(nTotal, MAX_SCATTER_DRAW);
      dom.coordReadoutBadge.hidden = false;
      if (state.zMode === 'exact-n' || state.zMode === 'exact-hit') {
        const suffix = nTotal > 0 ? ' · ' + formatInt(nTotal) + ' pts' : ' · Exact 64×56 grid';
        dom.coordReadoutBadge.textContent = 'Drag to rotate' + suffix;
      } else if (nTotal === 0) {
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

  function createOrbitProjector(w, h, opts) {
    const o = opts || {};
    const yaw = state.camera.yaw;
    const pitch = state.camera.pitch;
    const cyaw = Math.cos(yaw);
    const syaw = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const camDist = 4.6;
    const boxScale = Math.min(w, h) * (o.boxScaleFactor || 0.256);
    const centerX = w * 0.505;
    const centerY = h * (o.centerYFactor || 0.625);
    const zScale = o.zScale || 1.28;

    return function project(nx, ny, nz) {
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
  }

  function draw3DBoxFloorAndWalls(ctx, project) {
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

    return { walls, backWalls };
  }

  function draw3DBoxAxes(ctx, project, w, domain, zMax, zLabel, zDecimals, zTicksCount) {
    const fontFamily = getComputedStyle(document.body).fontFamily;
    const centerX = w * 0.505;
    const xFrontY = project(0, -1, 0).camZ >= project(0, 1, 0).camZ ? -1 : 1;
    const yFrontX = project(-1, 0, 0).camZ >= project(1, 0, 0).camZ ? -1 : 1;

    ctx.save();
    ctx.font = '600 11px ' + fontFamily;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1.6;

    // θ axis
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
      ctx.fillText(formatUTick(domain.uMin + f * (domain.uMax - domain.uMin), domain.uMax), out.x + (i === 0 ? 4 : 0), out.y + 6);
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

    // v (p / φ / y) axis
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
      const vVal = domain.vMin + f * (domain.vMax - domain.vMin);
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
    const vTitle = domain.vLabel === 'p' ? 'Offset p' : (domain.vLabel === 'φ' ? 'Phase φ' : 'Shift y');
    ctx.fillText(vTitle, yMid.x, yMid.y);

    // Z vertical axis on leftmost corner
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
    const zTicks = zTicksCount || 4;
    for (let i = 0; i <= zTicks; i += 1) {
      const zf = i / zTicks;
      const ptZ = project(zCorner[0], zCorner[1], zf);
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const val = zf * zMax;
      const txt = zDecimals > 0 ? val.toFixed(zDecimals) : String(Math.round(val * 10) / 10);
      ctx.fillText(txt, ptZ.x - 9, ptZ.y - (i === 0 ? 4 : 0));
      ctx.beginPath();
      ctx.moveTo(ptZ.x, ptZ.y);
      ctx.lineTo(ptZ.x - 4, ptZ.y);
      ctx.stroke();
    }
    ctx.font = '700 12.5px ' + fontFamily;
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(zLabel, zTop.x + 12, zTop.y - 10);
    ctx.restore();
    return corners;
  }

  function drawSineBraid3D(ctx, project, domain, landmarks, mode, perspective, D, zHeightNorm, alpha) {
    if (!landmarks || landmarks.length === 0) return;
    const steps = 96;
    const toNormX = (u) => ((u - domain.uMin) / (domain.uMax - domain.uMin)) * 2 - 1;
    const toNormY = (v) => ((v - domain.vMin) / (domain.vMax - domain.vMin)) * 2 - 1;
    const isPeriodic = mode === 'plank';
    const fontFamily = getComputedStyle(document.body).fontFamily;

    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 0.92 : alpha;
    ctx.lineWidth = 2.0;

    for (let k = 0; k < landmarks.length; k += 1) {
      const lm = landmarks[k];
      ctx.strokeStyle = lm.color;
      ctx.beginPath();
      let penDown = false;
      let prevV = null;
      let firstPt = null;

      for (let i = 0; i <= steps; i += 1) {
        const u = domain.uMin + (i / steps) * (domain.uMax - domain.uMin);
        let v;
        if (isPeriodic && perspective === 'toss-noodle') {
          const yRot = lm.x * Math.sin(u) + lm.y * Math.cos(u);
          v = (((-yRot - domain.vMin) % D) + D) % D + domain.vMin;
        } else if (isPeriodic) {
          const pRaw = lm.x * Math.cos(u) + lm.y * Math.sin(u);
          v = (((pRaw - domain.vMin) % D) + D) % D + domain.vMin;
        } else {
          v = lm.x * Math.cos(u) + lm.y * Math.sin(u);
        }

        const inBounds = v >= domain.vMin - 1e-6 && v <= domain.vMax + 1e-6;
        const wrapped = isPeriodic && prevV !== null && Math.abs(v - prevV) > D * 0.45;
        if (!inBounds || wrapped) {
          penDown = false;
        } else {
          const clampedV = Math.max(domain.vMin, Math.min(domain.vMax, v));
          const pt = project(toNormX(u), toNormY(clampedV), zHeightNorm || 0.002);
          if (!penDown) {
            ctx.moveTo(pt.x, pt.y);
            penDown = true;
            if (!firstPt) firstPt = pt;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        }
        prevV = v;
      }
      ctx.stroke();

      if (firstPt && lm.label && (zHeightNorm || 0) < 0.02) {
        ctx.save();
        ctx.font = '700 10.5px ' + fontFamily;
        ctx.fillStyle = lm.color;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(lm.label, firstPt.x - 4, firstPt.y);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawSlicePlane3D(ctx, project, domain, theta, profile, zMax, color) {
    const toNormX = (u) => ((u - domain.uMin) / (domain.uMax - domain.uMin)) * 2 - 1;
    const toNormZ = (z) => Math.max(0, Math.min(1.06, z / zMax));
    const clampedU = Math.max(domain.uMin, Math.min(domain.uMax, theta));
    const nx = toNormX(clampedU);

    // Translucent glass cutting plane
    const c0 = project(nx, -1, 0);
    const c1 = project(nx, 1, 0);
    const c2 = project(nx, 1, 1);
    const c3 = project(nx, -1, 1);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(200, 90, 50, 0.09)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 90, 50, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.restore();

    // Terraced cross-section profile
    if (profile && profile.length > 0) {
      const Gv = profile.length;
      ctx.save();
      ctx.beginPath();
      const baseStart = project(nx, -1, 0);
      ctx.moveTo(baseStart.x, baseStart.y);
      for (let iv = 0; iv < Gv; iv += 1) {
        const y0 = (iv / Gv) * 2 - 1;
        const y1 = ((iv + 1) / Gv) * 2 - 1;
        const nz = toNormZ(profile[iv]);
        const pa = project(nx, y0, nz);
        const pb = project(nx, y1, nz);
        ctx.lineTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
      }
      const baseEnd = project(nx, 1, 0);
      ctx.lineTo(baseEnd.x, baseEnd.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(200, 90, 50, 0.34)';
      ctx.fill();
      ctx.strokeStyle = color || COLORS.accent;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  function exactLevelColor(val) {
    if (val <= 0.01) return [238, 229, 211];
    if (val < 1.5) return [92, 180, 169];   // 1: soft steinteal
    if (val < 2.5) return [30, 127, 116];   // 2: rich steinteal
    if (val < 3.5) return [214, 152, 58];   // 3: warm amber-gold
    if (val < 5.0) return [200, 90, 50];    // 4: terracotta
    return [148, 49, 28];                   // 5+: deep brick
  }

  function pushPrismFaces(faceList, project, Gu, Gv, topGrid, botGrid, zMax, colorFn, alpha, strokeColor) {
    const toNormZ = (z) => Math.max(0, Math.min(1.06, z / zMax));
    const du = 2 / Gu;
    const dv = 2 / Gv;

    const shadeRgb = (rgb, factor) => [
      Math.min(255, Math.round(rgb[0] * factor)),
      Math.min(255, Math.round(rgb[1] * factor)),
      Math.min(255, Math.round(rgb[2] * factor))
    ];
    const rgbaStr = (rgb, a) => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')';

    for (let iv = 0; iv < Gv; iv += 1) {
      const y0 = -1 + iv * dv;
      const y1 = y0 + dv;
      for (let iu = 0; iu < Gu; iu += 1) {
        const idx = iv * Gu + iu;
        const hTop = topGrid[idx];
        const hBot = botGrid ? botGrid[idx] : 0;
        if (hTop - hBot <= 1e-4) continue;

        const x0 = -1 + iu * du;
        const x1 = x0 + du;
        const zT = toNormZ(hTop);
        const zB = toNormZ(hBot);
        const baseRgb = colorFn(hTop, hBot, iu, iv);

        // Top face
        const t0 = project(x0, y0, zT);
        const t1 = project(x1, y0, zT);
        const t2 = project(x1, y1, zT);
        const t3 = project(x0, y1, zT);
        const topRgb = shadeRgb(baseRgb, 1.05);
        faceList.push({
          pts: [t0, t1, t2, t3],
          camZ: (t0.camZ + t1.camZ + t2.camZ + t3.camZ) * 0.25,
          fill: rgbaStr(topRgb, alpha),
          stroke: strokeColor
        });

        // Exposed vertical cliff faces against neighbors
        const neighbors = [
          { di: -1, dj: 0, e0: [x0, y0], e1: [x0, y1], shade: 0.78 },
          { di: 1, dj: 0, e0: [x1, y0], e1: [x1, y1], shade: 0.86 },
          { di: 0, dj: -1, e0: [x0, y0], e1: [x1, y0], shade: 0.72 },
          { di: 0, dj: 1, e0: [x0, y1], e1: [x1, y1], shade: 0.90 }
        ];
        for (let k = 0; k < 4; k += 1) {
          const nb = neighbors[k];
          const ni = iu + nb.di;
          const nj = iv + nb.dj;
          let nbrTop = hBot;
          if (ni >= 0 && ni < Gu && nj >= 0 && nj < Gv) {
            const nIdx = nj * Gu + ni;
            const nTop = topGrid[nIdx];
            const nBot = botGrid ? botGrid[nIdx] : 0;
            if (nTop - nBot > 1e-4) {
              nbrTop = Math.max(hBot, Math.min(hTop, nTop));
            }
          }
          if (hTop - nbrTop > 1e-4) {
            const zn = toNormZ(nbrTop);
            const p0 = project(nb.e0[0], nb.e0[1], zn);
            const p1 = project(nb.e1[0], nb.e1[1], zn);
            const p2 = project(nb.e1[0], nb.e1[1], zT);
            const p3 = project(nb.e0[0], nb.e0[1], zT);
            faceList.push({
              pts: [p0, p1, p2, p3],
              camZ: (p0.camZ + p1.camZ + p2.camZ + p3.camZ) * 0.25,
              fill: rgbaStr(shadeRgb(baseRgb, nb.shade), Math.min(1, alpha + 0.08)),
              stroke: strokeColor
            });
          }
        }
      }
    }
  }

  function flushFaces(ctx, faceList) {
    faceList.sort((a, b) => a.camZ - b.camZ);
    ctx.save();
    for (let i = 0; i < faceList.length; i += 1) {
      const f = faceList[i];
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      ctx.lineTo(f.pts[1].x, f.pts[1].y);
      ctx.lineTo(f.pts[2].x, f.pts[2].y);
      ctx.lineTo(f.pts[3].x, f.pts[3].y);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      if (f.stroke) {
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = 0.45;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawScatterOnFloor3D(ctx, project, tracker, domain) {
    const stored = tracker.storedCount;
    if (stored <= 0) return;
    const toNormX = (u) => ((u - domain.uMin) / (domain.uMax - domain.uMin)) * 2 - 1;
    const toNormY = (v) => ((v - domain.vMin) / (domain.vMax - domain.vMin)) * 2 - 1;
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
      ctx.arc(spPt.x, spPt.y, stored > 600 ? 2.1 : 2.8, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw2DSliceCaliper(ctx, viewHalf) {
    if (!state.sliceEnabled || state.geometry.segments.length === 0 || state.isDrawing) return;
    const theta = (state.sliceDeg * Math.PI) / 180;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const sl = computeAngleSlice(state.geometry, theta, state.mode, state.perspective, state.D, state.geometry.boundingRadius, 32);

    // Parallel support caliper lines at pMin and pMax
    drawLineNormalToScreen(ctx, theta, sl.pMin, viewHalf, 'rgba(200, 90, 50, 0.82)', 2.0, [8, 5]);
    drawLineNormalToScreen(ctx, theta, sl.pMax, viewHalf, 'rgba(200, 90, 50, 0.82)', 2.0, [8, 5]);

    // Caliper bar offset tangentially outside the shape
    const barOffset = Math.min(viewHalf * 0.88, Math.max(0.75, state.geometry.maxRadius + 0.16));
    const tx = -st;
    const ty = ct;
    const aW = { x: sl.pMin * ct + tx * barOffset, y: sl.pMin * st + ty * barOffset };
    const bW = { x: sl.pMax * ct + tx * barOffset, y: sl.pMax * st + ty * barOffset };
    const aSc = worldToScreen(aW.x, aW.y, viewHalf);
    const bSc = worldToScreen(bW.x, bW.y, viewHalf);

    ctx.save();
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(aSc.x, aSc.y);
    ctx.lineTo(bSc.x, bSc.y);
    ctx.stroke();
    ctx.restore();

    const angScreen = Math.atan2(bSc.y - aSc.y, bSc.x - aSc.x);
    drawArrowHead(ctx, bSc.x, bSc.y, angScreen, COLORS.accent, 6.5);
    drawArrowHead(ctx, aSc.x, aSc.y, angScreen + Math.PI, COLORS.accent, 6.5);

    const midSc = worldToScreen(
      (aW.x + bW.x) * 0.5 + tx * 0.12,
      (aW.y + bW.y) * 0.5 + ty * 0.12,
      viewHalf
    );
    drawPillLabel(ctx, midSc.x, midSc.y, 'w(' + state.sliceDeg + '°) = ' + sl.width.toFixed(3), {
      border: COLORS.accent,
      fg: COLORS.accent
    });
  }

  function render3DCanvas() {
    if (!mainCtx) return;
    const ctx = mainCtx;
    const w = mainSize.w;
    const h = mainSize.h;
    const tracker = state.distTracker;
    const d = tracker.domain;
    const N = tracker.totalCount;
    const zMode = state.zMode;
    const isExact = zMode === 'exact-n' || zMode === 'exact-hit';
    const isDensity = zMode === 'density';
    const fontFamily = getComputedStyle(document.body).fontFamily;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = COLORS.surface;
    ctx.fillRect(0, 0, w, h);

    const project = createOrbitProjector(w, h);
    const { walls, backWalls } = draw3DBoxFloorAndWalls(ctx, project);

    const toNormX = (u) => ((u - d.uMin) / (d.uMax - d.uMin)) * 2 - 1;
    const toNormY = (v) => ((v - d.vMin) / (d.vMax - d.vMin)) * 2 - 1;

    let zMax = 4;
    let zLabel = 'Crossings n';
    let zDecimals = 0;
    let zTicksCount = 4;
    let exactMesa = null;
    let smoothSurface = null;
    let uniformH = 1 / d.area;

    if (isExact) {
      exactMesa = computeExactMesa(state.geometry, d, state.mode, state.perspective, state.D, state.geometry.boundingRadius, zMode, EXACT_MESA_GU, EXACT_MESA_GV);
      zMax = zMode === 'exact-hit' ? 2 : Math.max(2, Math.ceil(Math.max(1, exactMesa.maxVal) * 1.05));
      zLabel = zMode === 'exact-hit' ? 'Hit 1[n ≥ 1]' : 'Exact Crossings n';
      zTicksCount = Math.min(6, Math.max(2, zMax));
    } else {
      smoothSurface = computeSmoothSurface(tracker, zMode);
      uniformH = smoothSurface.uniformHeight;
      if (isDensity) {
        zMax = N > 0 ? Math.max(uniformH * 1.9, smoothSurface.maxVal * 1.16) : uniformH * 2.0;
        zLabel = 'Density f';
        zDecimals = 2;
        zTicksCount = 4;
      } else {
        zMax = N > 0 ? Math.max(2, Math.ceil(smoothSurface.maxVal * 1.08)) : 4;
        zLabel = 'Sampled n';
        zTicksCount = Math.min(6, Math.max(2, Math.round(zMax)));
      }
    }
    const toNormZ = (z) => Math.max(0, Math.min(1.08, z / zMax));

    // Draw actual Monte Carlo scatter dots on floor Z = 0
    drawScatterOnFloor3D(ctx, project, tracker, d);

    // Vertex sine-wave braid on the floor
    if (state.showBraid) {
      const landmarks = getLandmarkVertices(state.activePreset, state.geometry);
      drawSineBraid3D(ctx, project, d, landmarks, state.mode, state.perspective, state.D, 0.004, 0.9);
    }

    // Back uniform reference line in density mode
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
    if (isDensity) drawUniformPerimeter(backWalls, 0.82);

    // Render 3D surface
    if (isExact && exactMesa && state.geometry.segments.length > 0) {
      const faceList = [];
      pushPrismFaces(
        faceList,
        project,
        exactMesa.Gu,
        exactMesa.Gv,
        exactMesa.values,
        null,
        zMax,
        (hTop) => exactLevelColor(hTop),
        0.82,
        'rgba(27, 54, 93, 0.14)'
      );
      flushFaces(ctx, faceList);
    } else if (!isExact && N > 0 && smoothSurface) {
      const G = smoothSurface.G;
      const vals = smoothSurface.values;
      const pts = new Array(G * G);
      const zScale = 1.28;
      for (let iv = 0; iv < G; iv += 1) {
        const vNorm = ((iv + 0.5) / G) * 2 - 1;
        for (let iu = 0; iu < G; iu += 1) {
          const uNorm = ((iu + 0.5) / G) * 2 - 1;
          const idx = iv * G + iu;
          const zNorm = toNormZ(vals[idx]);
          pts[idx] = { ...project(uNorm, vNorm, zNorm), wx: uNorm, wy: vNorm, wz: zNorm * zScale, rawZ: vals[idx] };
        }
      }
      const colorMax = isDensity ? Math.max(uniformH * 1.4, smoothSurface.maxVal) : Math.max(2, smoothSurface.maxVal);
      const colorMin = isDensity ? Math.min(smoothSurface.minVal, uniformH * 0.5) : 0;
      const colorSpan = Math.max(1e-6, colorMax - colorMin);
      const quads = [];
      for (let iv = 0; iv < G - 1; iv += 1) {
        for (let iu = 0; iu < G - 1; iu += 1) {
          const a = pts[iv * G + iu];
          const b = pts[iv * G + (iu + 1)];
          const c = pts[(iv + 1) * G + (iu + 1)];
          const e = pts[(iv + 1) * G + iu];
          const avgCamZ = (a.camZ + b.camZ + c.camZ + e.camZ) * 0.25;
          const avgRawZ = (a.rawZ + b.rawZ + c.rawZ + e.rawZ) * 0.25;
          const v1x = c.wx - a.wx; const v1y = c.wy - a.wy; const v1z = c.wz - a.wz;
          const v2x = e.wx - b.wx; const v2y = e.wy - b.wy; const v2z = e.wz - b.wz;
          let nx = v1y * v2z - v1z * v2y;
          let ny = v1z * v2x - v1x * v2z;
          let nz = v1x * v2y - v1y * v2x;
          if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const nLen = Math.hypot(nx, ny, nz) || 1;
          const ndl = Math.max(0, (nx * -0.45 + ny * -0.55 + nz * 0.70) / nLen);
          const shade = 0.78 + 0.30 * ndl;
          const tCol = isDensity ? (avgRawZ - colorMin) / colorSpan : Math.min(1, avgRawZ / colorSpan);
          const rgb = surfaceColorRamp(tCol);
          quads.push({
            a, b, c, e, avgCamZ,
            fill: 'rgba(' + Math.min(255, Math.round(rgb[0] * shade)) + ',' + Math.min(255, Math.round(rgb[1] * shade)) + ',' + Math.min(255, Math.round(rgb[2] * shade)) + ',0.78)'
          });
        }
      }
      quads.sort((q1, q2) => q1.avgCamZ - q2.avgCamZ);
      ctx.save();
      ctx.strokeStyle = 'rgba(27, 54, 93, 0.14)';
      ctx.lineWidth = 0.6;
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

    if (isDensity) drawUniformPerimeter([walls[2], walls[3]], 0.52);

    // Interactive angle-slice plane & cross-section profile
    if (state.sliceEnabled && state.geometry.segments.length > 0) {
      const sliceRad = (state.sliceDeg * Math.PI) / 180;
      const sl = computeAngleSlice(state.geometry, sliceRad, state.mode, state.perspective, state.D, state.geometry.boundingRadius, EXACT_MESA_GV);
      const prof = zMode === 'exact-hit' ? sl.profile.map((v) => (v >= 1 ? 1 : 0)) : sl.profile;
      if (!isDensity) {
        drawSlicePlane3D(ctx, project, d, sliceRad, prof, zMax, COLORS.accent);
      } else {
        drawSlicePlane3D(ctx, project, d, sliceRad, null, zMax, COLORS.accent);
      }
    }

    // Latest generated sample drop-pin
    if (tracker.lastSample && N > 0) {
      const ls = tracker.lastSample;
      const nx = toNormX(ls.u);
      const ny = toNormY(ls.v);
      let pinZ = 0;
      if (isExact && exactMesa) {
        const iu = Math.max(0, Math.min(exactMesa.Gu - 1, Math.floor(((ls.u - d.uMin) / (d.uMax - d.uMin)) * exactMesa.Gu)));
        const iv = Math.max(0, Math.min(exactMesa.Gv - 1, Math.floor(((ls.v - d.vMin) / (d.vMax - d.vMin)) * exactMesa.Gv)));
        pinZ = exactMesa.values[iv * exactMesa.Gu + iu];
      } else if (smoothSurface) {
        pinZ = sampleSurfaceAt(smoothSurface, ls.u, ls.v);
      }
      const fPt = project(nx, ny, 0);
      const sPt = project(nx, ny, toNormZ(pinZ));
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

    const corners = draw3DBoxAxes(ctx, project, w, d, zMax, zLabel, zDecimals, zTicksCount);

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

    // Bottom-right compact legend
    const legY = h - 22;
    ctx.save();
    ctx.font = '700 11.5px ' + fontFamily;
    ctx.textBaseline = 'middle';
    const items = isExact
      ? [
          { label: 'n = 1', color: 'rgb(92,180,169)' },
          { label: 'n = 2', color: 'rgb(30,127,116)' },
          { label: 'n ≥ 3', color: COLORS.accent }
        ]
      : [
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

    if (!isExact && N === 0) {
      drawPillLabel(ctx, w * 0.5, h * 0.44, 'Run tosses to plot empirical samples & KDE surface', {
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

    draw2DSliceCaliper(ctx, viewHalf);
    drawCoordinateOverlay(ctx, viewHalf);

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

  /* ---------- 5-Act Interactive Walkthrough Tour ---------- */

  const TOUR_STORAGE_KEY = 'buffon_noodle_5act_tour_v1';
  const TOUR_ACT_FIRST_STEP = { 1: 0, 2: 3, 3: 4, 4: 5, 5: 7 };
  const TOUR_ACT_TITLES = {
    1: 'Two Random Numbers Make a Line',
    2: 'Changing Reference Frames',
    3: 'Closed Loops & Barbier’s Constant Width',
    4: 'Breaking Convexity & Broken Noodles',
    5: 'Entering 3D (θ, p) Parameter Space'
  };

  const tourState = {
    isOpen: false,
    stepIndex: 0,
    visitedSteps: new Set(),
    savedFreehandStrokes: null,
    drewDuringTour: false,
    activeInteractiveEls: [],
    activeInteractiveRects: [],
    positionRaf: null,
    returnFocusEl: null
  };

  function cloneStrokes(strokes) {
    if (!Array.isArray(strokes)) return [];
    return strokes.map((stroke) => stroke.map((pt) => ({ x: pt.x, y: pt.y })));
  }

  function isTourSeen() {
    try {
      return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function markTourSeen() {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch (_) {
      /* ignore storage errors in restricted contexts */
    }
  }

  function applyTourBaseState(cfg) {
    stopAutoRun();
    if (cfg.mode) state.mode = cfg.mode;
    if (cfg.perspective) state.perspective = cfg.perspective;
    if (typeof cfg.D === 'number') {
      state.D = cfg.D;
      dom.plankSpacingRange.value = cfg.D.toFixed(2);
      dom.plankSpacingReadout.textContent = 'D = ' + cfg.D.toFixed(2);
      dom.spacingButtons.forEach((btn) => {
        btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.spacing) - cfg.D) < 1e-6);
      });
    }
    dom.perspectiveButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.perspective === state.perspective);
    });

    if (typeof cfg.showCoords === 'boolean') {
      state.showCoords = cfg.showCoords;
      dom.showCoordsToggle.checked = cfg.showCoords;
    }
    if (typeof cfg.showHull === 'boolean') {
      state.showHull = cfg.showHull;
      dom.showHullToggle.checked = cfg.showHull;
    }
    if (typeof cfg.sliceEnabled === 'boolean') {
      state.sliceEnabled = cfg.sliceEnabled;
      dom.sliceToggle.checked = cfg.sliceEnabled;
    }
    if (typeof cfg.sliceDeg === 'number') {
      state.sliceDeg = cfg.sliceDeg;
      dom.sliceThetaSlider.value = String(cfg.sliceDeg);
      dom.sliceThetaReadout.textContent = cfg.sliceDeg + '°';
    }
    if (cfg.zMode) state.zMode = cfg.zMode;
    if (typeof cfg.showBraid === 'boolean') {
      state.showBraid = cfg.showBraid;
      dom.showBraidToggle.checked = cfg.showBraid;
    }
    if (cfg.resetCamera) {
      state.camera.yaw = DEFAULT_CAMERA.yaw;
      state.camera.pitch = DEFAULT_CAMERA.pitch;
    }
    if (cfg.preset) {
      state.activePreset = cfg.preset;
      if (cfg.preset === 'freehand') {
        state.geometry = buildGeometry(state.freehandStrokes);
      } else {
        state.geometry = buildGeometry(createPresetStrokes(cfg.preset));
      }
    }
    if (cfg.stageView) {
      state.stageView = cfg.stageView;
    }
    state.isDrawing = false;
    state.currentRawStroke = [];
    state.lockedViewHalf = null;

    syncModeUi();
    syncStageViewUi();
    updatePresetUi();
    resetTosses();
  }

  function firePreferredHitSingleToss(maxAttempts) {
    if (state.geometry.segments.length === 0) return;
    const tries = maxAttempts || 20;
    const R = state.geometry.boundingRadius;
    let chosen = null;
    for (let i = 0; i < tries; i += 1) {
      const res = runCroftonTrial(state.geometry, R, Math.random, true);
      chosen = res;
      if (res.hit) break;
    }
    if (!chosen) return;
    state.totalTrials = 1;
    state.totalCrossings = chosen.crossings;
    state.totalHits = chosen.hit ? 1 : 0;
    recordDistributionSample(state.distTracker, chosen.theta, chosen.p, chosen.crossings, Math.random);
    state.lineTrail.push({ theta: chosen.theta, p: chosen.p, hit: chosen.hit });
    state.lastTrial = chosen;
    recordHistoryPoint();
    updateReadouts(true);
    renderMainCanvas();
    renderChartCanvas();
  }

  const TOUR_STEPS = [
    {
      act: 1,
      target: '#mainCanvasWrap',
      preferredSide: 'right',
      tone: 'accent',
      companions: [
        { selector: '.mode-switch', label: 'Setup: Mode A', interactive: false, badgePos: 'bottom-left' },
        { selector: '#stage2dTools', label: 'Setup: Show coordinates', interactive: false, badgePos: 'top-right' }
      ],
      title: 'How Two Random Numbers Become a Line',
      body: [
        'In <span class="tour-ui-chip">Mode A</span>, each line is drawn from two uniform numbers: a normal angle <span class="tour-math">θ ∈ [0, π)</span> and a signed distance <span class="tour-math">p ∈ [−R, R]</span> from the origin, forming <span class="tour-math">x cos θ + y sin θ = p</span>.',
        'With <span class="tour-ui-chip">Show coordinates</span> enabled, you see both coordinates drawn right on the <strong>Unit Needle</strong> — zero center bias, every orientation equally likely.'
      ],
      callout: '<strong>Next up:</strong> click <strong>Next</strong> to try the Toss Panel (or press <span class="tour-math">T</span> right now for another line).',
      prepare: () => {
        applyTourBaseState({
          mode: 'crofton',
          stageView: '2d',
          preset: 'needle',
          showCoords: true,
          sliceEnabled: false,
          showHull: false
        });
        firePreferredHitSingleToss(20);
      }
    },
    {
      act: 1,
      target: '.sim-card',
      preferredSide: 'top',
      wide: true,
      tone: 'accent',
      companions: [
        { selector: '#mainCanvasWrap', label: 'Live 2D Arena', interactive: false, badgePos: 'top-right' },
        { selector: '#trialsCard', label: 'Toss Counter', interactive: false, badgePos: 'bottom-right' }
      ],
      title: 'The Toss Panel: One Throw or Thousands',
      body: [
        'Use <span class="tour-ui-chip">+1 Toss</span> (<span class="tour-math">T</span>) to inspect individual hits and glowing crossing dots, or launch quick Monte Carlo bursts with <span class="tour-ui-chip">+10</span>, <span class="tour-ui-chip">+100</span>, and <span class="tour-ui-chip">+1,000</span>.',
        'Click <span class="tour-ui-chip">Auto-Run</span> (<span class="tour-math">Space</span>) and drag <span class="tour-ui-chip">Speed</span> up to <span class="tour-math">1,500 /s</span> to watch convergence smoothly, or press <span class="tour-ui-chip">Reset Tosses</span> (<span class="tour-math">R</span>) — which clears counters without erasing freehand art.'
      ],
      callout: '<strong>Try it live:</strong> click <span class="tour-ui-chip">+1 Toss</span> or <span class="tour-ui-chip">+100</span> right inside this spotlight and watch the arena and counter update.',
      prepare: () => {
        if (!(state.mode === 'crofton' && state.stageView === '2d' && state.activePreset === 'needle' && state.totalTrials >= 1)) {
          applyTourBaseState({
            mode: 'crofton',
            stageView: '2d',
            preset: 'needle',
            showCoords: true,
            sliceEnabled: false,
            showHull: false
          });
          firePreferredHitSingleToss(20);
        } else {
          state.showCoords = true;
          state.sliceEnabled = false;
          state.showHull = false;
          dom.showCoordsToggle.checked = true;
          dom.sliceToggle.checked = false;
          dom.showHullToggle.checked = false;
          syncStageViewUi();
          updateReadouts(false);
          renderMainCanvas();
          renderChartCanvas();
        }
      }
    },
    {
      act: 1,
      target: '#readoutGrid',
      preferredSide: 'top',
      tone: 'accent',
      companions: [
        { selector: '.chart-card', label: 'Live Convergence', interactive: false, badgePos: 'bottom-right' },
        { selector: '[data-preset="needle"]', label: 'Preset: Unit Needle', interactive: false, badgePos: 'top-left' }
      ],
      title: 'Stick Length vs. Rubber-Band Hull',
      body: [
        'After 500+ throws on <span class="tour-ui-chip">Unit Needle</span> (<span class="tour-math">L = 1.0000</span>), compare the two live estimators side by side and watch the traces settle in <span class="tour-ui-chip">Live Convergence</span>.',
        'Counting crossings drives <span class="tour-accent">Crofton <span class="hat">L</span> → 1.00</span>, while 1-bit hit-or-miss drives <span class="tour-teal">1-Bit <span class="hat">Hull</span> → 2.00</span> — a rubber band around a flat stick runs out one side and back the other!'
      ],
      callout: '<strong>Tip:</strong> after the tour, hover any card’s <span class="tour-ui-chip">i</span> badge for its exact formula tooltip.',
      prepare: () => {
        if (state.mode === 'crofton' && state.stageView === '2d' && state.activePreset === 'needle' && state.showCoords) {
          const needed = Math.max(0, 500 - state.totalTrials);
          if (needed > 0) runBatch(needed, false);
        } else {
          applyTourBaseState({
            mode: 'crofton',
            stageView: '2d',
            preset: 'needle',
            showCoords: true,
            sliceEnabled: false,
            showHull: false
          });
          runBatch(500, false);
        }
      }
    },
    {
      act: 2,
      target: '#modeSettingsCard',
      dockOver: '.chart-card',
      wide: true,
      tone: 'teal',
      companions: [
        { selector: '#modePlankBtn', label: 'Active: Mode B', interactive: false, badgePos: 'bottom-right' },
        { selector: '#mainCanvasWrap', label: 'Plank Arena', interactive: false, badgePos: 'top-right' },
        { selector: '.sim-card', label: 'Toss Panel', interactive: true, badgePos: 'top-right' }
      ],
      title: 'Drop the Floor or Toss the Noodle',
      body: [
        '<span class="tour-ui-chip">Mode B</span> (Buffon’s Plank Floor) bundles an infinite parallel grid spaced by <span class="tour-math">D</span> into every throw, following <span class="tour-math"><span class="hat">L</span> = (πD / 2) · (Crossings / Tosses)</span>.',
        'Whether you drop a rotated floor onto a fixed needle or toss a spinning needle onto fixed floorboards, both reference frames yield identical crossing statistics.'
      ],
      callout: '<strong>Try it live:</strong> toggle <span class="tour-ui-chip">Toss Noodle onto Floor</span>, switch spacing <span class="tour-math">D</span>, and click <span class="tour-ui-chip">+1 Toss</span> while watching the plank arena.',
      prepare: () => {
        applyTourBaseState({
          mode: 'plank',
          D: 0.50,
          perspective: 'drop-floor',
          stageView: '2d',
          preset: 'needle',
          showCoords: true,
          sliceEnabled: false,
          showHull: false
        });
        runBatch(5, true);
        let guard = 0;
        while (state.lastTrial && !state.lastTrial.hit && guard < 6) {
          runBatch(1, true);
          guard += 1;
        }
      }
    },
    {
      act: 3,
      target: '#stageSliceTools',
      dockOver: '.chart-card',
      wide: true,
      tone: 'accent',
      companions: [
        { selector: '#mainCanvasWrap', label: 'Support Calipers w(θ)', interactive: false, badgePos: 'bottom-right' },
        { selector: '[data-preset="reuleaux"]', label: 'Preset: Reuleaux △', interactive: true, badgePos: 'bottom-left' },
        { selector: '[data-preset="circle"]', label: 'Compare: Circle', interactive: true, badgePos: 'top-right' }
      ],
      title: 'A Three-Cornered Curve with Perimeter π',
      body: [
        'The <span class="tour-ui-chip">Reuleaux △</span> is built from three circular arcs of radius <span class="tour-math">1</span>. Its corners look pointy, yet its parallel support calipers never widen or shrink.',
        'Because directional width stays locked at <span class="tour-math">w(θ) = 1.000</span> — matching <span class="tour-ui-chip">Circle (d = 1)</span> at every angle — Cauchy–Crofton proves both curves share perimeter <span class="tour-math">π ≈ 3.1416</span> (<strong>Barbier’s Theorem</strong>).'
      ],
      callout: '<strong>Try it live:</strong> drag <span class="tour-ui-chip">Slice θ</span> and click between <span class="tour-ui-chip">Reuleaux △</span> and <span class="tour-ui-chip">Circle (d = 1)</span> — watch <span class="tour-math">w(θ)</span> stay locked at <span class="tour-math">1.000</span>.',
      prepare: () => {
        applyTourBaseState({
          mode: 'crofton',
          stageView: '2d',
          preset: 'reuleaux',
          showCoords: false,
          sliceEnabled: true,
          sliceDeg: 60,
          showHull: false
        });
        runBatch(600, false);
      }
    },
    {
      act: 4,
      target: '.chart-card',
      preferredSide: 'top',
      wide: true,
      tone: 'accent',
      companions: [
        { selector: '#mainCanvasWrap', label: 'Pentagram + Hull', interactive: false, badgePos: 'top-right' },
        { selector: '[data-preset="pentagram-full"]', label: 'Preset: Full Pentagram', interactive: false, badgePos: 'bottom-right' },
        { selector: 'label[for="showHullToggle"]', label: 'Hull Overlay On', interactive: false, badgePos: 'top-right' }
      ],
      title: 'All Crossings vs. 1-Bit Hit-or-Miss',
      body: [
        'On <span class="tour-ui-chip">Full Pentagram</span> with the dashed hull overlay on, the two chart traces split decisively apart: counting every crossing pushes <span class="tour-accent"><span class="hat">L</span> → 5φ ≈ 8.09</span> as lines pierce <span class="tour-math">n = 2</span> or <span class="tour-math">4</span> segments at once.',
        'Meanwhile <span class="tour-teal">1-Bit <span class="hat">Hull</span></span> locks onto <span class="tour-math">5.00</span> — blind to all five interior star chords tucked inside the outer pentagon.'
      ],
      callout: '<strong>Act IV Aha:</strong> the vertical gap between the terracotta and navy traces measures the hidden interior arc length!',
      prepare: () => {
        applyTourBaseState({
          mode: 'crofton',
          stageView: '2d',
          preset: 'pentagram-full',
          showCoords: true,
          sliceEnabled: false,
          showHull: true
        });
        runBatch(800, false);
      }
    },
    {
      act: 4,
      target: '#mainCanvasWrap',
      dockOver: '.chart-card',
      wide: true,
      tone: 'teal',
      companions: [
        { selector: '.shapes-card', label: 'Freehand & Broken-Noodle Tools', interactive: true, badgePos: 'top-right' },
        { selector: '.sim-card', label: 'Toss Lines on Your Sketch', interactive: true, badgePos: 'top-right' },
        { selector: '#readoutGrid', label: 'Live Length & Gap Check', interactive: false, badgePos: 'top-right' }
      ],
      title: 'Draw Your Own Freehand (or Broken!) Noodle',
      body: [
        'Sketch a curve directly on the spotlighted canvas, or check <span class="tour-ui-chip">Allow multiple strokes (broken noodle)</span> to draw two separate islands with an open gap between them.',
        'Lines slipping through the empty gap push <span class="tour-teal">1-Bit <span class="hat">Hull</span></span> below <span class="tour-math">Perim(conv)</span> (<em>gap-sensitive!</em>), while full crossing counts <span class="tour-accent"><span class="hat">L</span></span> rely on linearity of expectation to measure <span class="tour-math">L₁ + L₂</span> regardless of position.'
      ],
      callout: '<strong>Hands-on:</strong> draw on the canvas, then click <span class="tour-ui-chip">+100</span> or <span class="tour-ui-chip">Auto-Run</span> — any brand-new sketch you draw is kept when you finish!',
      prepare: () => {
        applyTourBaseState({
          mode: 'crofton',
          stageView: '2d',
          preset: 'freehand',
          showCoords: true,
          sliceEnabled: false,
          showHull: true
        });
      }
    },
    {
      act: 5,
      target: '#mainCanvasWrap',
      preferredSide: 'right',
      tone: 'teal',
      companions: [
        { selector: '#view3dBtn', label: 'Active: 3D Crofton Mesa', interactive: false, badgePos: 'top-left' },
        { selector: '#stageSliceTools', label: 'Slice θ', interactive: true, badgePos: 'top-right' },
        { selector: 'label[for="showBraidToggle"]', label: 'Sine braid', interactive: true, badgePos: 'bottom-right' },
        { selector: '[data-preset="reuleaux"]', label: 'Preset: Reuleaux △', interactive: false, badgePos: 'bottom-left' }
      ],
      title: 'Points Become Waves, Length Becomes Volume',
      body: [
        'In <span class="tour-ui-chip">3D Crofton Mesa</span>, each 2D corner <span class="tour-math">(x<sub>k</sub>, y<sub>k</sub>)</span> transforms into a dual sine wave <span class="tour-math">p<sub>k</sub>(θ) = x<sub>k</sub> cos θ + y<sub>k</sub> sin θ</span> braided across the <span class="tour-math">(θ, p)</span> floor.',
        'The <span class="tour-ui-chip">Reuleaux △</span> rises into a snaking 2-story causeway whose cross-section width stays <span class="tour-math">1.000</span> at every angle — turning Barbier’s Theorem into Cavalieri’s sheared stack of cards!'
      ],
      callout: '<strong>Try it live:</strong> drag the 3D canvas to orbit, drag <span class="tour-ui-chip">Slice θ</span>, or toggle <span class="tour-ui-chip">Sine braid</span>.',
      prepare: () => {
        applyTourBaseState({
          mode: 'crofton',
          stageView: '3d',
          preset: 'reuleaux',
          showCoords: true,
          sliceEnabled: true,
          sliceDeg: 60,
          showHull: false,
          zMode: 'exact-n',
          showBraid: true,
          resetCamera: true
        });
        runBatch(400, false);
      }
    },
    {
      act: 5,
      target: '#stageSubbar',
      preferredSide: 'right',
      tone: 'accent',
      companions: [
        { selector: '#mainCanvasWrap', label: '3D Mesa (Drag to Orbit)', interactive: true, badgePos: 'bottom-right' },
        { selector: '[data-preset="pentagram-full"]', label: 'Preset: Full Pentagram', interactive: false, badgePos: 'bottom-right' }
      ],
      title: 'Shaving the Star Towers in 3D',
      body: [
        'Over <span class="tour-ui-chip">Full Pentagram</span>, tall terracotta <span class="tour-math">n = 4</span> towers erupt where interior chords cross inside the pentagon slab. Total mesa volume equals <span class="tour-math">2 · L</span>.',
        'Compare all four surfaces in the highlighted bar: <span class="tour-ui-chip">Exact Mesa n</span>, <span class="tour-ui-chip">1-Bit Hull</span> (shaving the towers flat!), <span class="tour-ui-chip">Sampled KDE</span>, and the flat <span class="tour-ui-chip">Uniform PDF f</span>.'
      ],
      callout: '<strong>Try it live:</strong> click <span class="tour-ui-chip">1-Bit Hull</span> right above the canvas to watch the star towers collapse, then click <strong>Finish</strong>.',
      prepare: () => {
        applyTourBaseState({
          mode: 'crofton',
          stageView: '3d',
          preset: 'pentagram-full',
          showCoords: true,
          sliceEnabled: false,
          showHull: false,
          zMode: 'exact-n',
          showBraid: true,
          resetCamera: true
        });
        runBatch(400, false);
      }
    }
  ];

  function scheduleTourPosition() {
    if (!tourState.isOpen) return;
    if (tourState.positionRaf !== null) return;
    tourState.positionRaf = window.requestAnimationFrame(() => {
      tourState.positionRaf = null;
      positionTourOverlay();
    });
  }

  function overlapArea(a, b) {
    const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return ix * iy;
  }

  function isTourEventAllowed(ev) {
    if (!tourState.isOpen) return true;
    const t = ev.target;
    if (t && typeof Node !== 'undefined' && t instanceof Node) {
      if (dom.tourPopover && dom.tourPopover.contains(t)) return true;
      if (dom.startTourBtn && dom.startTourBtn.contains(t)) return true;
      for (let i = 0; i < tourState.activeInteractiveEls.length; i += 1) {
        if (tourState.activeInteractiveEls[i].contains(t)) return true;
      }
    }
    const cx = ev.clientX;
    const cy = ev.clientY;
    if (typeof cx === 'number' && typeof cy === 'number') {
      for (let i = 0; i < tourState.activeInteractiveRects.length; i += 1) {
        const r = tourState.activeInteractiveRects[i];
        if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return true;
      }
    }
    return false;
  }

  function appendMaskHole(rect, rx) {
    const hole = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    hole.setAttribute('x', String(rect.left));
    hole.setAttribute('y', String(rect.top));
    hole.setAttribute('width', String(rect.width));
    hole.setAttribute('height', String(rect.height));
    hole.setAttribute('rx', String(rx));
    hole.setAttribute('ry', String(rx));
    hole.setAttribute('fill', 'black');
    dom.tourMaskHoles.appendChild(hole);
  }

  function positionTourOverlay() {
    if (!tourState.isOpen || !dom.tourOverlay || dom.tourOverlay.hidden) return;
    const step = TOUR_STEPS[tourState.stepIndex];
    if (!step) return;
    const target = document.querySelector(step.target);
    if (!target) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let r = target.getBoundingClientRect();
    if (r.top < 0 || r.bottom > vh || r.left < 0 || r.right > vw) {
      target.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
      r = target.getBoundingClientRect();
    }

    // Sync full-viewport SVG multi-cutout mask
    dom.tourBackdropSvg.setAttribute('viewBox', '0 0 ' + vw + ' ' + vh);
    dom.tourBackdropSvg.setAttribute('width', String(vw));
    dom.tourBackdropSvg.setAttribute('height', String(vh));
    dom.tourMaskBg.setAttribute('width', String(vw));
    dom.tourMaskBg.setAttribute('height', String(vh));
    dom.tourBackdropRect.setAttribute('width', String(vw));
    dom.tourBackdropRect.setAttribute('height', String(vh));

    while (dom.tourMaskHoles.firstChild) dom.tourMaskHoles.removeChild(dom.tourMaskHoles.firstChild);
    while (dom.tourCompanionsLayer.firstChild) dom.tourCompanionsLayer.removeChild(dom.tourCompanionsLayer.firstChild);

    tourState.activeInteractiveEls = [];
    tourState.activeInteractiveRects = [];

    const pad = 6;
    const sx = Math.max(0, Math.floor(r.left - pad));
    const sy = Math.max(0, Math.floor(r.top - pad));
    const sr = Math.min(vw, Math.ceil(r.right + pad));
    const sb = Math.min(vh, Math.ceil(r.bottom + pad));
    const sw = Math.max(0, sr - sx);
    const sh = Math.max(0, sb - sy);
    const spotRect = { left: sx, top: sy, right: sr, bottom: sb, width: sw, height: sh };

    appendMaskHole(spotRect, 12);
    tourState.activeInteractiveEls.push(target);
    tourState.activeInteractiveRects.push(spotRect);

    dom.tourSpotlight.style.left = sx + 'px';
    dom.tourSpotlight.style.top = sy + 'px';
    dom.tourSpotlight.style.width = sw + 'px';
    dom.tourSpotlight.style.height = sh + 'px';
    dom.tourSpotlight.classList.toggle('is-teal', step.tone === 'teal');

    // Render companion SVG mask holes, dashed rings, and floating locator badges
    const interactiveCompRects = [];
    const softCompRects = [];
    const comps = Array.isArray(step.companions) ? step.companions : [];
    for (let i = 0; i < comps.length; i += 1) {
      const comp = comps[i];
      const el = document.querySelector(comp.selector);
      if (!el || el.offsetParent === null) continue;
      const cr = el.getBoundingClientRect();
      if (cr.width <= 0 || cr.height <= 0) continue;

      const cPad = 5;
      const cx = Math.max(0, Math.floor(cr.left - cPad));
      const cy = Math.max(0, Math.floor(cr.top - cPad));
      const cRight = Math.min(vw, Math.ceil(cr.right + cPad));
      const cBottom = Math.min(vh, Math.ceil(cr.bottom + cPad));
      const cRect = {
        left: cx,
        top: cy,
        right: cRight,
        bottom: cBottom,
        width: Math.max(0, cRight - cx),
        height: Math.max(0, cBottom - cy)
      };

      appendMaskHole(cRect, 10);
      if (comp.interactive) {
        tourState.activeInteractiveEls.push(el);
        tourState.activeInteractiveRects.push(cRect);
        interactiveCompRects.push(cRect);
      } else {
        softCompRects.push(cRect);
      }

      const ring = document.createElement('div');
      ring.className = 'tour-companion-ring' + (comp.interactive ? ' is-interactive' : '');
      ring.style.left = cx + 'px';
      ring.style.top = cy + 'px';
      ring.style.width = cRect.width + 'px';
      ring.style.height = cRect.height + 'px';

      let badgePos = comp.badgePos || 'top-right';
      if (cy < 20 && badgePos.indexOf('top-') === 0) {
        badgePos = badgePos.replace('top-', 'bottom-');
      } else if (cBottom > vh - 20 && badgePos.indexOf('bottom-') === 0) {
        badgePos = badgePos.replace('bottom-', 'top-');
      }
      const badge = document.createElement('span');
      badge.className = 'tour-companion-badge pos-' + badgePos;
      badge.textContent = comp.label;
      ring.appendChild(badge);
      dom.tourCompanionsLayer.appendChild(ring);
    }

    // Apply wide-dock width before measuring popover size
    const pop = dom.tourPopover;
    pop.classList.toggle('is-wide-dock', Boolean(step.wide));
    pop.style.left = '0px';
    pop.style.top = '0px';
    const popRect = pop.getBoundingClientRect();
    const pw = popRect.width;
    const ph = popRect.height;
    const margin = 12;
    const gap = 16;

    const hardAvoid = [spotRect].concat(interactiveCompRects);
    const softAvoid = softCompRects;
    const scoreRect = (c) => {
      let hardPen = 0;
      let softPen = 0;
      for (let i = 0; i < hardAvoid.length; i += 1) hardPen += overlapArea(c, hardAvoid[i]);
      for (let i = 0; i < softAvoid.length; i += 1) softPen += overlapArea(c, softAvoid[i]);
      return { hardPen, total: hardPen * 1000 + softPen * 10 };
    };
    const clampCand = (l, t) => {
      const cl = Math.max(margin, Math.min(vw - pw - margin, Math.round(l)));
      const ct = Math.max(margin, Math.min(vh - ph - margin, Math.round(t)));
      return { left: cl, top: ct, right: cl + pw, bottom: ct + ph };
    };

    let chosen = null;
    let chosenSide = null;
    let isDocked = false;

    if (step.dockOver) {
      const dockEl = document.querySelector(step.dockOver);
      if (dockEl && dockEl.offsetParent !== null) {
        const dr = dockEl.getBoundingClientRect();
        if (dr.width > 0 && dr.height > 0) {
          const dLeft = dr.left + (dr.width - pw) * 0.5;
          const dTop = dr.top + (dr.height - ph) * 0.5;
          const dockCands = [clampCand(dLeft, dTop)];
          const blockers = hardAvoid.concat(softAvoid);
          for (let i = 0; i < blockers.length; i += 1) {
            const b = blockers[i];
            if (b.bottom < vh - ph * 0.5 && overlapArea(dockCands[0], b) > 0) {
              dockCands.push(clampCand(dLeft, b.bottom + 8));
            }
          }
          dockCands.push(clampCand(dLeft, vh - ph - margin));
          let bestDock = dockCands[0];
          let bestDockScore = scoreRect(bestDock);
          for (let i = 1; i < dockCands.length; i += 1) {
            const sc = scoreRect(dockCands[i]);
            if (sc.total < bestDockScore.total) {
              bestDock = dockCands[i];
              bestDockScore = sc;
            }
          }
          if (bestDockScore.hardPen === 0) {
            chosen = bestDock;
            isDocked = true;
          }
        }
      }
    }

    if (!chosen) {
      const tcx = sx + sw * 0.5;
      const tcy = sy + sh * 0.5;
      const order = [step.preferredSide, 'right', 'left', 'top', 'bottom'].filter(
        (s, i, arr) => s && arr.indexOf(s) === i
      );
      const candidates = [];
      for (let oi = 0; oi < order.length; oi += 1) {
        const side = order[oi];
        let raw = [];
        if (side === 'right') {
          const lx = sr + gap;
          raw = [
            clampCand(lx, tcy - ph * 0.5),
            clampCand(lx, sy),
            clampCand(lx, sb - ph)
          ];
        } else if (side === 'left') {
          const lx = sx - gap - pw;
          raw = [
            clampCand(lx, tcy - ph * 0.5),
            clampCand(lx, sy),
            clampCand(lx, sb - ph)
          ];
        } else if (side === 'bottom') {
          const ty = sb + gap;
          raw = [
            clampCand(tcx - pw * 0.5, ty),
            clampCand(sx, ty),
            clampCand(sr - pw, ty)
          ];
        } else {
          const ty = sy - gap - ph;
          raw = [
            clampCand(tcx - pw * 0.5, ty),
            clampCand(sx, ty),
            clampCand(sr - pw, ty)
          ];
        }
        for (let ai = 0; ai < raw.length; ai += 1) {
          const c = raw[ai];
          const sc = scoreRect(c);
          const dist = Math.hypot((c.left + pw * 0.5) - tcx, (c.top + ph * 0.5) - tcy);
          candidates.push({ rect: c, side, oi, ai, total: sc.total, dist });
        }
      }
      candidates.sort((a, b) => {
        if (a.total !== b.total) return a.total - b.total;
        if (a.oi !== b.oi) return a.oi - b.oi;
        if (a.ai !== b.ai) return a.ai - b.ai;
        return a.dist - b.dist;
      });
      chosen = candidates[0].rect;
      chosenSide = candidates[0].side;
    }

    pop.style.left = chosen.left + 'px';
    pop.style.top = chosen.top + 'px';

    const tcx = sx + sw * 0.5;
    const tcy = sy + sh * 0.5;
    if (isDocked || overlapArea(chosen, spotRect) > 0) {
      dom.tourArrow.hidden = true;
    } else {
      dom.tourArrow.hidden = false;
      dom.tourArrow.setAttribute('data-side', chosenSide);
      if (chosenSide === 'right' || chosenSide === 'left') {
        const ay = Math.max(18, Math.min(ph - 32, Math.round(tcy - chosen.top - 7)));
        dom.tourArrow.style.top = ay + 'px';
        dom.tourArrow.style.left = '';
      } else {
        const ax = Math.max(20, Math.min(pw - 34, Math.round(tcx - chosen.left - 7)));
        dom.tourArrow.style.left = ax + 'px';
        dom.tourArrow.style.top = '';
      }
    }
  }

  function renderTourStepUi(stepIdx) {
    const step = TOUR_STEPS[stepIdx];
    const total = TOUR_STEPS.length;
    const isLast = stepIdx === total - 1;

    dom.tourPopover.classList.toggle('is-teal', step.tone === 'teal');
    dom.tourStepBadge.textContent = 'Act ' + ['', 'I', 'II', 'III', 'IV', 'V'][step.act] + ' · Step ' + (stepIdx + 1) + ' of ' + total;
    dom.tourActSubtitle.textContent = TOUR_ACT_TITLES[step.act];
    dom.tourTitle.textContent = step.title;
    dom.tourBody.innerHTML = step.body.map((p) => '<p>' + p + '</p>').join('');
    if (step.callout) {
      dom.tourCallout.hidden = false;
      dom.tourCallout.innerHTML = step.callout;
    } else {
      dom.tourCallout.hidden = true;
      dom.tourCallout.innerHTML = '';
    }

    dom.tourActButtons.forEach((btn) => {
      const actNum = Number(btn.dataset.tourAct);
      const isCurrent = actNum === step.act;
      const visited = Array.from(tourState.visitedSteps).some((idx) => TOUR_STEPS[idx].act === actNum);
      btn.classList.toggle('is-active', isCurrent);
      btn.classList.toggle('is-visited', !isCurrent && visited);
      btn.setAttribute('aria-current', isCurrent ? 'step' : 'false');
    });

    dom.tourPrevBtn.disabled = stepIdx === 0;
    dom.tourNextBtn.textContent = isLast ? 'Finish' : 'Next';
  }

  function goToTourStep(stepIdx) {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, stepIdx));
    tourState.stepIndex = clamped;
    tourState.visitedSteps.add(clamped);
    const step = TOUR_STEPS[clamped];

    hideTooltip();
    if (typeof step.prepare === 'function') {
      step.prepare();
    }
    renderTourStepUi(clamped);
    dom.tourOverlay.hidden = false;
    dom.tourPopover.hidden = false;
    positionTourOverlay();
    scheduleTourPosition();
    try {
      dom.tourPopover.focus({ preventScroll: true });
    } catch (_) {
      /* ignore focus errors */
    }
  }

  function startTour(startStep) {
    hideTooltip();
    stopAutoRun();
    if (!tourState.isOpen) {
      tourState.savedFreehandStrokes = cloneStrokes(state.freehandStrokes);
      tourState.drewDuringTour = false;
      tourState.returnFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : dom.startTourBtn;
      tourState.visitedSteps.clear();
    }
    tourState.isOpen = true;
    goToTourStep(typeof startStep === 'number' ? startStep : 0);
  }

  function closeTour(opts) {
    const o = opts || {};
    if (!tourState.isOpen) return;
    if (o.markSeen !== false) {
      markTourSeen();
    }
    tourState.isOpen = false;
    tourState.activeInteractiveEls = [];
    tourState.activeInteractiveRects = [];
    if (tourState.positionRaf !== null) {
      window.cancelAnimationFrame(tourState.positionRaf);
      tourState.positionRaf = null;
    }
    dom.tourOverlay.hidden = true;
    dom.tourPopover.hidden = true;

    if (tourState.savedFreehandStrokes !== null) {
      const keepNewSketch = tourState.drewDuringTour
        && tourState.savedFreehandStrokes.length === 0
        && state.freehandStrokes.length > 0;
      if (!keepNewSketch) {
        state.freehandStrokes = cloneStrokes(tourState.savedFreehandStrokes);
        if (state.activePreset === 'freehand') {
          state.geometry = buildGeometry(state.freehandStrokes);
        }
      }
      tourState.savedFreehandStrokes = null;
      tourState.drewDuringTour = false;
    }

    if (o.returnTo2D) {
      state.stageView = '2d';
      state.sliceEnabled = false;
      state.showCoords = true;
      dom.sliceToggle.checked = false;
      dom.showCoordsToggle.checked = true;
      syncStageViewUi();
      updatePresetUi();
      updateReadouts(false);
      resizeAll();
    } else {
      updatePresetUi();
      updateReadouts(false);
      renderMainCanvas();
    }

    if (tourState.returnFocusEl && typeof tourState.returnFocusEl.focus === 'function') {
      try {
        tourState.returnFocusEl.focus({ preventScroll: true });
      } catch (_) {
        /* ignore */
      }
    }
    tourState.returnFocusEl = null;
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
        if (tourState.isOpen) tourState.drewDuringTour = true;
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
    dom.showBraidToggle.addEventListener('change', (ev) => {
      state.showBraid = ev.target.checked;
      renderMainCanvas();
    });
    dom.sliceToggle.addEventListener('change', (ev) => {
      state.sliceEnabled = ev.target.checked;
      updateReadouts(false);
      renderMainCanvas();
    });
    dom.sliceThetaSlider.addEventListener('input', (ev) => {
      state.sliceDeg = Number(ev.target.value);
      dom.sliceThetaReadout.textContent = state.sliceDeg + '°';
      if (!state.sliceEnabled) {
        state.sliceEnabled = true;
        dom.sliceToggle.checked = true;
      }
      updateReadouts(false);
      renderMainCanvas();
    });
    dom.reset3dViewBtn.addEventListener('click', reset3dView);

    // 5-Act Walkthrough Tour controls
    dom.startTourBtn.addEventListener('click', () => startTour(0));
    dom.tourCloseBtn.addEventListener('click', () => closeTour({ markSeen: true }));
    dom.tourSkipBtn.addEventListener('click', () => closeTour({ markSeen: true }));
    dom.tourPrevBtn.addEventListener('click', () => {
      if (tourState.stepIndex > 0) goToTourStep(tourState.stepIndex - 1);
    });
    dom.tourNextBtn.addEventListener('click', () => {
      if (tourState.stepIndex >= TOUR_STEPS.length - 1) {
        closeTour({ markSeen: true, returnTo2D: true });
      } else {
        goToTourStep(tourState.stepIndex + 1);
      }
    });
    dom.tourActButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const actNum = Number(btn.dataset.tourAct);
        const targetStep = TOUR_ACT_FIRST_STEP[actNum];
        if (typeof targetStep === 'number') {
          goToTourStep(targetStep);
        }
      });
    });

    // Capture-phase guard keeps dimmed background non-interactive while leaving
    // primary spotlight and interactive companions (including canvas drags) live.
    const guardTourEvent = (ev) => {
      if (tourState.isOpen && !isTourEventAllowed(ev)) {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
      }
    };
    document.addEventListener('pointerdown', guardTourEvent, true);
    document.addEventListener('click', guardTourEvent, true);

    dom.mainCanvas.addEventListener('pointerdown', (ev) => {
      hideTooltip();
      if (state.stageView !== '2d') {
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
        if (tourState.isOpen) {
          closeTour({ markSeen: true });
        } else {
          hideTooltip();
        }
        return;
      }
      const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
      if (tourState.isOpen) {
        if (ev.key === 'ArrowRight' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          ev.preventDefault();
          if (tourState.stepIndex >= TOUR_STEPS.length - 1) {
            closeTour({ markSeen: true, returnTo2D: true });
          } else {
            goToTourStep(tourState.stepIndex + 1);
          }
          return;
        }
        if (ev.key === 'ArrowLeft' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          ev.preventDefault();
          if (tourState.stepIndex > 0) goToTourStep(tourState.stepIndex - 1);
          return;
        }
        if (ev.key === 'Enter' && tag !== 'button' && tag !== 'input' && tag !== 'select' && tag !== 'textarea' && tag !== 'a') {
          ev.preventDefault();
          if (tourState.stepIndex >= TOUR_STEPS.length - 1) {
            closeTour({ markSeen: true, returnTo2D: true });
          } else {
            goToTourStep(tourState.stepIndex + 1);
          }
          return;
        }
      }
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
      if (tourState.isOpen) scheduleTourPosition();
    });
    window.addEventListener('scroll', () => {
      hideTooltip();
      if (tourState.isOpen) scheduleTourPosition();
    }, { passive: true });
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
        showBraid: state.showBraid,
        sliceEnabled: state.sliceEnabled,
        sliceDeg: state.sliceDeg,
        camera: { yaw: state.camera.yaw, pitch: state.camera.pitch },
        sampleCount: state.distTracker.totalCount,
        lastSample: state.distTracker.lastSample,
        activePreset: state.activePreset,
        freehandStrokesCount: state.freehandStrokes.length,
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
        autoRunning: state.autoRunning,
        tourOpen: tourState.isOpen,
        tourStep: tourState.stepIndex,
        tourAct: tourState.isOpen ? TOUR_STEPS[tourState.stepIndex].act : null
      }),
      startTour,
      goToTourStep,
      closeTour
    };

    const params = new URLSearchParams(window.location.search || '');
    const forceTour = params.get('tour') === '1';
    const noTour = params.get('notour') === '1';
    if (forceTour || (!noTour && !isTourSeen())) {
      window.requestAnimationFrame(() => startTour(0));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
