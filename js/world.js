/* Hrubieszów Drive — world data, road graph & collision (no DOM) */
(() => {
  'use strict';

  const HD = (window.HD = window.HD || {});

  // ── small helpers shared by every module ────────────────────────────────
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
  const TAU = Math.PI * 2;
  const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
  const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
  const fmtTime = (s) => {
    const total = Math.max(0, Math.ceil(s));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };
  const hexA = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const roadDisplayName = (name) => {
    if (!name) return 'Unnamed street';
    if (/^(ul\.|al\.|pl\.|os\.|rondo|plac|aleje|bulwar|most|skwer|osiedle|park)\b/i.test(name)) return name;
    return `ul. ${name}`;
  };
  HD.util = { clamp, damp, TAU, fmtInt, fmtDist, fmtTime, hexA, roadDisplayName };

  const C = (HD.C = HD.C || {});
  C.SHIFT_START = 90;
  C.PURSUIT_TIME = 90;
  C.PICKUP_RADIUS = 6.5;
  C.MAX_SPEED = 34; // m/s ≈ 122 km/h
  C.WHEELBASE = 2.6;
  C.ROAD_WIDTHS = [10.4, 8.8, 7.4, 6.3, 5.3]; // primary, secondary, tertiary, residential, living
  C.BEST_KEY = 'hrubieszow-drive-best-v1';
  C.POLICE_BEST_KEY = 'hrubieszow-drive-police-best-v1';
  C.MUTE_KEY = 'hrubieszow-drive-muted-v1';
  C.CAM_KEY = 'hrubieszow-drive-camera-v1';
  C.VIEW_KEY = 'hrubieszow-drive-view-v1';

  const D = window.HRUB_MAP;
  if (!D) throw new Error('Map data failed to load (data/map-data.js).');
  const S = D.meta.scale;
  const w = (v) => v / S;
  const b0 = D.meta.bounds;
  const bounds = { minX: b0[0], minY: b0[1], maxX: b0[2], maxY: b0[3] };
  const meta = { center: D.meta.center, bounds, attribution: D.meta.attribution };

  // ── roads + routing graph ────────────────────────────────────────────────
  const roads = [];
  const segments = [];
  const nodeX = [];
  const nodeY = [];
  const adj = [];
  const nodeMap = new Map();

  function nodeId(ix, iy) {
    const key = `${ix},${iy}`;
    let id = nodeMap.get(key);
    if (id === undefined) {
      id = nodeX.length;
      nodeMap.set(key, id);
      nodeX.push(ix / S);
      nodeY.push(iy / S);
      adj.push([]);
    }
    return id;
  }

  for (const [cls, ni, ri, flat] of D.roads) {
    const name = ni >= 0 ? D.names[ni] : '';
    const ref = ri >= 0 ? D.refs[ri] : '';
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < flat.length; i += 2) {
      const x = flat[i] / S, y = flat[i + 1] / S;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const roadIdx = roads.length;
    roads.push({ cls, name, ref, flat, minX, minY, maxX, maxY });

    for (let i = 0; i < flat.length - 2; i += 2) {
      const ix1 = flat[i], iy1 = flat[i + 1], ix2 = flat[i + 2], iy2 = flat[i + 3];
      if (ix1 === ix2 && iy1 === iy2) continue;
      const a = nodeId(ix1, iy1);
      const b = nodeId(ix2, iy2);
      const x1 = ix1 / S, y1 = iy1 / S, x2 = ix2 / S, y2 = iy2 / S;
      const len = Math.hypot(x2 - x1, y2 - y1);
      const factor = cls <= 1 ? 0.92 : cls === 2 ? 0.95 : 1;
      segments.push({ id: segments.length, x1, y1, x2, y2, a, b, road: roadIdx, cls, len, minX: Math.min(x1, x2), maxX: Math.max(x1, x2), minY: Math.min(y1, y2), maxY: Math.max(y1, y2) });
      adj[a].push({ to: b, len, w: len * factor });
      adj[b].push({ to: a, len, w: len * factor });
    }
  }

  // Uniform grid over road segments (cell 40 m, sampled along each segment).
  const CELL = 40;
  const gridX0 = bounds.minX - 100;
  const gridY0 = bounds.minY - 100;
  const cols = Math.ceil((bounds.maxX - bounds.minX + 200) / CELL);
  const rows = Math.ceil((bounds.maxY - bounds.minY + 200) / CELL);
  const segGrid = new Array(cols * rows);
  for (const seg of segments) {
    const touched = new Set();
    const steps = Math.max(1, Math.ceil(seg.len / 12));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = seg.x1 + (seg.x2 - seg.x1) * t;
      const y = seg.y1 + (seg.y2 - seg.y1) * t;
      const cx = Math.floor((x - gridX0) / CELL);
      const cy = Math.floor((y - gridY0) / CELL);
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
      touched.add(cy * cols + cx);
    }
    for (const idx of touched) {
      (segGrid[idx] || (segGrid[idx] = [])).push(seg.id);
    }
  }

  function nearestRoad(x, y, ringMax = 2) {
    const cx = Math.floor((x - gridX0) / CELL);
    const cy = Math.floor((y - gridY0) / CELL);
    let best = null;
    let bestD = Infinity;
    for (let r = 0; r <= ringMax; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const gx = cx + dx, gy = cy + dy;
          if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) continue;
          const bucket = segGrid[gy * cols + gx];
          if (!bucket) continue;
          for (const sid of bucket) {
            const seg = segments[sid];
            // quick reject
            if (x < seg.minX - bestD || x > seg.maxX + bestD || y < seg.minY - bestD || y > seg.maxY + bestD) continue;
            const vx = seg.x2 - seg.x1, vy = seg.y2 - seg.y1;
            const l2 = vx * vx + vy * vy;
            let t = l2 === 0 ? 0 : ((x - seg.x1) * vx + (y - seg.y1) * vy) / l2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = seg.x1 + vx * t, qy = seg.y1 + vy * t;
            const d = Math.hypot(x - qx, y - qy);
            if (d < bestD) {
              bestD = d;
              best = { d, qx, qy, t, segId: sid, road: seg.road, cls: seg.cls, heading: Math.atan2(vy, vx) };
            }
          }
        }
      }
      // Every cell in the next ring starts at least r*CELL away from (x, y).
      if (best && bestD <= r * CELL) break;
    }
    if (!best) return null;
    const width = C.ROAD_WIDTHS[best.cls];
    best.width = width;
    best.onRoad = best.d <= width / 2 + 1.55;
    best.name = roads[best.road].name;
    return best;
  }

  // ── A* ───────────────────────────────────────────────────────────────────
  class MinHeap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(item) {
      const a = this.a;
      a.push(item);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    }
    pop() {
      const a = this.a;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < a.length && a[l].f < a[m].f) m = l;
          if (r < a.length && a[r].f < a[m].f) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]];
          i = m;
        }
      }
      return top;
    }
  }

  function aStar(startId, goalId) {
    if (startId === goalId) return { path: [startId], dist: 0 };
    const g = new Map();
    const came = new Map();
    const heap = new MinHeap();
    const hx = nodeX[goalId], hy = nodeY[goalId];
    const h0 = Math.hypot(hx - nodeX[startId], hy - nodeY[startId]) * 0.92;
    g.set(startId, 0);
    heap.push({ id: startId, f: h0, g: 0 });
    while (heap.size) {
      const cur = heap.pop();
      if (cur.id === goalId) {
        const path = [goalId];
        let id = goalId;
        while (id !== startId) {
          id = came.get(id);
          path.push(id);
        }
        path.reverse();
        let dist = 0;
        for (let i = 0; i < path.length - 1; i++) {
          dist += Math.hypot(nodeX[path[i + 1]] - nodeX[path[i]], nodeY[path[i + 1]] - nodeY[path[i]]);
        }
        return { path, dist };
      }
      if (cur.g > g.get(cur.id)) continue;
      for (const e of adj[cur.id]) {
        const tg = cur.g + e.w;
        const old = g.get(e.to);
        if (old === undefined || tg < old) {
          g.set(e.to, tg);
          came.set(e.to, cur.id);
          heap.push({ id: e.to, f: tg + Math.hypot(hx - nodeX[e.to], hy - nodeY[e.to]) * 0.92, g: tg });
        }
      }
    }
    return null;
  }

  function dedupePts(pts) {
    const out = [];
    for (const p of pts) {
      const last = out[out.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.05) out.push(p);
    }
    return out;
  }

  // Route between two points that sit on road segments: {x, y, segId}.
  function findRoute(start, target) {
    const segS = segments[start.segId];
    const segT = segments[target.segId];
    if (!segS || !segT) return null;
    let best = null;
    if (start.segId === target.segId) {
      const d = Math.hypot(target.x - start.x, target.y - start.y);
      best = { dist: d, points: dedupePts([[start.x, start.y], [target.x, target.y]]) };
    }
    for (const s of [segS.a, segS.b]) {
      const ds = Math.hypot(nodeX[s] - start.x, nodeY[s] - start.y);
      for (const t of [segT.a, segT.b]) {
        const dt = Math.hypot(nodeX[t] - target.x, nodeY[t] - target.y);
        // Cheap lower-bound prune before running A*.
        if (best && ds + dt >= best.dist) continue;
        const res = aStar(s, t);
        if (!res) continue;
        const total = ds + res.dist + dt;
        if (!best || total < best.dist - 1e-6) {
          const pts = [[start.x, start.y]];
          for (const id of res.path) pts.push([nodeX[id], nodeY[id]]);
          pts.push([target.x, target.y]);
          best = { dist: total, points: dedupePts(pts) };
        }
      }
    }
    return best;
  }

  // ── start point, snapped places ──────────────────────────────────────────
  const startInfo = nearestRoad(0, 0, 10) || nearestRoad(0, 80, 20) || nearestRoad(0, -80, 20);
  if (!startInfo) throw new Error('No drivable road found near the centre of Hrubieszów.');
  const startPoint = { x: startInfo.qx, y: startInfo.qy, segId: startInfo.segId, heading: startInfo.heading };

  const rawPlaces = [];
  for (const [name, kind, ix, iy, roadName] of D.places) {
    const x = ix / S, y = iy / S;
    const near = nearestRoad(x, y, 4);
    if (!near) continue;
    const p = { name, kind, x, y, roadName, segId: near.segId };
    if (!findRoute(startPoint, p)) continue;
    rawPlaces.push(p);
  }
  const places = rawPlaces;

  // ── buildings + collision grid ───────────────────────────────────────────
  const buildings = [];
  const BCELL = 48;
  const bgX0 = bounds.minX - 80;
  const bgY0 = bounds.minY - 80;
  const bcols = Math.ceil((bounds.maxX - bounds.minX + 160) / BCELL);
  const brows = Math.ceil((bounds.maxY - bounds.minY + 160) / BCELL);
  const bGrid = new Array(bcols * brows);

  const heightsRaw = D.buildingH || [];
  const kindsRaw = D.buildingK || '';
  for (let bi = 0; bi < D.buildings.length; bi++) {
    const flat = D.buildings[bi];
    const pts = new Float32Array(flat.length);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < flat.length; i += 2) {
      const x = flat[i] / S, y = flat[i + 1] / S;
      pts[i] = x;
      pts[i + 1] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const id = buildings.length;
    // Deterministic colour class from footprint size + position.
    const boxArea = (maxX - minX) * (maxY - minY);
    const b = {
      flat, pts, minX, minY, maxX, maxY,
      height: heightsRaw[bi] ? heightsRaw[bi] / S : 6,
      kind: kindsRaw ? Number(kindsRaw[bi] || 0) : 0,
    };
    b.large = boxArea > 520;
    b.tone = (Math.abs(Math.round(minX * 0.37 + minY * 0.61)) + id) % 5;
    buildings.push(b);
    const cx1 = Math.floor((minX - bgX0) / BCELL), cx2 = Math.floor((maxX - bgX0) / BCELL);
    const cy1 = Math.floor((minY - bgY0) / BCELL), cy2 = Math.floor((maxY - bgY0) / BCELL);
    for (let cy = cy1; cy <= cy2; cy++) {
      if (cy < 0 || cy >= brows) continue;
      for (let cx = cx1; cx <= cx2; cx++) {
        if (cx < 0 || cx >= bcols) continue;
        const idx = cy * bcols + cx;
        (bGrid[idx] || (bGrid[idx] = [])).push(id);
      }
    }
  }

  function pointInPoly(pts, x, y) {
    let inside = false;
    const n = pts.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  // Sample the car body (4 corners + centre) against nearby building footprints.
  const CAR_POINTS = [[1.82, 0.82], [1.82, -0.82], [-1.82, 0.82], [-1.82, -0.82], [0, 0]];
  const seenBuildings = new Set();
  function hitsBuilding(x, y, heading) {
    const ch = Math.cos(heading), sh = Math.sin(heading);
    seenBuildings.clear();
    for (const [lx, ly] of CAR_POINTS) {
      const px = x + lx * ch - ly * sh;
      const py = y + lx * sh + ly * ch;
      const cx = Math.floor((px - bgX0) / BCELL);
      const cy = Math.floor((py - bgY0) / BCELL);
      if (cx < 0 || cy < 0 || cx >= bcols || cy >= brows) continue;
      const bucket = bGrid[cy * bcols + cx];
      if (!bucket) continue;
      for (const id of bucket) {
        if (seenBuildings.has(id)) continue;
        seenBuildings.add(id);
        const b = buildings[id];
        if (px < b.minX || px > b.maxX || py < b.minY || py > b.maxY) continue;
        if (pointInPoly(b.pts, px, py)) return true;
      }
    }
    return false;
  }

  // ── export ───────────────────────────────────────────────────────────────
  HD.world = {
    D, meta, bounds, S,
    roads, segments, nodeX, nodeY,
    buildings, hitsBuilding,
    places, startPoint, startInfo,
    nearestRoad, findRoute,
    // raw map layers for the renderer
    areasRaw: D.areas,
    watersRaw: D.waters,
    railsRaw: D.rails,
    labelsRaw: D.labels,
    refLabelsRaw: D.refLabels,
    buildingLabelsRaw: D.buildingLabels || [],
    names: D.names,
  };
})();
