/* Hrubieszów Drive — main canvas renderer */
(() => {
  'use strict';
  const HD = window.HD;
  const { clamp, TAU, hexA } = HD.util;
  const C = HD.C;
  const W = HD.world;

  const AREA_ORDER = ['residential', 'farmland', 'green', 'allotment', 'forest', 'park', 'sport', 'cemetery', 'civic', 'urban', 'water'];
  const AREA_FILL = {
    residential: '#14292b', farmland: '#1a2a24', green: '#16312b', allotment: '#1b3328',
    forest: '#0f2924', park: '#143a2f', sport: '#1b3b3d', cemetery: '#16302b',
    civic: '#1d3035', urban: '#1e2d33', water: '#153c4e',
  };
  // Pseudo-3D building palette per kind (0 house, 1 residential, 2 outbuilding,
  // 3 commercial, 4 civic, 5 church).
  const BUILDING_PALETTES = [
    { walls: ['#c7b59d', '#d4c29a', '#d2cbbb', '#b7a38b', '#c4a487', '#adb5b2', '#c7a089', '#9c8975', '#b36f57', '#d1b690', '#bfae97', '#d6c7b0'],
      roofs: ['#8f4738', '#9b523e', '#7a4034', '#6b3e35', '#5d5a5c', '#4f4f55', '#6f4a3a', '#48575e', '#7a5140', '#924a3a', '#84473a', '#5c4a44'] },
    { walls: ['#b9b3a7', '#c4b7a4', '#a9b0ad', '#c8bfae', '#b3aba0', '#9fa8a9', '#c0b4a0', '#b6adb4'],
      roofs: ['#4b5055', '#55514c', '#5a5859', '#635047', '#474e56', '#4f5354', '#5b5048', '#52585c'] },
    { walls: ['#8b857b', '#9a8873', '#7f8a88', '#7b6a5b', '#a09280', '#6f7875', '#94836f'],
      roofs: ['#4c5356', '#55534e', '#5f4a40', '#454e52', '#585a58'] },
    { walls: ['#aeb7b9', '#b8bcb8', '#c2c0b4', '#9aa6a9', '#b0a898', '#a8b0b3', '#bcbab0'],
      roofs: ['#3d464c', '#444c51', '#4c5155', '#3a4247', '#54575a', '#41494e'] },
    { walls: ['#cbbfa8', '#d2c8b3', '#bfc6c6', '#c8b79e', '#d1cbbd', '#c5bba7'],
      roofs: ['#3f484d', '#474e52', '#524a45', '#3b454a', '#555550', '#454b4e'] },
    { walls: ['#dbd1bd', '#e2d8c4', '#c9bda8', '#b76b53'],
      roofs: ['#3c554f', '#47625b', '#7a4a38', '#5a4b45'] },
  ];
  const EXTRUDE = 0.42;
  // First-person view: driver eye height, near clip and draw distance in metres.
  const FPV_EYE = 1.42;
  const FPV_NEAR = 1.1;
  const FPV_RANGE = 260;
  const SUN_X = -0.76;
  const SUN_Y = -0.65;
  const rgbCache = new Map();
  function hexRgb(hex) {
    let c = rgbCache.get(hex);
    if (!c) {
      const n = parseInt(hex.slice(1), 16);
      c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      rgbCache.set(hex, c);
    }
    return c;
  }
  function shadeCss(hex, k) {
    const c = hexRgb(hex);
    const r = clamp(Math.round(c[0] * k), 0, 255);
    const g = clamp(Math.round(c[1] * k), 0, 255);
    const b = clamp(Math.round(c[2] * k), 0, 255);
    return `rgb(${r},${g},${b})`;
  }
  function hash01(n) {
    const v = Math.sin(n) * 43758.5453;
    return v - Math.floor(v);
  }
  // Environment: slow time-of-day cycle + weather wetness, shared by both renderers.
  function envState(game) {
    const tod = game && typeof game.tod === 'number' ? game.tod : 0.58;
    const light = clamp(Math.cos((tod - 0.25) * TAU) * 0.5 + 0.5, 0, 1);
    const night = 1 - light;
    const dd = Math.min(Math.abs(tod - 0.5), Math.abs(tod - 0.5 + 1), Math.abs(tod - 0.5 - 1));
    const dusk = clamp(1 - dd / 0.16, 0, 1);
    const rain = clamp((game && game.rain) || 0, 0, 1);
    const snow = clamp((game && game.snow) || 0, 0, 1);
    return { tod, light, night, dusk, rain, snow };
  }
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const css3 = (c, a = 1) => a >= 1 ? `rgb(${Math.round(clamp(c[0], 0, 255))},${Math.round(clamp(c[1], 0, 255))},${Math.round(clamp(c[2], 0, 255))})` : `rgba(${Math.round(clamp(c[0], 0, 255))},${Math.round(clamp(c[1], 0, 255))},${Math.round(clamp(c[2], 0, 255))},${a})`;
  const ROAD_CASING = '#081114';
  const ROAD_FILLS = ['#4c5653', '#434e4e', '#3b4648', '#313c3e', '#2b3638'];

  function toWorldFlat(flat) {
    const out = new Float32Array(flat.length);
    for (let i = 0; i < flat.length; i++) out[i] = flat[i] / W.S;
    return out;
  }

  function buildPath(flat, close = false) {
    const p = new Path2D();
    const n = flat.length;
    for (let i = 0; i < n; i += 2) {
      const x = flat[i] / W.S, y = flat[i + 1] / W.S;
      if (i === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    if (close) p.closePath();
    return p;
  }

  function bbox(flat) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < flat.length; i += 2) {
      const x = flat[i] / W.S, y = flat[i + 1] / W.S;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { minX, minY, maxX, maxY };
  }

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  class Gfx {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.dpr = 1;
      this.w = 1;
      this.h = 1;
      this.compile();
      this.resize();
    }

    compile() {
      // Roads.
      this.roads = W.roads.map((r) => ({ ...r, path: buildPath(r.flat), wflat: toWorldFlat(r.flat) }));
      // Land polygons by kind.
      this.areas = [];
      for (const kind of AREA_ORDER) {
        const list = W.areasRaw[kind] || [];
        for (const flat of list) {
          this.areas.push({ kind, path: buildPath(flat, true), wflat: toWorldFlat(flat), ...bbox(flat) });
        }
      }
      // Waterways.
      this.waterways = W.watersRaw.map(([kind, flat]) => ({
        kind, path: buildPath(flat), wflat: toWorldFlat(flat), ...bbox(flat),
      }));
      // Railways.
      this.rails = W.railsRaw.map(([kind, flat]) => ({
        kind, active: kind === 'rail', path: buildPath(flat), wflat: toWorldFlat(flat), ...bbox(flat),
      }));
      // Buildings with pseudo-3D metadata (heights, footprint geometry, palettes).
      this.buildings = W.buildings.map((b, idx) => {
        const shadowFlat = new Array(b.flat.length);
        for (let i = 0; i < b.flat.length; i += 2) {
          shadowFlat[i] = b.flat[i] + 6; // +0.6 m
          shadowFlat[i + 1] = b.flat[i + 1] + 9; // +0.9 m
        }
        const pts = b.pts;
        const n = pts.length;
        const closed = n >= 8 && pts[n - 2] === pts[0] && pts[n - 1] === pts[1];
        const vcount = closed ? n - 2 : n;
        let area2 = 0, cx = 0, cy = 0;
        for (let i = 0; i < vcount; i += 2) {
          const j = (i + 2) % vcount;
          const x1 = pts[i], y1 = pts[i + 1], x2 = pts[j], y2 = pts[j + 1];
          const cr = x1 * y2 - x2 * y1;
          area2 += cr;
          cx += (x1 + x2) * cr;
          cy += (y1 + y2) * cr;
        }
        let radius = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2 + 0.5;
        if (Math.abs(area2) > 1e-4) {
          cx /= 3 * area2; cy /= 3 * area2;
        } else {
          cx = (b.minX + b.maxX) / 2; cy = (b.minY + b.maxY) / 2;
        }
        // Longest edge sets the roof ridge direction.
        let bestLen = -1, ridgeX = 1, ridgeY = 0;
        for (let i = 0; i < vcount; i += 2) {
          const j = (i + 2) % vcount;
          const dx = pts[j] - pts[i], dy = pts[j + 1] - pts[i + 1];
          const len = dx * dx + dy * dy;
          if (len > bestLen) { bestLen = len; ridgeX = dx; ridgeY = dy; }
        }
        const rl = Math.hypot(ridgeX, ridgeY) || 1;
        ridgeX /= rl; ridgeY /= rl;
        const style = b.style || null;
        if (style && style.ridge === 'x') { ridgeX = 1; ridgeY = 0; }
        else if (style && style.ridge === 'y') { ridgeX = 0; ridgeY = 1; }
        const h1 = hash01(idx * 12.9898 + b.minX * 0.13 + b.minY * 0.17);
        const h2 = hash01(idx * 4.1414 + b.maxX * 0.07);
        const kind = clamp(b.kind || 0, 0, BUILDING_PALETTES.length - 1);
        const pal = BUILDING_PALETTES[kind];
        const wallC = style && style.wall ? style.wall : pal.walls[(idx * 5 + b.tone * 3) % pal.walls.length];
        const roofC = style && style.roof ? style.roof : pal.roofs[Math.floor(h2 * pal.roofs.length) % pal.roofs.length];
        const area = Math.abs(area2) / 2;
        const verts = vcount / 2;
        const boxFill = area / Math.max(1, (b.maxX - b.minX) * (b.maxY - b.minY));
        const simpleFootprint = verts <= 8 && boxFill > 0.5;
        const pitched = style ? !style.flat : (!simpleFootprint ? false
          : kind === 5 ? true
          : kind === 0 ? h1 > 0.06
          : kind === 1 ? (b.height < 10.5 && area < 460 && h1 > 0.42)
          : kind === 2 ? h1 > 0.5
          : kind === 3 ? (area < 260 && h1 > 0.66)
          : false);
        // Gable-roof geometry for the first-person renderer.
        let roofGeo = null;
        if (pitched) {
          const px = -ridgeY, py = ridgeX;
          let aMin = Infinity, aMax = -Infinity, pMin = Infinity, pMax = -Infinity;
          for (let i = 0; i < vcount; i += 2) {
            const dx = pts[i] - cx, dy = pts[i + 1] - cy;
            const along = dx * ridgeX + dy * ridgeY;
            const perp = dx * px + dy * py;
            if (along < aMin) aMin = along;
            if (along > aMax) aMax = along;
            if (perp < pMin) pMin = perp;
            if (perp > pMax) pMax = perp;
          }
          const width = pMax - pMin;
          const roofH = style && style.roofH ? style.roofH
            : kind === 5 ? clamp(width * 0.46, 2.0, 5.2) : clamp(width * 0.34, 0.9, 3.3);
          const sideP = [], sideN = [];
          for (let i = 0; i < vcount; i += 2) {
            const x = pts[i], y = pts[i + 1];
            const dx = x - cx, dy = y - cy;
            const along = dx * ridgeX + dy * ridgeY;
            const perp = dx * px + dy * py;
            if (perp >= -0.02) sideP.push([along, x, y]);
            if (perp <= 0.02) sideN.push([along, x, y]);
          }
          sideP.sort((u, v) => u[0] - v[0]);
          sideN.sort((u, v) => u[0] - v[0]);
          roofGeo = {
            ax: cx + ridgeX * aMin, ay: cy + ridgeY * aMin,
            bx: cx + ridgeX * aMax, by: cy + ridgeY * aMax,
            roofH,
            sideP: sideP.map((p) => [p[1], p[2]]),
            sideN: sideN.map((p) => [p[1], p[2]]),
            px, py,
            halfW: width / 2,
            pCenter: (pMin + pMax) / 2,
          };
        }
        return {
          id: idx,
          path: buildPath(b.flat, true),
          shadow: buildPath(shadowFlat, true),
          minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY,
          large: b.large, tone: b.tone,
          pts, vcount, orient: area2 >= 0 ? 1 : -1,
          cx, cy, area, radius, height: b.height || 6, kind, pitched,
          wallC, wallRgb: hexRgb(wallC),
          roofC, roofRgb: hexRgb(roofC),
          ridgeX, ridgeY, roofGeo,
          wallShade: 0.9 + h1 * 0.18,
          litProb: 0.24 + h1 * 0.2,
          style, custom: b.custom || null,
          h1, h2,
        };
      });
      // Merged flat-town silhouette groups for the whole-town zoom level.
      {
        const groups = new Map();
        const shadowAll = new Path2D();
        const outlineAll = new Path2D();
        for (const b of this.buildings) {
          shadowAll.addPath(b.shadow);
          outlineAll.addPath(b.path);
          let gp = groups.get(b.roofC);
          if (!gp) { gp = new Path2D(); groups.set(b.roofC, gp); }
          gp.addPath(b.path);
        }
        this._townGroups = Array.from(groups, ([color, path]) => ({ color, path }));
        this._townShadow = shadowAll;
        this._townOutline = outlineAll;
      }
      // Labels.
      this.labels = W.labelsRaw.map(([name, cls, ix, iy, ang10]) => ({
        name, cls, x: ix / W.S, y: iy / W.S, ang: (ang10 / 10) * (Math.PI / 180),
      }));
      this.refLabels = W.refLabelsRaw.map(([ref, ix, iy]) => ({ ref, x: ix / W.S, y: iy / W.S }));
      const kindRank = { church: 2, civic: 2, landmark: 2, sport: 2, park: 1, hotel: 1, food: 0, shop: 0 };
      const kindColor = {
        church: '#ffc857', landmark: '#ffc857', civic: '#5de4d3', sport: '#5de4d3',
        park: '#7de08a', hotel: '#ff9b73', food: '#ff9b73', shop: '#c9d7d1',
      };
      this.buildingLabels = W.buildingLabelsRaw.map(([name, kind, ix, iy]) => ({
        name, kind, x: ix / W.S, y: iy / W.S,
        rank: kindRank[kind] ?? 0, color: kindColor[kind] || '#c9d7d1',
      }));
      if (W.home) {
        this.buildingLabels.push({
          name: 'Różana 5', kind: 'home', x: W.home.x, y: W.home.y - 4.2,
          rank: 1, color: '#ffd166',
        });
      }
      // Home garden props, sorted together with buildings in the FPV painter pass.
      this.homeProps = [];
      if (W.home) {
        for (const t of W.home.trees) {
          this.homeProps.push({ prop: 'tree', cx: t.x, cy: t.y, radius: t.r + 1.5, tree: t });
        }
        for (const f of W.home.fences) {
          this.homeProps.push({
            prop: 'fence', cx: (f.x1 + f.x2) / 2, cy: (f.y1 + f.y2) / 2,
            radius: Math.hypot(f.x2 - f.x1, f.y2 - f.y1) / 2 + 0.8, seg: f,
          });
        }
      }
      // Street lamps sampled along the road network (deterministic, cached once).
      this.lamps = [];
      {
        let k = 0;
        for (const r of W.roads) {
          k++;
          if (r.cls > 2 && k % 3 !== 0) continue;
          const flat = r.flat;
          const half = C.ROAD_WIDTHS[r.cls] / 2 + 1.05;
          let dist = 0, next = 8 + (k % 5) * 4;
          for (let i = 0; i < flat.length - 2; i += 2) {
            const x1 = flat[i] / W.S, y1 = flat[i + 1] / W.S;
            const x2 = flat[i + 2] / W.S, y2 = flat[i + 3] / W.S;
            const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
            if (len < 0.05) continue;
            while (next <= dist + len) {
              const t = (next - dist) / len;
              const bx = x1 + dx * t, by = y1 + dy * t;
              const ux = dx / len, uy = dy / len;
              const side = this.lamps.length % 2 ? 1 : -1;
              let lx = bx - uy * side * half, ly = by + ux * side * half;
              if (W.hitsBuildingCircle(lx, ly, 0.35)) { lx = bx + uy * side * half; ly = by - ux * side * half; }
              if (!W.hitsBuildingCircle(lx, ly, 0.3)) {
                this.lamps.push({ x: lx, y: ly, h: Math.atan2(uy, ux), phase: (this.lamps.length * 1.73) % 6.28 });
              }
              next += 31 + (k % 3) * 4;
            }
            dist += len;
          }
        }
      }
      this._vis = [];
    }

    _makeGlowSprite() {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255, 232, 178, 0.95)');
      grad.addColorStop(0.16, 'rgba(255, 210, 140, 0.6)');
      grad.addColorStop(0.42, 'rgba(255, 186, 108, 0.22)');
      grad.addColorStop(1, 'rgba(255, 170, 90, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      this._lampGlow = c;
    }

    resize() {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    worldToScreen(x, y, cam) {
      const dx = (x - cam.x) * cam.zoom, dy = (y - cam.y) * cam.zoom;
      const rot = cam.rot || 0, c = Math.cos(rot), s = Math.sin(rot);
      return { x: dx * c - dy * s + this.w / 2, y: dx * s + dy * c + this.h / 2 };
    }

    screenPoint(x, y, game) {
      if (game.view !== 'fpv' || game.state === 'menu') return this.worldToScreen(x, y, game.cam);
      const { w, h } = this;
      const humanOn = game.actor === 'human' && !!game.human;
      const dogMode = !humanOn && game.actor === 'dog' && !!game.dog;
      const actor = humanOn ? game.human : dogMode ? game.dog : game.car;
      const focal = Math.max(w * 0.56, h * 0.62);
      const horizon = h * 0.44;
      const eye = humanOn ? 1.68 : dogMode ? 0.42 : FPV_EYE;
      const near = humanOn ? FPV_NEAR : dogMode ? 0.55 : FPV_NEAR;
      const cosH = Math.cos(actor.h), sinH = Math.sin(actor.h);
      const dx = x - actor.x, dy = y - actor.y;
      const r = -dx * sinH + dy * cosH;
      const fwd = dx * cosH + dy * sinH;
      if (fwd <= near) {
        return { x: w / 2 + (r >= 0 ? w * 0.62 : -w * 0.62), y: horizon, behind: true };
      }
      return { x: w / 2 + (r / fwd) * focal, y: horizon + ((eye - (dogMode ? 0.4 : 1.15)) / fwd) * focal, behind: false };
    }

    render(game) {
      if (game.view === 'fpv' && game.state !== 'menu') { this.renderFPV(game); return; }
      const ctx = this.ctx;
      const { w, h, dpr } = this;
      const cam = game.cam, zoom = cam.zoom, time = game.time;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0f2224';
      ctx.fillRect(0, 0, w, h);

      const sh = game.shake || 0;
      const sx = sh ? (Math.random() - 0.5) * sh * 2 : 0;
      const sy = sh ? (Math.random() - 0.5) * sh * 2 : 0;
      const rot = cam.rot || 0;
      const rad = Math.hypot(w, h) / 2 / zoom + 40;
      const view = {
        x1: cam.x - rad, x2: cam.x + rad,
        y1: cam.y - rad, y2: cam.y + rad,
      };
      const visible = (b) => b.maxX >= view.x1 && b.minX <= view.x2 && b.maxY >= view.y1 && b.minY <= view.y2;

      const applyWorld = () => {
        ctx.save();
        ctx.translate(w / 2 + sx, h / 2 + sy);
        ctx.rotate(rot);
        ctx.scale(zoom, zoom);
        ctx.translate(-cam.x, -cam.y);
      };

      applyWorld();
      this.drawAreas(ctx, visible);
      this.drawRails(ctx, visible);
      this.drawWaterways(ctx, visible);
      this.drawRoads(ctx, visible);
      this.drawHomeGround(ctx, view);
      this.drawBuildings(ctx, visible, rot, zoom);
      this.drawHomeTrees(ctx, view, zoom);
      this.drawLabels(ctx, view, zoom, rot, game);
      this.drawRefs(ctx, view, zoom, rot);
      ctx.restore();

      // Time-of-day / weather grade over the map, then labels stay bright on top.
      const env = envState(game);
      this.drawAtmosphereTop(ctx, game, env, w, h);

      // Building labels in screen space: upright and constant size at any zoom.
      this.drawBuildingLabels(ctx, game, zoom);

      if (game.state !== 'menu' && game.car) {
        applyWorld();
        this.drawLampsTop(ctx, game, view, env);
        this.drawRainGround(ctx, game, env);
        this.drawSkids(ctx, game, time);
        this.drawBursts(ctx, game, time);
        this.drawHeadlights(ctx, game.car);
        if (game.suspect) this.drawHeadlights(ctx, game.suspect);
        if (game.route && game.route.length > 1) this.drawRoute(ctx, game, time);
        this.drawParticles(ctx, game);
        if (HD.city) HD.city.drawTop(ctx, game, time, zoom, rot, view);
        if (HD.animals) HD.animals.drawTop(ctx, game, time, zoom, rot, view);
        this.drawImpactsTop(ctx, game, rot);
        this.drawHomePin(ctx, game);
        if (game.mode === 'shift' && game.targetPlace) this.drawMarker(ctx, game.targetPlace, game.phase === 'carry', time);
        if (game.suspect) {
          this.drawSuspectRing(ctx, game.suspect, time);
          this.drawCar(ctx, game.suspect, 'suspect', time);
        }
        this.drawCar(ctx, game.car, game.mode === 'police' ? 'police' : 'courier', time);
        if (HD.animals) HD.animals.drawPlayer(ctx, game, time, zoom, rot);
        this.drawTracersTop(ctx, game);
        ctx.restore();
      } else if (game.state === 'menu') {
        applyWorld();
        this.drawLampsTop(ctx, game, view, env);
        if (HD.city) HD.city.drawTop(ctx, game, time, zoom, rot, view);
        if (HD.animals) HD.animals.drawTop(ctx, game, time, zoom, rot, view);
        this.drawImpactsTop(ctx, game, rot);
        ctx.restore();
      }
      // Screen-space rain / snow / drifting weather wisps over everything on the canvas.
      this.drawWeatherTop(ctx, game, time, w, h, env);
      if (game.state === 'playing' && game.actor === 'human' && game.view !== 'fpv') {
        this.drawCrosshair(ctx, game, false);
      }
    }

    renderFPV(game) {
      const ctx = this.ctx;
      const { w, h, dpr } = this;
      const humanMode = game.actor === 'human' && !!game.human;
      const dogMode = !humanMode && game.actor === 'dog' && !!game.dog;
      const car = humanMode ? game.human : dogMode ? game.dog : game.car, time = game.time;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([]);

      const sh = game.shake || 0;
      const shakeX = sh ? (Math.random() - 0.5) * sh * 1.6 : 0;
      const shakeY = sh ? (Math.random() - 0.5) * sh * 1.6 : 0;
      const camX = car.x, camY = car.y;
      const cosH = Math.cos(car.h), sinH = Math.sin(car.h);
      const focal = Math.max(w * 0.56, h * 0.62);
      const cx = w / 2 + shakeX;
      const horizon = h * 0.44 + shakeY;
      const EYE = humanMode ? 1.68 : dogMode ? 0.42 : FPV_EYE;
      const NEAR = dogMode
        ? clamp((focal * EYE / (h - horizon)) * 0.85, 0.28, 0.9)
        : Math.min(1.9, Math.max(1.0, (focal * EYE / (h - horizon)) * 0.85));
      const tanHalf = (w / 2 + 80) / focal;
      const env = envState(game);
      const { light, night, dusk, rain, snow } = env;
      const sxs = (r, fwd) => cx + (r / fwd) * focal;
      const sys = (z, fwd) => horizon + ((EYE - z) / fwd) * focal;
      const hzCol = mix3(mix3(mix3([58, 74, 78], [168, 190, 204], light * 0.85), [96, 110, 118], rain * 0.7), [198, 212, 222], snow * 0.72);
      const HAZE_R = hzCol[0], HAZE_G = hzCol[1], HAZE_B = hzCol[2];
      const fogCss = (r, g, b, k) => `rgb(${Math.round(r + (HAZE_R - r) * k)},${Math.round(g + (HAZE_G - g) * k)},${Math.round(b + (HAZE_B - b) * k)})`;
      const proj = { sxs, sys, focal, horizon, w, h, NEAR, fogCss };

      // ── Sky (time of day + weather) ──────────────────────────────────────
      const skyNight = [[3, 7, 15], [7, 17, 30], [17, 29, 44], [34, 45, 58]];
      const skyDay = [[30, 84, 136], [66, 124, 170], [146, 188, 214], [226, 228, 214]];
      const skyDusk = [[4, 16, 26], [11, 33, 48], [38, 59, 67], [140, 92, 59]];
      const skyRain = [[48, 60, 70], [66, 80, 92], [92, 106, 116], [126, 136, 140]];
      const skySnow = [[62, 76, 88], [92, 108, 122], [138, 154, 166], [192, 202, 210]];
      let skyCols = skyNight.map((c, i) => mix3(c, skyDay[i], light * 0.92));
      skyCols = skyCols.map((c, i) => mix3(c, skyDusk[i], dusk * (i >= 2 ? 0.85 : 0.5)));
      skyCols = skyCols.map((c, i) => mix3(c, skyRain[i], rain * 0.78));
      skyCols = skyCols.map((c, i) => mix3(c, skySnow[i], snow * 0.82));
      const sky = ctx.createLinearGradient(0, 0, 0, horizon + 30);
      sky.addColorStop(0, css3(skyCols[0]));
      sky.addColorStop(0.4, css3(skyCols[1]));
      sky.addColorStop(0.74, css3(skyCols[2]));
      sky.addColorStop(1, css3(skyCols[3]));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, horizon + 30);
      // Stars and moon fade in with night / hide in rain.
      const starA = clamp(night * 1.28 - 0.16, 0, 1) * (1 - rain * 0.88) * (1 - snow * 0.92);
      if (starA > 0.02) {
        ctx.fillStyle = '#dcecec';
        for (let i = 0; i < 58; i++) {
          const sxp = hash01(i * 3.17 + 0.7) * w;
          const syp = hash01(i * 7.31 + 1.9) * horizon * 0.68;
          const sz = hash01(i * 5.51) > 0.78 ? 1.7 : 0.9;
          ctx.globalAlpha = (0.25 + 0.65 * hash01(i * 11.3)) * starA;
          ctx.fillRect(sxp, syp, sz, sz);
        }
        ctx.globalAlpha = 1;
        if (night > 0.45 && rain < 0.55 && snow < 0.5) {
          const ma = clamp((night - 0.4) * 2.2, 0, 1) * (1 - rain * 0.6) * (1 - snow * 0.7);
          const mx = w * 0.78, my = horizon * 0.28;
          const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 90);
          mg.addColorStop(0, `rgba(220, 232, 240, ${0.16 * ma})`);
          mg.addColorStop(1, 'rgba(220, 232, 240, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath(); ctx.arc(mx, my, 90, 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(232, 238, 240, ${0.9 * ma})`;
          ctx.beginPath(); ctx.arc(mx, my, 16, 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(190, 200, 210, ${0.35 * ma})`;
          ctx.beginPath(); ctx.arc(mx - 4, my + 3, 13, 0, TAU); ctx.fill();
        }
      }
      // Distant skyline silhouette along the horizon.
      const skylineCol = mix3(mix3(mix3([10, 26, 33], [118, 148, 166], light * 0.55), [62, 74, 82], rain * 0.55), [104, 118, 130], snow * 0.6);
      ctx.fillStyle = css3(skylineCol);
      ctx.beginPath();
      ctx.moveTo(0, horizon + 2);
      const step = Math.max(10, w / 70);
      for (let x = 0; x <= w + step; x += step) {
        const n = hash01(Math.floor(x / step) * 4.7 + 2.1);
        const hgt = 4 + n * n * 26 + Math.sin(x * 0.013) * 6;
        ctx.lineTo(x, horizon - hgt);
      }
      ctx.lineTo(w + step, horizon + 2);
      ctx.closePath();
      ctx.fill();
      const hazeCol = mix3([230, 150, 86], [180, 200, 214], clamp(light * 0.85, 0, 1));
      const hazeA = (dusk * 0.22 + rain * 0.14) * (1 - rain * 0.35);
      if (hazeA > 0.01) {
        const haze = ctx.createLinearGradient(0, horizon - 70, 0, horizon + 20);
        haze.addColorStop(0, css3(hazeCol, 0));
        haze.addColorStop(0.76, css3(hazeCol, hazeA));
        haze.addColorStop(1, css3(hazeCol, 0));
        ctx.fillStyle = haze;
        ctx.fillRect(0, horizon - 70, w, 90);
      }

      // ── Ground ───────────────────────────────────────────────────────────
      let gTop = mix3(mix3([20, 38, 40], [60, 86, 78], light * 0.8), [44, 58, 64], rain * 0.55);
      let gMid = mix3(mix3([17, 31, 34], [48, 72, 66], light * 0.8), [36, 50, 56], rain * 0.55);
      let gBot = mix3(mix3([13, 26, 29], [38, 60, 56], light * 0.8), [28, 42, 48], rain * 0.55);
      gTop = mix3(gTop, [182, 198, 210], snow * 0.34);
      gMid = mix3(gMid, [162, 180, 194], snow * 0.3);
      gBot = mix3(gBot, [140, 160, 176], snow * 0.26);
      const groundGrad = ctx.createLinearGradient(0, horizon, 0, h);
      groundGrad.addColorStop(0, css3(gTop));
      groundGrad.addColorStop(0.35, css3(gMid));
      groundGrad.addColorStop(1, css3(gBot));
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizon, w, h - horizon);

      // Clip a flat world polygon to the near plane; returns [r, fwd] pairs.
      const clipGroundPoly = (wpts, count, ox = 0, oy = 0) => {
        const out = [];
        const n = count || wpts.length;
        let fr = 0, ff = 0, fin = false;
        let pr = 0, pf = 0, pin = false;
        for (let i = 0; i < n; i += 2) {
          const dx = wpts[i] + ox - camX, dy = wpts[i + 1] + oy - camY;
          const r = -dx * sinH + dy * cosH;
          const fwd = dx * cosH + dy * sinH;
          const inside = fwd >= NEAR;
          if (i === 0) {
            fr = pr = r; ff = pf = fwd; fin = pin = inside;
            if (inside) out.push([r, fwd]);
            continue;
          }
          if (inside !== pin) {
            const t = (NEAR - pf) / (fwd - pf);
            out.push([pr + (r - pr) * t, NEAR]);
          }
          if (inside) out.push([r, fwd]);
          pr = r; pf = fwd; pin = inside;
        }
        if (n >= 4 && fin !== pin) {
          const t = (NEAR - pf) / (ff - pf);
          out.push([pr + (fr - pr) * t, NEAR]);
        }
        return out;
      };

      // Clip a 3D world polygon ([x, y, z] points) to the near plane.
      const clipPoly3 = (pts3) => {
        const out = [];
        const n = pts3.length;
        let fr = 0, ff = 0, fz = 0, fin = false;
        let pr = 0, pf = 0, pz = 0, pin = false;
        for (let k = 0; k < n; k++) {
          const p = pts3[k];
          const dx = p[0] - camX, dy = p[1] - camY;
          const r = -dx * sinH + dy * cosH;
          const fwd = dx * cosH + dy * sinH;
          const z = p[2];
          const inside = fwd >= NEAR;
          if (k === 0) {
            fr = pr = r; ff = pf = fwd; fz = pz = z; fin = pin = inside;
            if (inside) out.push([r, fwd, z]);
            continue;
          }
          if (inside !== pin) {
            const t = (NEAR - pf) / (fwd - pf);
            out.push([pr + (r - pr) * t, NEAR, pz + (z - pz) * t]);
          }
          if (inside) out.push([r, fwd, z]);
          pr = r; pf = fwd; pz = z; pin = inside;
        }
        if (n >= 3 && fin !== pin) {
          const t = (NEAR - pf) / (ff - pf);
          out.push([pr + (fr - pr) * t, NEAR, pz + (fz - pz) * t]);
        }
        return out;
      };

      const fillScreenPoly = (poly) => {
        ctx.beginPath();
        const p0 = poly[0];
        ctx.moveTo(sxs(p0[0], p0[1]), sys(p0[2] || 0, p0[1]));
        for (let i = 1; i < poly.length; i++) {
          const p = poly[i];
          ctx.lineTo(sxs(p[0], p[1]), sys(p[2] || 0, p[1]));
        }
        ctx.closePath();
        ctx.fill();
      };

      // ── Land-use areas ───────────────────────────────────────────────────
      for (const a of this.areas) {
        if (a.maxX < camX - 360 || a.minX > camX + 360 || a.maxY < camY - 360 || a.minY > camY + 360) continue;
        const poly = clipGroundPoly(a.wflat, a.wflat.length);
        if (poly.length < 3) continue;
        ctx.fillStyle = AREA_FILL[a.kind] || '#14292b';
        fillScreenPoly(poly);
      }

      // Stroke a projected ground polyline segment by segment so width
      // follows perspective. Shared by rails, water, roads and the route.
      const strokeGroundPath = (wflat, widthM, minPx, maxPx) => {
        const n = wflat.length;
        let pr = 0, pd = 0, pwx = 0, pwy = 0;
        for (let i = 0; i < n; i += 2) {
          const wx = wflat[i], wy = wflat[i + 1];
          const dx = wx - camX, dy = wy - camY;
          const r = -dx * sinH + dy * cosH;
          const fwd = dx * cosH + dy * sinH;
          if (i > 0) {
            // Split long straight runs so stroke width tapers with distance.
            const segLen = Math.hypot(wx - pwx, wy - pwy);
            const steps = Math.max(1, Math.min(48, Math.ceil(segLen / 2.5)));
            for (let s = 0; s < steps; s++) {
              const a = s / steps, b = (s + 1) / steps;
              const ra = pr + (r - pr) * a, fa = pd + (fwd - pd) * a;
              const rb = pr + (r - pr) * b, fb = pd + (fwd - pd) * b;
              let t0 = 0, t1 = 1, skip = false;
              if (fa < NEAR && fb < NEAR) skip = true;
              else if (fa < NEAR) t0 = (NEAR - fa) / (fb - fa);
              else if (fb < NEAR) t1 = (NEAR - fa) / (fb - fa);
              if (skip) continue;
              const r0 = ra + (rb - ra) * t0, f0 = fa + (fb - fa) * t0;
              const r1 = ra + (rb - ra) * t1, f1 = fa + (fb - fa) * t1;
              if (f0 > 420 || f1 > 420) continue;
              const x0 = sxs(r0, f0), y0 = sys(0, f0);
              const x1 = sxs(r1, f1), y1 = sys(0, f1);
              if ((x0 < -90 && x1 < -90) || (x0 > w + 90 && x1 > w + 90) || (y0 < horizon - 2 && y1 < horizon - 2)) continue;
              const lw = widthM * focal / Math.max(1, (f0 + f1) * 0.5);
              ctx.lineWidth = Math.max(minPx, Math.min(maxPx, lw));
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(x1, y1);
              ctx.stroke();
            }
          }
          pr = r; pd = fwd; pwx = wx; pwy = wy;
        }
      };

      const nearBox = (o, range) => !(o.maxX < camX - range || o.minX > camX + range || o.maxY < camY - range || o.minY > camY + range);
      const roadVis = [];
      for (const r of this.roads) if (nearBox(r, 320)) roadVis.push(r);

      // ── Rails ────────────────────────────────────────────────────────────
      ctx.save();
      for (const r of this.rails) {
        if (!nearBox(r, 320)) continue;
        ctx.globalAlpha = r.active ? 1 : 0.5;
        ctx.strokeStyle = '#0a1315';
        strokeGroundPath(r.wflat, 2.5, 1, 600);
        ctx.strokeStyle = '#4c595c';
        strokeGroundPath(r.wflat, 0.85, 0.8, 300);
      }
      ctx.restore();

      // ── Waterways ────────────────────────────────────────────────────────
      ctx.save();
      for (const ww of this.waterways) {
        if (!nearBox(ww, 380)) continue;
        const big = ww.kind === 'river' || ww.kind === 'canal';
        if (big) {
          ctx.strokeStyle = '#0c2029';
          strokeGroundPath(ww.wflat, 5.2, 1.5, 2000);
          ctx.strokeStyle = '#23607b';
          strokeGroundPath(ww.wflat, 3.2, 1.2, 1500);
        } else {
          ctx.globalAlpha = 0.75;
          ctx.strokeStyle = '#1c4a5d';
          strokeGroundPath(ww.wflat, 1.2, 1, 400);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();

      // ── Roads ────────────────────────────────────────────────────────────
      ctx.save();
      ctx.strokeStyle = ROAD_CASING;
      for (const r of roadVis) strokeGroundPath(r.wflat, C.ROAD_WIDTHS[r.cls] + 2.1, 1.2, 3200);
      for (let cls = 4; cls >= 0; cls--) {
        ctx.strokeStyle = ROAD_FILLS[cls];
        for (const r of roadVis) {
          if (r.cls === cls) strokeGroundPath(r.wflat, C.ROAD_WIDTHS[cls], 1, 2800);
        }
      }
      const marks = [
        { cls: 2, color: 'rgba(235,234,216,0.24)', width: 0.3 },
        { cls: 1, color: 'rgba(236,234,220,0.40)', width: 0.4 },
        { cls: 0, color: 'rgba(240,238,224,0.48)', width: 0.46 },
      ];
      for (const m of marks) {
        ctx.strokeStyle = m.color;
        for (const r of roadVis) {
          if (r.cls === m.cls) strokeGroundPath(r.wflat, m.width, 0.7, 60);
        }
      }
      ctx.restore();

      // ── Home plot ground (lawn, service lane, paved yard) ────────────────
      if (W.home && Math.hypot(camX - W.home.x, camY - W.home.y) < 340) {
        const fillHomePoly = (poly, color) => {
          const flat = new Float32Array(poly.length * 2);
          for (let i = 0; i < poly.length; i++) { flat[i * 2] = poly[i][0]; flat[i * 2 + 1] = poly[i][1]; }
          const sp = clipGroundPoly(flat, flat.length);
          if (sp.length >= 3) { ctx.fillStyle = color; fillScreenPoly(sp); }
        };
        const drawHomeStroke = (x1, y1, x2, y2) => {
          const sp = clipGroundPoly(new Float32Array([x1, y1, x2, y2]), 4);
          if (sp.length !== 2) return;
          ctx.beginPath();
          ctx.moveTo(sxs(sp[0][0], sp[0][1]), sys(0, sp[0][1]));
          ctx.lineTo(sxs(sp[1][0], sp[1][1]), sys(0, sp[1][1]));
          ctx.stroke();
        };
        fillHomePoly(W.home.plot, '#163128');
        fillHomePoly(W.home.lane, '#2f3a3c');
        fillHomePoly(W.home.conn, '#384345');
        fillHomePoly(W.home.yard, '#3f4a4c');
        ctx.strokeStyle = 'rgba(8, 16, 18, 0.28)';
        ctx.lineWidth = 1;
        for (let gx = 304.2; gx < 309.9; gx += 1.6) drawHomeStroke(gx, 788.8, gx, 806.0);
        for (let gy = 790.6; gy < 806.0; gy += 1.8) drawHomeStroke(302.6, gy, 309.9, gy);
      }

      // ── Route ribbon ─────────────────────────────────────────────────────
      if (game.route && game.route.length > 1) {
        const rt = game.route;
        const routeFlat = new Float32Array(rt.length * 2);
        for (let i = 0; i < rt.length; i++) {
          routeFlat[i * 2] = rt[i][0];
          routeFlat[i * 2 + 1] = rt[i][1];
        }
        const carry = game.phase === 'carry';
        const color = game.mode === 'police' ? '#ff5a4a' : carry ? '#5de4d3' : '#ffc857';
        ctx.save();
        ctx.lineCap = 'butt';
        ctx.strokeStyle = hexA(color, 0.14);
        strokeGroundPath(routeFlat, 1.8, 1.5, 200);
        ctx.lineCap = 'round';
        ctx.strokeStyle = color;
        strokeGroundPath(routeFlat, 0.32, 1, 48);
        ctx.restore();
        ctx.lineCap = 'round';
      }

      // Ground haze near the horizon; buildings fade by distance in their own colour.
      const fogTop = Math.max(30, h * 0.05);
      const fogH = Math.max(90, h * 0.18) * (1 + rain * 0.45);
      const fog = ctx.createLinearGradient(0, horizon - fogTop, 0, horizon + fogH);
      fog.addColorStop(0, css3(hzCol, 0));
      fog.addColorStop(0.32, css3(hzCol, 0.4 + rain * 0.18));
      fog.addColorStop(0.62, css3(hzCol, 0.2 + rain * 0.1));
      fog.addColorStop(1, css3(hzCol, 0));
      ctx.fillStyle = fog;
      ctx.fillRect(0, horizon - fogTop, w, fogTop + fogH);

      // Project a home fence/hedge segment to a screen quad.
      const drawFenceSeg = (seg) => {
        const d1x = seg.x1 - camX, d1y = seg.y1 - camY;
        const r1 = -d1x * sinH + d1y * cosH, f1 = d1x * cosH + d1y * sinH;
        const d2x = seg.x2 - camX, d2y = seg.y2 - camY;
        const r2 = -d2x * sinH + d2y * cosH, f2 = d2x * cosH + d2y * sinH;
        if (f1 < NEAR && f2 < NEAR) return;
        let t0 = 0, t1 = 1;
        if (f1 < NEAR) t0 = (NEAR - f1) / (f2 - f1);
        else if (f2 < NEAR) t1 = (NEAR - f1) / (f2 - f1);
        const cr0 = r1 + (r2 - r1) * t0, cf0 = f1 + (f2 - f1) * t0;
        const cr1 = r1 + (r2 - r1) * t1, cf1 = f1 + (f2 - f1) * t1;
        if (cf0 <= 0 || cf1 <= 0) return;
        const x0 = sxs(cr0, cf0), x1 = sxs(cr1, cf1);
        if ((x0 < -60 && x1 < -60) || (x0 > w + 60 && x1 > w + 60)) return;
        const h = seg.h;
        const b0 = sys(0, cf0), b1 = sys(0, cf1);
        const m0 = sys(h * 0.72, cf0), m1 = sys(h * 0.72, cf1);
        const t0y = sys(h, cf0), t1y = sys(h, cf1);
        const fogK = clamp((Math.min(cf0, cf1) - 40) / 180, 0, 0.6);
        if (seg.kind === 'hedge') {
          ctx.fillStyle = fogCss(18, 48, 34, fogK);
          ctx.beginPath();
          ctx.moveTo(x0, b0); ctx.lineTo(x1, b1); ctx.lineTo(x1, t1y); ctx.lineTo(x0, t0y);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = fogCss(34, 78, 50, fogK);
          ctx.beginPath();
          ctx.moveTo(x0, m0); ctx.lineTo(x1, m1); ctx.lineTo(x1, t1y); ctx.lineTo(x0, t0y);
          ctx.closePath(); ctx.fill();
        } else {
          ctx.fillStyle = fogCss(62, 50, 38, fogK);
          ctx.beginPath();
          ctx.moveTo(x0, b0); ctx.lineTo(x1, b1); ctx.lineTo(x1, t1y); ctx.lineTo(x0, t0y);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = fogCss(128, 104, 78, fogK);
          ctx.beginPath();
          ctx.moveTo(x0, m0); ctx.lineTo(x1, m1); ctx.lineTo(x1, t1y); ctx.lineTo(x0, t0y);
          ctx.closePath(); ctx.fill();
          // Vertical slats up close.
          if (Math.min(cf0, cf1) < 42) {
            const lenW = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
            const n = Math.max(1, Math.floor(lenW / 0.42));
            ctx.strokeStyle = 'rgba(8, 14, 14, 0.38)';
            ctx.lineWidth = Math.max(1, Math.min(3, focal / Math.max(2, Math.min(cf0, cf1)) * 0.025));
            ctx.beginPath();
            for (let k = 1; k < n; k++) {
              const u = k / n;
              const f = f1 + (f2 - f1) * u, rr2 = r1 + (r2 - r1) * u;
              if (f < NEAR) continue;
              const xx = sxs(rr2, f);
              ctx.moveTo(xx, sys(0, f));
              ctx.lineTo(xx, sys(h, f));
            }
            ctx.stroke();
          }
        }
      };

      // Billboard tree for the home garden (trunk + layered canopy).
      const drawTreeProp = (t) => {
        const dx = t.x - camX, dy = t.y - camY;
        const r = -dx * sinH + dy * cosH, fwd = dx * cosH + dy * sinH;
        if (fwd < NEAR) return;
        const pxm = focal / fwd;
        const baseX = sxs(r, fwd), baseY = sys(0, fwd);
        const R = Math.max(3, t.r * pxm);
        if (baseX + R < -40 || baseX - R > w + 40) return;
        const fogK = clamp((fwd - 35) / 180, 0, 0.62);
        ctx.strokeStyle = fogCss(54, 42, 33, fogK);
        ctx.lineWidth = Math.max(1.5, 0.24 * pxm);
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.lineTo(baseX, sys(t.h * 0.46, fwd));
        ctx.stroke();
        const cy = sys(t.h * 0.68, fwd);
        ctx.fillStyle = fogCss(20, 54, 37, fogK);
        ctx.beginPath();
        ctx.ellipse(baseX, cy, R, R * 0.94, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = fogCss(30, 76, 50, fogK);
        ctx.beginPath();
        ctx.ellipse(baseX - R * 0.22, cy - R * 0.14, R * 0.64, R * 0.58, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = fogCss(46, 102, 64, fogK);
        ctx.beginPath();
        ctx.ellipse(baseX - R * 0.4, cy - R * 0.3, R * 0.33, R * 0.29, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      };

      // ── Cull + sort buildings (painter's order, far to near) ─────────────
      const visB = this._visFPV || (this._visFPV = []);
      visB.length = 0;
      for (const b of this.buildings) {
        const dx = b.cx - camX, dy = b.cy - camY;
        const fwd = dx * cosH + dy * sinH;
        if (fwd + b.radius < NEAR || fwd - b.radius > FPV_RANGE) continue;
        const lat = Math.abs(-dx * sinH + dy * cosH);
        if (lat - b.radius > (Math.max(fwd, 0) + b.radius) * tanHalf) continue;
        visB.push(b);
      }
      for (const p of this.homeProps) {
        const dx = p.cx - camX, dy = p.cy - camY;
        const fwd = dx * cosH + dy * sinH;
        if (fwd + p.radius < NEAR || fwd - p.radius > FPV_RANGE) continue;
        const lat = Math.abs(-dx * sinH + dy * cosH);
        if (lat - p.radius > (Math.max(fwd, 0) + p.radius) * tanHalf) continue;
        visB.push(p);
      }
      if (HD.animals) {
        for (const a of HD.animals.list) {
          if (a.hitDown) continue;
          const dx = a.x - camX, dy = a.y - camY;
          const fwd = dx * cosH + dy * sinH;
          if (fwd + 1.4 < NEAR || fwd - 1.4 > 130) continue;
          const lat = Math.abs(-dx * sinH + dy * cosH);
          if (lat - 1.4 > (Math.max(fwd, 0) + 1.4) * tanHalf) continue;
          visB.push({ prop: 'animal', cx: a.x, cy: a.y, radius: 1.3, animal: a });
        }
      }
      if (HD.city) {
        const pushCity = (kind, obj, radius, maxDist) => {
          const dx = obj.x - camX, dy = obj.y - camY;
          const fwd = dx * cosH + dy * sinH;
          if (fwd + radius < NEAR || fwd - radius > maxDist) return;
          const lat = Math.abs(-dx * sinH + dy * cosH);
          if (lat - radius > (Math.max(fwd, 0) + radius) * tanHalf) return;
          visB.push({ prop: 'city', kind, obj, cx: obj.x, cy: obj.y, radius });
        };
        for (const p of HD.city.peds) pushCity('ped', p, 1.2, 110);
        for (const c of HD.city.cars) if (c.route) pushCity('car', c, 3.2, 165);
        const st = HD.signalStateAt ? HD.signalStateAt(time) : null;
        for (const g of HD.city.signals) {
          for (const pole of g.poles) {
            const obj = { x: pole.x, y: pole.y, group: pole.group, dir: pole.dir, _state: st ? st[pole.group] : 'red' };
            pushCity('signal', obj, 2.2, 170);
          }
        }
      }
      const distOf = (b) => {
        const dx = b.cx - camX, dy = b.cy - camY;
        return dx * dx + dy * dy;
      };
      visB.sort((a, b) => distOf(b) - distOf(a));

      // ── Ground shadows ───────────────────────────────────────────────────
      ctx.fillStyle = 'rgba(3, 8, 10, 0.30)';
      for (const b of visB) {
        if (b.prop === 'fence' || b.prop === 'animal' || b.prop === 'city') continue;
        if (b.prop === 'tree') {
          const t = b.tree;
          const tdx = t.x - camX, tdy = t.y - camY;
          const tr = -tdx * sinH + tdy * cosH, tf = tdx * cosH + tdy * sinH;
          if (tf < NEAR) continue;
          const pxm = focal / tf;
          ctx.save();
          ctx.fillStyle = 'rgba(3, 8, 10, 0.30)';
          ctx.beginPath();
          ctx.ellipse(sxs(tr, tf), sys(0, tf), t.r * pxm, t.r * 0.46 * pxm, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
          continue;
        }
        const dx = b.cx - camX, dy = b.cy - camY;
        const fwd = dx * cosH + dy * sinH;
        if (fwd - b.radius > 130) continue;
        const hgt = b.height;
        const poly = clipGroundPoly(b.pts, b.vcount, -SUN_X * hgt * 0.55, -SUN_Y * hgt * 0.55);
        if (poly.length >= 3) fillScreenPoly(poly);
      }

      // ── Buildings ────────────────────────────────────────────────────────
      for (const b of visB) {
        if (b.prop === 'tree') { drawTreeProp(b.tree); continue; }
        if (b.prop === 'fence') { drawFenceSeg(b.seg); continue; }
        if (b.prop === 'animal') {
          const a = b.animal;
          const adx = a.x - camX, ady = a.y - camY;
          const aFwd = adx * cosH + ady * sinH;
          if (aFwd > NEAR + 0.15 && HD.animals) HD.animals.drawFPVOne(ctx, a, -adx * sinH + ady * cosH, aFwd, proj);
          continue;
        }
        if (b.prop === 'city') {
          const cdx = b.obj.x - camX, cdy = b.obj.y - camY;
          const cFwd = cdx * cosH + cdy * sinH;
          if (cFwd > NEAR + 0.15 && HD.city) HD.city.drawFPVOne(ctx, b.kind, b.obj, -cdx * sinH + cdy * cosH, cFwd, proj);
          continue;
        }
        const bdx = b.cx - camX, bdy = b.cy - camY;
        const bFwd = bdx * cosH + bdy * sinH;
        const dist = Math.hypot(bdx, bdy);
        const hgt = b.height;
        const pts = b.pts, n = b.vcount;
        const wc = b.wallRgb;
        const close = bFwd < 85;
        const canWin = close && b.kind !== 2 && (hgt >= 4.0 || b.custom) && b.area >= 26 && dist < 72;
        const roof3D = b.pitched && b.roofGeo && dist < 145;

        // Walls.
        for (let i = 0; i < n; i += 2) {
          const j = (i + 2) % n;
          const x1 = pts[i], y1 = pts[i + 1], x2 = pts[j], y2 = pts[j + 1];
          const edx = x2 - x1, edy = y2 - y1;
          const len = Math.hypot(edx, edy);
          if (len < 0.12) continue;
          const nx = (edy / len) * b.orient, ny = (-edx / len) * b.orient;
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          if (nx * (camX - mx) + ny * (camY - my) <= 0.001) continue;
          const d1x = x1 - camX, d1y = y1 - camY;
          const r1 = -d1x * sinH + d1y * cosH, f1 = d1x * cosH + d1y * sinH;
          const d2x = x2 - camX, d2y = y2 - camY;
          const r2 = -d2x * sinH + d2y * cosH, f2 = d2x * cosH + d2y * sinH;
          if (f1 < NEAR && f2 < NEAR) continue;
          if (Math.min(f1, f2) > 270) continue;
          let t0 = 0, t1 = 1;
          if (f1 < NEAR) t0 = (NEAR - f1) / (f2 - f1);
          else if (f2 < NEAR) t1 = (NEAR - f1) / (f2 - f1);
          const cr0 = r1 + (r2 - r1) * t0, cf0 = f1 + (f2 - f1) * t0;
          const cr1 = r1 + (r2 - r1) * t1, cf1 = f1 + (f2 - f1) * t1;
          if (cf0 <= 0 || cf1 <= 0) continue;
          const sx0 = sxs(cr0, cf0), sx1 = sxs(cr1, cf1);
          if ((sx0 < -180 && sx1 < -180) || (sx0 > w + 180 && sx1 > w + 180)) continue;
          const by0 = sys(0, cf0), by1 = sys(0, cf1);
          const ty0 = sys(hgt, cf0), ty1 = sys(hgt, cf1);
          if (Math.max(by0, by1) < horizon - 220) continue;
          const shade = clamp((0.7 + (nx * SUN_X + ny * SUN_Y) * 0.34) * b.wallShade, 0.42, 1.18);
          const fogK = clamp((bFwd - 50) / 190, 0, 0.72);
          ctx.fillStyle = fogCss(wc[0] * shade, wc[1] * shade, wc[2] * shade, fogK);
          ctx.beginPath();
          ctx.moveTo(sx0, by0);
          ctx.lineTo(sx1, by1);
          ctx.lineTo(sx1, ty1);
          ctx.lineTo(sx0, ty0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(4, 10, 12, 0.42)';
          ctx.lineWidth = Math.max(0.8, Math.min(2.2, focal / Math.max(2, bFwd) * 0.045));
          ctx.stroke();

          if (!canWin || len < 2.6) continue;
          const margin = Math.min(1.15, len * 0.16);
          const usable = len - margin * 2;
          if (usable < 1.1) continue;
          const wallPxH = Math.max(by0 - ty0, by1 - ty1);
          if (wallPxH < 10) continue;
          const spacing = b.kind === 0 ? 2.25 : b.kind === 1 ? 2.45 : b.kind === 3 ? 2.9 : 2.75;
          const cols = Math.min(9, Math.max(1, Math.floor(usable / spacing)));
          const slot = usable / cols;
          const wwHalf = Math.min(slot * 0.25, b.kind === 3 ? 0.8 : 0.52) / len;
          const floors = clamp(Math.round((hgt - 0.5) / 2.85), 1, 6);
          const frameW = Math.max(0.6, Math.min(1.5, focal / Math.max(2, bFwd) * 0.035));
          for (let fl = 0; fl < floors; fl++) {
            const v0 = (fl + 0.32) / floors, v1 = (fl + 0.68) / floors;
            const z0 = v0 * hgt, z1 = v1 * hgt;
            for (let c = 0; c < cols; c++) {
              const u = (margin + (c + 0.5) * slot) / len;
              if (u + wwHalf <= t0 || u - wwHalf >= t1) continue;
              const hv = hash01(b.id * 3.17 + i * 1.93 + c * 7.31 + fl * 5.57);
              if (hv < 0.12) continue;
              const ua = Math.max(t0, u - wwHalf), ub = Math.min(t1, u + wwHalf);
              if (ub <= ua) continue;
              const ra = r1 + (r2 - r1) * ua, fa = f1 + (f2 - f1) * ua;
              const rb = r1 + (r2 - r1) * ub, fb = f1 + (f2 - f1) * ub;
              if (fa < NEAR || fb < NEAR) continue;
              const lit = hv < b.litProb;
              const wxa = sxs(ra, fa), wxb = sxs(rb, fb);
              const wya0 = sys(z0, fa), wya1 = sys(z1, fa);
              const wyb0 = sys(z0, fb), wyb1 = sys(z1, fb);
              ctx.fillStyle = lit
                ? (hv < b.litProb * 0.35 ? '#ffd489' : '#f0bf6c')
                : (shade > 0.85 ? '#152b35' : '#0e2028');
              ctx.beginPath();
              ctx.moveTo(wxa, wya0);
              ctx.lineTo(wxb, wyb0);
              ctx.lineTo(wxb, wyb1);
              ctx.lineTo(wxa, wya1);
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = 'rgba(5, 11, 13, 0.5)';
              ctx.lineWidth = frameW;
              ctx.stroke();
            }
          }
          // Door on the ground floor of houses and shops.
          if (b.kind === 0 || b.kind === 3) {
            const uC = 0.32 + hash01(b.id * 2.71 + i * 0.83) * 0.36;
            const du = 0.52 / len;
            if (!(uC + du <= t0 || uC - du >= t1) && hgt > 2.7) {
              const ua = Math.max(t0, uC - du), ub = Math.min(t1, uC + du);
              if (ub > ua) {
                const dh = Math.min(2.1, hgt * 0.55);
                const ra = r1 + (r2 - r1) * ua, fa = f1 + (f2 - f1) * ua;
                const rb = r1 + (r2 - r1) * ub, fb = f1 + (f2 - f1) * ub;
                if (fa >= NEAR && fb >= NEAR) {
                  const wxa = sxs(ra, fa), wxb = sxs(rb, fb);
                  ctx.fillStyle = '#3a2a20';
                  ctx.beginPath();
                  ctx.moveTo(wxa, sys(0, fa));
                  ctx.lineTo(wxb, sys(0, fb));
                  ctx.lineTo(wxb, sys(dh, fb));
                  ctx.lineTo(wxa, sys(dh, fa));
                  ctx.closePath();
                  ctx.fill();
                  ctx.strokeStyle = 'rgba(5, 11, 13, 0.55)';
                  ctx.lineWidth = frameW;
                  ctx.stroke();
                }
              }
            }
          }
        }

        // Roof.
        if (roof3D) {
          const rg = b.roofGeo;
          const zE = hgt, zR = hgt + rg.roofH;
          const A = [rg.ax, rg.ay, zR], B = [rg.bx, rg.by, zR];
          const sunP = rg.px * SUN_X + rg.py * SUN_Y;
          // Gable end walls.
          if (rg.sideP.length && rg.sideN.length) {
            const gShade = clamp(0.68 * b.wallShade, 0.4, 1.1);
            const gFog = clamp((bFwd - 50) / 190, 0, 0.72);
            ctx.fillStyle = fogCss(wc[0] * gShade, wc[1] * gShade, wc[2] * gShade, gFog);
            const p0 = rg.sideP[0], n0 = rg.sideN[0];
            let tri = clipPoly3([A, [p0[0], p0[1], zE], [n0[0], n0[1], zE]]);
            if (tri.length >= 3) fillScreenPoly(tri);
            const pL = rg.sideP[rg.sideP.length - 1], nL = rg.sideN[rg.sideN.length - 1];
            tri = clipPoly3([B, [pL[0], pL[1], zE], [nL[0], nL[1], zE]]);
            if (tri.length >= 3) fillScreenPoly(tri);
          }
          const rc = b.roofRgb;
          const rFog = clamp((bFwd - 50) / 190, 0, 0.72);
          const drawSlope = (chain, shade) => {
            if (chain.length < 2) return;
            const pts3 = [A];
            for (const q of chain) pts3.push([q[0], q[1], zE]);
            pts3.push(B);
            const poly = clipPoly3(pts3);
            if (poly.length < 3) return;
            ctx.fillStyle = fogCss(rc[0] * shade, rc[1] * shade, rc[2] * shade, rFog);
            fillScreenPoly(poly);
            ctx.strokeStyle = 'rgba(5, 11, 13, 0.45)';
            ctx.lineWidth = Math.max(0.7, Math.min(2.2, focal / Math.max(4, bFwd) * 0.05));
            ctx.stroke();
          };
          drawSlope(rg.sideP, clamp(0.88 + sunP * 0.32, 0.55, 1.28));
          drawSlope(rg.sideN, clamp(0.88 - sunP * 0.32, 0.55, 1.28));
          // Ridge highlight.
          const ra = [rg.ax, rg.ay, zR], rb = [rg.bx, rg.by, zR];
          const rr = clipPoly3([ra, rb]);
          if (rr.length === 2) {
            ctx.strokeStyle = 'rgba(255, 240, 220, 0.22)';
            ctx.lineWidth = Math.max(1, Math.min(3, focal / Math.max(4, bFwd) * 0.08));
            ctx.beginPath();
            ctx.moveTo(sxs(rr[0][0], rr[0][1]), sys(rr[0][2], rr[0][1]));
            ctx.lineTo(sxs(rr[1][0], rr[1][1]), sys(rr[1][2], rr[1][1]));
            ctx.stroke();
          }
          const st = b.style;
          if (st) {
            // Roof windows on the camera-facing slope.
            if (st.skylights && rg.halfW) {
              const camPerp = (camX - b.cx) * rg.px + (camY - b.cy) * rg.py;
              if (camPerp > rg.pCenter) {
                const ux = rg.py, uy = -rg.px;
                const zAt = (x, y) => {
                  const ddx = x - b.cx, ddy = y - b.cy;
                  const perp = ddx * rg.px + ddy * rg.py;
                  return zE + rg.roofH * clamp(1 - Math.abs(perp - rg.pCenter) / rg.halfW, 0, 1);
                };
                for (const sk of st.skylights) {
                  const hwU = 0.42, hwP = 0.58;
                  const c = [[sk[0] - ux * hwU - rg.px * hwP, sk[1] - uy * hwU - rg.py * hwP],
                    [sk[0] + ux * hwU - rg.px * hwP, sk[1] + uy * hwU - rg.py * hwP],
                    [sk[0] + ux * hwU + rg.px * hwP, sk[1] + uy * hwU + rg.py * hwP],
                    [sk[0] - ux * hwU + rg.px * hwP, sk[1] - uy * hwU + rg.py * hwP]];
                  const q = clipPoly3(c.map(([qx, qy]) => [qx, qy, zAt(qx, qy)]));
                  if (q.length >= 3) {
                    ctx.fillStyle = fogCss(196, 212, 212, rFog);
                    fillScreenPoly(q);
                    ctx.strokeStyle = 'rgba(10, 18, 20, 0.65)';
                    ctx.lineWidth = Math.max(1, Math.min(2.5, focal / Math.max(4, bFwd) * 0.04));
                    ctx.stroke();
                  }
                }
              }
            }
            // Chimneys.
            if (st.chimneys) {
              for (const ch of st.chimneys) {
                const half = 0.34, botZ = zR - 0.35, topZ = zR + 1.05;
                const cs = [[ch[0] - half, ch[1] - half], [ch[0] + half, ch[1] - half],
                  [ch[0] + half, ch[1] + half], [ch[0] - half, ch[1] + half]];
                const faces = [[0, 1], [1, 2], [2, 3], [3, 0]];
                for (const [ia, ib] of faces) {
                  const ax = cs[ia][0], ay = cs[ia][1], bx = cs[ib][0], by = cs[ib][1];
                  const edx = bx - ax, edy = by - ay;
                  const el = Math.hypot(edx, edy) || 1;
                  const nx = edy / el, ny = -edx / el;
                  if (nx * (camX - ax) + ny * (camY - ay) <= 0) continue;
                  const q = clipPoly3([[ax, ay, botZ], [bx, by, botZ], [bx, by, topZ], [ax, ay, topZ]]);
                  if (q.length < 3) continue;
                  const sh = clamp(0.72 + (nx * SUN_X + ny * SUN_Y) * 0.3, 0.45, 1.12);
                  ctx.fillStyle = fogCss(112 * sh, 82 * sh, 66 * sh, rFog);
                  fillScreenPoly(q);
                }
                const top = clipPoly3(cs.map(([qx, qy]) => [qx, qy, topZ]));
                if (top.length >= 3) {
                  ctx.fillStyle = fogCss(156, 128, 106, rFog);
                  fillScreenPoly(top);
                }
              }
            }
          }
        } else {
          const poly = clipGroundPoly(pts, n);
          if (poly.length >= 3) {
            const rFog2 = clamp((bFwd - 50) / 190, 0, 0.72);
            ctx.fillStyle = fogCss(b.roofRgb[0], b.roofRgb[1], b.roofRgb[2], rFog2);
            ctx.beginPath();
            const p0 = poly[0];
            ctx.moveTo(sxs(p0[0], p0[1]), sys(hgt, p0[1]));
            for (let k = 1; k < poly.length; k++) {
              const p = poly[k];
              ctx.lineTo(sxs(p[0], p[1]), sys(hgt, p[1]));
            }
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(5, 11, 13, 0.45)';
            ctx.lineWidth = Math.max(0.7, Math.min(2.2, focal / Math.max(4, bFwd) * 0.05));
            ctx.stroke();
          }
        }
      }

      // ── Bullet holes / craters on buildings and ground ───────────────────
      this.drawImpactsFPV(ctx, game, { sxs, sys, focal, camX, camY, cosH, sinH, NEAR, w });

      // ── Time-of-day / weather grade ──────────────────────────────────────
      const sceneTint = clamp(night * 0.2 + rain * 0.06, 0, 0.34);
      if (sceneTint > 0.01) {
        ctx.fillStyle = `rgba(4, 10, 22, ${sceneTint})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (dusk > 0.05 && rain < 0.7) {
        ctx.fillStyle = `rgba(255, 136, 70, ${dusk * 0.035 * (1 - rain)})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (snow > 0.02) {
        ctx.fillStyle = `rgba(206, 222, 236, ${snow * 0.09})`;
        ctx.fillRect(0, 0, w, h);
      }

      // ── Particles ────────────────────────────────────────────────────────
      if (game.particles && game.particles.length) {
        ctx.save();
        for (const p of game.particles) {
          const dxp = p.x - camX, dyp = p.y - camY;
          const r = -dxp * sinH + dyp * cosH, fwd = dxp * cosH + dyp * sinH;
          if (fwd < NEAR || fwd > 160) continue;
          const sx = sxs(r, fwd), sy = sys(0.4, fwd);
          const rad = Math.max(1.2, p.size * focal / fwd);
          if (sx < -rad || sx > w + rad) continue;
          ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1) * p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      // ── Suspect car (police mode) ────────────────────────────────────────
      if (game.suspect) {
        const s = game.suspect;
        const dxs = s.x - camX, dys = s.y - camY;
        const sf = dxs * cosH + dys * sinH;
        if (sf > NEAR && sf < 200) {
          const sr = -dxs * sinH + dys * cosH;
          const scx = sxs(sr, sf), scy = sys(0, sf);
          const pxPerM = focal / sf;
          // Ground ring + shadow.
          const pulse = 0.5 + 0.5 * Math.sin(time * 6);
          ctx.fillStyle = `rgba(255, 90, 74, ${0.18 + 0.12 * pulse})`;
          ctx.beginPath();
          ctx.ellipse(scx, scy, 5.2 * pxPerM, 1.9 * pxPerM, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(2, 6, 8, 0.5)';
          ctx.beginPath();
          ctx.ellipse(scx + 0.4 * pxPerM, scy + 0.2 * pxPerM, 2.6 * pxPerM, 1.0 * pxPerM, 0, 0, TAU);
          ctx.fill();
          // Projected car box.
          const ch = Math.cos(s.h), shh = Math.sin(s.h);
          const corners = [];
          for (const [ff, rr2] of [[2.1, -0.92], [2.1, 0.92], [-2.1, 0.92], [-2.1, -0.92]]) {
            corners.push(s.x + ff * ch - rr2 * shh, s.y + ff * shh + rr2 * ch);
          }
          let ar = 0;
          for (let i = 0; i < 8; i += 2) {
            const j = (i + 2) % 8;
            ar += corners[i] * corners[j + 1] - corners[j] * corners[i + 1];
          }
          const orient = ar >= 0 ? 1 : -1;
          const body = [220, 58, 44];
          for (let i = 0; i < 8; i += 2) {
            const j = (i + 2) % 8;
            const x1 = corners[i], y1 = corners[i + 1], x2 = corners[j], y2 = corners[j + 1];
            const edx = x2 - x1, edy = y2 - y1;
            const len = Math.hypot(edx, edy);
            if (len < 0.05) continue;
            const nx = (edy / len) * orient, ny = (-edx / len) * orient;
            if (nx * (camX - (x1 + x2) / 2) + ny * (camY - (y1 + y2) / 2) <= 0) continue;
            const c1x = x1 - camX, c1y = y1 - camY;
            const r1 = -c1x * sinH + c1y * cosH, f1 = c1x * cosH + c1y * sinH;
            const c2x = x2 - camX, c2y = y2 - camY;
            const r2 = -c2x * sinH + c2y * cosH, f2 = c2x * cosH + c2y * sinH;
            if (f1 < NEAR && f2 < NEAR) continue;
            let t0 = 0, t1 = 1;
            if (f1 < NEAR) t0 = (NEAR - f1) / (f2 - f1);
            else if (f2 < NEAR) t1 = (NEAR - f1) / (f2 - f1);
            const cr0 = r1 + (r2 - r1) * t0, cf0 = f1 + (f2 - f1) * t0;
            const cr1 = r1 + (r2 - r1) * t1, cf1 = f1 + (f2 - f1) * t1;
            if (cf0 <= 0 || cf1 <= 0) continue;
            const px0 = sxs(cr0, cf0), px1 = sxs(cr1, cf1);
            const bb0 = sys(0, cf0), bb1 = sys(0, cf1);
            const tt0 = sys(1.15, cf0), tt1 = sys(1.15, cf1);
            const shade = clamp(0.72 + (nx * SUN_X + ny * SUN_Y) * 0.32, 0.45, 1.15);
            ctx.fillStyle = `rgb(${Math.round(body[0] * shade)},${Math.round(body[1] * shade)},${Math.round(body[2] * shade)})`;
            ctx.beginPath();
            ctx.moveTo(px0, bb0);
            ctx.lineTo(px1, bb1);
            ctx.lineTo(px1, tt1);
            ctx.lineTo(px0, tt0);
            ctx.closePath();
            ctx.fill();
          }
          const roofPoly = clipGroundPoly(corners, 8);
          if (roofPoly.length >= 3) {
            ctx.fillStyle = '#5a1b15';
            ctx.beginPath();
            const p0 = roofPoly[0];
            ctx.moveTo(sxs(p0[0], p0[1]), sys(1.15, p0[1]));
            for (let k = 1; k < roofPoly.length; k++) {
              const p = roofPoly[k];
              ctx.lineTo(sxs(p[0], p[1]), sys(1.15, p[1]));
            }
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      // ── Courier target beacon ────────────────────────────────────────────
      if (game.mode === 'shift' && game.targetPlace) {
        const p = game.targetPlace;
        const dxm = p.x - camX, dym = p.y - camY;
        const r = -dxm * sinH + dym * cosH, fwd = dxm * cosH + dym * sinH;
        if (fwd > NEAR && fwd < 320) {
          const color = game.phase === 'carry' ? '#5de4d3' : '#ffc857';
          const sx = sxs(r, fwd), gy = sys(0, fwd);
          const beamW = Math.max(5, Math.min(40, 1.7 * focal / fwd));
          const topY = sys(18, fwd);
          ctx.save();
          ctx.strokeStyle = hexA(color, 0.8);
          ctx.lineWidth = Math.max(1.2, Math.min(8, 0.55 * focal / fwd));
          let started = false;
          ctx.beginPath();
          for (let k = 0; k <= 28; k++) {
            const a = (k / 28) * TAU;
            const wx = p.x + Math.cos(a) * 5.5, wy = p.y + Math.sin(a) * 5.5;
            const ddx = wx - camX, ddy = wy - camY;
            const rr2 = -ddx * sinH + ddy * cosH, f2 = ddx * cosH + ddy * sinH;
            if (f2 < NEAR) { started = false; continue; }
            const x = sxs(rr2, f2), y = sys(0, f2);
            if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
          }
          ctx.stroke();
          const glow = ctx.createLinearGradient(0, gy, 0, topY);
          glow.addColorStop(0, hexA(color, 0.55));
          glow.addColorStop(0.55, hexA(color, 0.24));
          glow.addColorStop(1, hexA(color, 0));
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.moveTo(sx - beamW * 0.5, gy);
          ctx.lineTo(sx + beamW * 0.5, gy);
          ctx.lineTo(sx + beamW, topY);
          ctx.lineTo(sx - beamW, topY);
          ctx.closePath();
          ctx.fill();
          ctx.globalCompositeOperation = 'lighter';
          const pool = ctx.createRadialGradient(sx, gy, 0, sx, gy, Math.max(18, beamW * 3));
          pool.addColorStop(0, hexA(color, 0.3));
          pool.addColorStop(1, hexA(color, 0));
          ctx.fillStyle = pool;
          ctx.beginPath();
          ctx.ellipse(sx, gy, Math.max(18, beamW * 3), Math.max(7, beamW * 1.2), 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }

      // ── Street lamps, rain and snow in perspective ───────────────────────
      this.drawLampsFPV(ctx, game, env, { camX, camY, cosH, sinH, focal, cx, horizon, EYE, w, h, tanHalf, NEAR, time });
      if (rain > 0.02) this.drawRainFPV(ctx, w, h, time, env, dogMode);
      if (snow > 0.02) this.drawSnowFPV(ctx, w, h, time, snow);

      if (humanMode) {
        this.drawHumanFPV(ctx, game, w, h);
        return;
      }

      // ── Headlight wash ───────────────────────────────────────────────────
      if (!dogMode) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const poolY = horizon + (h - horizon) * 0.78;
        const hl = ctx.createRadialGradient(cx, poolY, 0, cx, poolY, w * 0.44);
        hl.addColorStop(0, 'rgba(255, 226, 168, 0.16)');
        hl.addColorStop(0.5, 'rgba(255, 220, 150, 0.06)');
        hl.addColorStop(1, 'rgba(255, 220, 150, 0)');
        ctx.fillStyle = hl;
        ctx.fillRect(0, horizon, w, h - horizon);
        ctx.restore();
      }

      if (dogMode) {
        // ── First-person dog: floppy spaniel ears framing the bottom corners ──
        ctx.save();
        for (const side of [-1, 1]) {
          const bx = side < 0 ? 0 : w;
          ctx.fillStyle = '#8d3e25';
          ctx.beginPath();
          ctx.moveTo(bx, h + 4);
          ctx.quadraticCurveTo(bx - side * w * 0.015, h - h * 0.2, bx - side * w * 0.17, h - h * 0.13);
          ctx.quadraticCurveTo(bx - side * w * 0.32, h - h * 0.06, bx - side * w * 0.33, h + 4);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(48, 20, 10, 0.65)';
          ctx.lineWidth = Math.max(2, w * 0.0018);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(214, 140, 96, 0.35)';
          ctx.lineWidth = Math.max(1.5, w * 0.0012);
          ctx.beginPath();
          ctx.moveTo(bx - side * w * 0.06, h - h * 0.06);
          ctx.quadraticCurveTo(bx - side * w * 0.12, h - h * 0.12, bx - side * w * 0.2, h - h * 0.11);
          ctx.stroke();
        }
        ctx.fillStyle = '#f2ecdf';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h + h * 0.075, w * 0.15, h * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#211917';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h - h * 0.008, w * 0.034, h * 0.024, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      // ── Cockpit hood ─────────────────────────────────────────────────────
      const hoodH = Math.max(84, h * 0.16);
      const hoodTop = h - hoodH;
      const police = game.mode === 'police';
      ctx.save();
      // Windshield base / cowl.
      ctx.fillStyle = 'rgba(3, 8, 10, 0.92)';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, hoodTop + hoodH * 0.26);
      ctx.quadraticCurveTo(w * 0.5, hoodTop - hoodH * 0.2, w, hoodTop + hoodH * 0.26);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      // Hood surface.
      const hg = ctx.createLinearGradient(0, hoodTop, 0, h);
      if (police) {
        hg.addColorStop(0, '#eff5f8');
        hg.addColorStop(0.45, '#c9d9e2');
        hg.addColorStop(1, '#7c93a3');
      } else {
        hg.addColorStop(0, '#ff7a56');
        hg.addColorStop(0.45, '#e5563c');
        hg.addColorStop(1, '#932a21');
      }
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h + 2);
      ctx.lineTo(w * 0.16, hoodTop + hoodH * 0.44);
      ctx.quadraticCurveTo(w * 0.5, hoodTop - hoodH * 0.02, w * 0.84, hoodTop + hoodH * 0.44);
      ctx.lineTo(w * 0.92, h + 2);
      ctx.closePath();
      ctx.fill();
      // Livery stripe.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h + 2);
      ctx.lineTo(w * 0.16, hoodTop + hoodH * 0.44);
      ctx.quadraticCurveTo(w * 0.5, hoodTop - hoodH * 0.02, w * 0.84, hoodTop + hoodH * 0.44);
      ctx.lineTo(w * 0.92, h + 2);
      ctx.closePath();
      ctx.clip();
      if (police) {
        ctx.fillStyle = 'rgba(47, 99, 217, 0.86)';
        ctx.beginPath();
        ctx.moveTo(w * 0.12, hoodTop + hoodH * 0.72);
        ctx.quadraticCurveTo(w * 0.5, hoodTop + hoodH * 0.36, w * 0.88, hoodTop + hoodH * 0.72);
        ctx.lineTo(w * 0.9, hoodTop + hoodH * 0.9);
        ctx.quadraticCurveTo(w * 0.5, hoodTop + hoodH * 0.52, w * 0.1, hoodTop + hoodH * 0.9);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255, 239, 207, 0.9)';
        ctx.beginPath();
        ctx.moveTo(w * 0.12, hoodTop + hoodH * 0.64);
        ctx.quadraticCurveTo(w * 0.5, hoodTop + hoodH * 0.3, w * 0.88, hoodTop + hoodH * 0.64);
        ctx.lineTo(w * 0.9, hoodTop + hoodH * 0.76);
        ctx.quadraticCurveTo(w * 0.5, hoodTop + hoodH * 0.42, w * 0.1, hoodTop + hoodH * 0.76);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      // Cowl lip.
      ctx.strokeStyle = 'rgba(5, 12, 14, 0.92)';
      ctx.lineWidth = Math.max(2, h * 0.006);
      ctx.beginPath();
      ctx.moveTo(w * 0.03, hoodTop + hoodH * 0.3);
      ctx.quadraticCurveTo(w * 0.5, hoodTop - hoodH * 0.22, w * 0.97, hoodTop + hoodH * 0.3);
      ctx.stroke();
      // Hood centre crease + top highlight.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, hoodTop + hoodH * 0.22);
      ctx.lineTo(w * 0.5, h);
      ctx.stroke();
      ctx.restore();
    }

    drawSuspectRing(ctx, s, time) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.save();
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, 9 + pulse * 2);
      g.addColorStop(0, 'rgba(255,90,74,0.22)');
      g.addColorStop(1, 'rgba(255,90,74,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 9 + pulse * 2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,90,74,${0.35 + 0.35 * pulse})`;
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4.4 + pulse * 1.1, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    drawBuildingLabels(ctx, game, zoom) {
      const labels = this.buildingLabels;
      if (!labels || !labels.length) return;
      const cam = game.cam, w = this.w, h = this.h;
      const dogOn = game.actor === 'dog' && !!game.dog;
      const actor = dogOn ? game.dog : game.car;
      const pulse = 0.5 + 0.5 * Math.sin(game.time * 4.5);
      const shown = [];
      for (let i = 0; i < labels.length; i++) {
        const l = labels[i];
        const rad = l.rank === 2 ? 36 : l.rank === 1 ? 30 : 24;
        const dist = actor ? Math.hypot(l.x - actor.x, l.y - actor.y) : 1e9;
        const hot = dist < rad;
        if (!hot) {
          const minZoom = l.rank === 2 ? 0.15 : l.rank === 1 ? 1.2 : 2.4;
          if (zoom < minZoom) continue;
        }
        const s = this.worldToScreen(l.x, l.y, cam);
        if (s.x < -160 || s.x > w + 160 || s.y < -60 || s.y > h + 60) continue;
        shown.push({ l, s, i, hot });
      }
      if (!shown.length) return;
      shown.sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || b.l.rank - a.l.rank || a.i - b.i);
      const placed = [];
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const { l, s, hot } of shown) {
        let font, padX, hgt, dot, bg, border, txtCol;
        if (hot) {
          if (l.rank === 2) {
            font = '800 15px "Barlow Condensed", "Arial Narrow", sans-serif';
            padX = 9; hgt = 23; dot = 5.5;
          } else if (l.rank === 1) {
            font = '800 12.5px Manrope, "Avenir Next", sans-serif';
            padX = 8; hgt = 20; dot = 5;
          } else {
            font = '700 11.5px Manrope, "Avenir Next", sans-serif';
            padX = 7; hgt = 18; dot = 4.5;
          }
          bg = 'rgba(26, 20, 7, 0.93)';
          border = hexA('#ffc857', 0.88);
          txtCol = '#fff4d8';
        } else if (l.rank === 2) {
          font = '800 14px "Barlow Condensed", "Arial Narrow", sans-serif';
          padX = 7; hgt = 20; dot = 5;
          bg = 'rgba(7,15,17,0.8)'; border = hexA(l.color, 0.4); txtCol = '#f4f1e6';
        } else if (l.rank === 1) {
          font = '700 11px Manrope, "Avenir Next", sans-serif';
          padX = 6; hgt = 17; dot = 4.5;
          bg = 'rgba(7,15,17,0.74)'; border = 'rgba(235,240,230,0.12)'; txtCol = '#dfe8e4';
        } else {
          font = '600 10px Manrope, "Avenir Next", sans-serif';
          padX = 5; hgt = 15; dot = 3.5;
          bg = 'rgba(7,15,17,0.64)'; border = null; txtCol = '#c3d0cb';
        }
        ctx.font = font;
        const text = l.rank === 2 ? l.name.toUpperCase() : l.name;
        const tw = ctx.measureText(text).width;
        const boxW = Math.ceil(padX * 2 + dot + 4 + tw);
        const x = Math.round(s.x - boxW / 2);
        const y = Math.round(s.y - hgt / 2);
        const rect = [x - 3, y - 3, x + boxW + 3, y + hgt + 3];
        let overlap = false;
        for (const p of placed) {
          if (rect[0] < p[2] && rect[2] > p[0] && rect[1] < p[3] && rect[3] > p[1]) { overlap = true; break; }
        }
        if (overlap) continue;
        placed.push(rect);
        ctx.save();
        if (!hot) ctx.globalAlpha = 0.42;
        if (hot) {
          ctx.shadowColor = 'rgba(255, 200, 87, 0.55)';
          ctx.shadowBlur = 10 + pulse * 6;
        }
        rr(ctx, x, y, boxW, hgt, hot ? 6 : l.rank === 2 ? 5 : 4);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.shadowBlur = 0;
        if (border) {
          ctx.strokeStyle = border;
          ctx.lineWidth = hot ? 1.5 : 1;
          ctx.stroke();
        }
        if (hot) {
          ctx.strokeStyle = `rgba(255, 200, 87, ${0.18 + 0.22 * pulse})`;
          ctx.lineWidth = 1.2;
          rr(ctx, x - 4, y - 4, boxW + 8, hgt + 8, 8);
          ctx.stroke();
        }
        const cy = y + hgt / 2;
        ctx.fillStyle = hot ? '#ffc857' : l.color;
        ctx.beginPath();
        ctx.arc(x + padX + dot / 2, cy, dot / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = txtCol;
        ctx.fillText(text, x + padX + dot + 4, cy + (l.rank === 2 ? 0.5 : 0.3));
        ctx.restore();
      }
      ctx.restore();
    }

    drawAreas(ctx, visible) {
      let lastKind = '';
      ctx.fillStyle = '';
      for (const a of this.areas) {
        if (!visible(a)) continue;
        if (a.kind !== lastKind) {
          ctx.fillStyle = AREA_FILL[a.kind] || '#14292b';
          lastKind = a.kind;
        }
        ctx.fill(a.path);
      }
    }

    drawRails(ctx, visible) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'butt';
      for (const r of this.rails) {
        if (!visible(r)) continue;
        ctx.setLineDash([]);
        ctx.globalAlpha = r.active ? 1 : 0.5;
        ctx.strokeStyle = '#0a1315';
        ctx.lineWidth = 2.5;
        ctx.stroke(r.path);
        ctx.strokeStyle = '#4c595c';
        ctx.lineWidth = 0.85;
        ctx.setLineDash([2.0, 2.2]);
        ctx.stroke(r.path);
      }
      ctx.restore();
    }

    drawWaterways(ctx, visible) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([]);
      for (const w of this.waterways) {
        if (!visible(w)) continue;
        const big = w.kind === 'river' || w.kind === 'canal';
        if (big) {
          ctx.strokeStyle = '#0c2029';
          ctx.lineWidth = 4.4;
          ctx.stroke(w.path);
          ctx.strokeStyle = '#23607b';
          ctx.lineWidth = 2.6;
          ctx.stroke(w.path);
        } else {
          ctx.globalAlpha = 0.75;
          ctx.strokeStyle = '#1c4a5d';
          ctx.lineWidth = 0.75;
          ctx.stroke(w.path);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }

    drawRoads(ctx, visible) {
      const vis = this._vis;
      vis.length = 0;
      for (const r of this.roads) {
        if (visible(r)) vis.push(r);
      }
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([]);

      // 1. Casing for every road.
      ctx.strokeStyle = ROAD_CASING;
      for (const r of vis) {
        ctx.lineWidth = C.ROAD_WIDTHS[r.cls] + 2.1;
        ctx.stroke(r.path);
      }
      // 2. Fills, minor roads first so main roads sit on top at junctions.
      for (let cls = 4; cls >= 0; cls--) {
        ctx.strokeStyle = ROAD_FILLS[cls];
        for (const r of vis) {
          if (r.cls !== cls) continue;
          ctx.lineWidth = C.ROAD_WIDTHS[cls];
          ctx.stroke(r.path);
        }
      }
      // 3. Centre markings on main roads.
      const marks = [
        { cls: 2, color: 'rgba(235,234,216,0.34)', width: 0.3, dash: [2.6, 3.4] },
        { cls: 1, color: 'rgba(236,234,220,0.56)', width: 0.4, dash: [3.0, 3.4] },
        { cls: 0, color: 'rgba(240,238,224,0.66)', width: 0.46, dash: [3.2, 3.4] },
      ];
      for (const m of marks) {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = m.width;
        ctx.setLineDash(m.dash);
        for (const r of vis) {
          if (r.cls !== m.cls) continue;
          ctx.stroke(r.path);
        }
      }
      ctx.restore();
    }

    drawAtmosphereTop(ctx, game, env, w, h) {
      const { night, dusk, rain, light } = env;
      if (night > 0.02) {
        ctx.fillStyle = `rgba(5, 12, 26, ${night * 0.26 + 0.04})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (dusk > 0.02) {
        ctx.fillStyle = `rgba(255, 138, 74, ${dusk * 0.05})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (rain > 0.02) {
        ctx.fillStyle = `rgba(100, 130, 150, ${rain * 0.07})`;
        ctx.fillRect(0, 0, w, h);
      }
      if ((env.snow || 0) > 0.02) {
        ctx.fillStyle = `rgba(220, 232, 242, ${env.snow * 0.16})`;
        ctx.fillRect(0, 0, w, h);
      }
      // Slow drifting cloud shadows across the town.
      const t = game.time * 0.012;
      const strength = 0.08 + light * 0.05 + rain * 0.06;
      for (let i = 0; i < 4; i++) {
        const cx = ((hash01(i * 7.13 + 0.4) + t * (0.35 + i * 0.05)) % 1.3 - 0.15) * w;
        const cy = ((hash01(i * 3.31 + 1.2) + t * (0.16 + i * 0.04)) % 1.3 - 0.15) * h;
        const R = Math.min(w, h) * (0.3 + hash01(i * 5.9 + 0.3) * 0.28);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
        g.addColorStop(0, `rgba(6, 12, 18, ${strength})`);
        g.addColorStop(0.6, `rgba(6, 12, 18, ${strength * 0.55})`);
        g.addColorStop(1, 'rgba(6, 12, 18, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      }
    }

    drawLampsTop(ctx, game, view, env) {
      if (!this.lamps || !this.lamps.length) return;
      const lit = clamp(env.night * 0.95 + env.dusk * 0.5 + env.rain * 0.25 + (env.snow || 0) * 0.22, 0, 1);
      if (lit < 0.04) return;
      if (!this._lampGlow) this._makeGlowSprite();
      const zoomOut = 0.6 + lit * 0.45;
      const time = game.time;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 238, 196, ${Math.min(0.95, 0.35 + lit * 0.6)})`;
      ctx.beginPath();
      for (const l of this.lamps) {
        if (l.x < view.x1 - 18 || l.x > view.x2 + 18 || l.y < view.y1 - 18 || l.y > view.y2 + 18) continue;
        const flick = 0.92 + 0.08 * Math.sin(time * 3 + l.phase);
        const R = (10 + lit * 3) * zoomOut * flick;
        ctx.globalAlpha = Math.min(0.85, lit * 0.66 * flick);
        ctx.drawImage(this._lampGlow, l.x - R, l.y - R, R * 2, R * 2);
        ctx.moveTo(l.x + 0.34, l.y);
        ctx.arc(l.x, l.y, 0.34, 0, TAU);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fill();
      ctx.restore();
    }

    drawRainGround(ctx, game, env) {
      if (env.rain < 0.03) return;
      const cam = game.cam || { x: 0, y: 0 };
      const t = game.time;
      ctx.save();
      ctx.strokeStyle = 'rgba(190, 228, 240, 0.7)';
      const gx0 = Math.floor((cam.x - 72) / 11), gx1 = Math.floor((cam.x + 72) / 11);
      const gy0 = Math.floor((cam.y - 72) / 11), gy1 = Math.floor((cam.y + 72) / 11);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const h = hash01(gx * 12.9898 + gy * 78.233);
          if (h > 0.44) continue;
          const rate = 0.7 + hash01(gx * 3.1 + gy * 5.7) * 0.9;
          const life = ((t * rate + hash01(gx * 2.3 + gy * 7.1)) % 1);
          const x = gx * 11 + (hash01(gx * 4.1 + gy * 9.3) - 0.5) * 7;
          const y = gy * 11 + (hash01(gx * 6.7 + gy * 2.9) - 0.5) * 7;
          const R = 0.12 + life * 0.75;
          ctx.globalAlpha = (1 - life) * env.rain * 0.62;
          ctx.lineWidth = 0.06;
          ctx.beginPath();
          ctx.ellipse(x, y, R, R * 0.55, 0, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    drawWeatherTop(ctx, game, time, w, h, env) {
      const rain = env.rain;
      const snow = env.snow || 0;
      const dry = (1 - rain) * (1 - snow * 0.85);
      if (dry > 0.2) {
        ctx.save();
        for (let i = 0; i < 16; i++) {
          const x = (((hash01(i * 7.7) + time * (0.008 + hash01(i * 2.1) * 0.009) * (i % 2 ? 1 : -1)) % 1.2) + 1.2) % 1.2 * w - 0.1 * w;
          const y = (((hash01(i * 4.3) + time * 0.006 * (0.5 + hash01(i * 5.1))) % 1.15) * h) - 0.05 * h + Math.sin(time * 1.3 + i) * 8;
          const sz = 1.4 + hash01(i * 9.3) * 2;
          ctx.globalAlpha = dry * (0.16 + hash01(i * 6.1) * 0.22);
          ctx.fillStyle = i % 3 === 0 ? '#cfb27a' : i % 3 === 1 ? '#8fae7a' : '#d8c9a7';
          ctx.beginPath();
          ctx.ellipse(x, y, sz, sz * 0.55, hash01(i * 8.1) * 3 + time * 0.7, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
      if (snow > 0.02) {
        const n = Math.round(110 + snow * 140);
        ctx.save();
        for (let i = 0; i < n; i++) {
          const z = 0.35 + hash01(i * 3.7) * 0.65;
          const speed = 30 + z * 82;
          const x = (((hash01(i * 8.3) * 1.25 * w + Math.sin(time * 0.8 + i) * 24 + time * 24 * z) % (w + 80)) + (w + 80)) % (w + 80) - 40;
          const y = (((hash01(i * 2.9) * 1.25 * h + time * speed) % (h + 60)) + (h + 60)) % (h + 60) - 30;
          const r = 0.9 + z * 2.4;
          ctx.fillStyle = `rgba(238, 246, 255, ${(0.34 + z * 0.5) * snow})`;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(204, 224, 240, ${snow * 0.05})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      if (rain < 0.02) return;
      const n = Math.round(90 + rain * 120);
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const depth = 0.45 + hash01(i * 2.7) * 0.65;
        const speed = 520 + depth * 760;
        const x = (((hash01(i * 5.7) * 1.25 * w + time * 150 * depth) % (w + 100)) + (w + 100)) % (w + 100) - 50;
        const y = (((hash01(i * 3.9) * 1.25 * h + time * speed) % (h + 80)) + (h + 80)) % (h + 80) - 40;
        const len = 10 + depth * 24;
        ctx.strokeStyle = `rgba(190, 222, 240, ${0.15 + depth * 0.27})`;
        ctx.lineWidth = 0.8 + depth * 0.8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.24, y + len);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(130, 158, 176, ${rain * 0.06})`;
      ctx.fillRect(0, 0, w, h);
      if (rain > 0.45) {
        const bolt = Math.max(0, Math.sin(time * 0.53 + 1.3) * Math.sin(time * 1.37 + 0.4) * Math.sin(time * 0.73 + 2.1));
        if (bolt > 0.82) {
          ctx.fillStyle = `rgba(210, 228, 255, ${Math.min(0.3, (bolt - 0.82) * 2.4 * rain)})`;
          ctx.fillRect(0, 0, w, h);
        }
      }
      ctx.restore();
    }

    drawLampsFPV(ctx, game, env, p) {
      if (!this.lamps || !this.lamps.length) return;
      const lit = clamp(env.night * 0.95 + env.dusk * 0.5 + env.rain * 0.28 + (env.snow || 0) * 0.24, 0, 1);
      if (lit < 0.04) return;
      if (!this._lampGlow) this._makeGlowSprite();
      const { camX, camY, cosH, sinH, focal, cx, horizon, EYE, w, h, tanHalf, NEAR, time } = p;
      const visible = [];
      for (const l of this.lamps) {
        const dx = l.x - camX, dy = l.y - camY;
        const d = dx * cosH + dy * sinH;
        if (d < NEAR * 1.5 || d > 110) continue;
        const r = -dx * sinH + dy * cosH;
        if (Math.abs(r) > d * tanHalf + 8) continue;
        visible.push({ l, r, d });
      }
      if (!visible.length) return;
      visible.sort((a, b) => b.d - a.d);
      ctx.save();
      // Poles and arms.
      ctx.strokeStyle = `rgba(22, 30, 34, ${Math.min(0.88, 0.3 + lit * 0.55)})`;
      for (const { l, r, d } of visible) {
        const sx = cx + (r / d) * focal;
        const pxx = focal / d;
        const poleTop = horizon + ((EYE - 5.4) / d) * focal;
        const ground = horizon + (EYE / d) * focal;
        ctx.lineWidth = Math.max(1.2, Math.min(4.5, 0.09 * pxx));
        const arm = Math.min(30, 0.95 * pxx);
        ctx.beginPath();
        ctx.moveTo(sx, ground);
        ctx.lineTo(sx, poleTop);
        ctx.lineTo(sx + arm, poleTop + 1);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const { l, r, d } of visible) {
        const sx = cx + (r / d) * focal;
        const pxx = focal / d;
        const poleTop = horizon + ((EYE - 5.4) / d) * focal;
        const ground = horizon + (EYE / d) * focal;
        const flick = 0.92 + 0.08 * Math.sin(time * 3 + l.phase);
        const R = clamp(6.5 * pxx, 5, 260) * flick;
        ctx.globalAlpha = Math.min(0.85, lit * 0.72 * flick);
        ctx.drawImage(this._lampGlow, sx - R, poleTop - R, R * 2, R * 2);
        const Rg = clamp(8.5 * pxx, 8, 420);
        ctx.globalAlpha = Math.min(0.4, lit * 0.26);
        ctx.drawImage(this._lampGlow, sx - Rg, ground - Rg * 0.34, Rg * 2, Rg * 0.68);
        ctx.globalAlpha = 1;
        ctx.fillStyle = `rgba(255, 238, 196, ${0.65 + 0.3 * flick})`;
        ctx.beginPath();
        ctx.arc(sx + Math.min(30, 0.95 * pxx), poleTop + 1, Math.max(1.2, Math.min(4.5, 0.1 * pxx)), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    drawRainFPV(ctx, w, h, time, env, dogMode) {
      const rain = env.rain;
      const n = Math.round(120 + rain * 110);
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const z = 0.25 + hash01(i * 4.7);
        const speed = 900 + z * 1400;
        const x = (((hash01(i * 7.3) * 1.3 * w + time * 160 + Math.sin(time * 0.7 + i) * 20) % (w + 120)) + (w + 120)) % (w + 120) - 60;
        const y = (((hash01(i * 2.9) * 1.3 * h + time * speed) % (h + 160)) + (h + 160)) % (h + 160) - 80;
        const len = 14 + z * 46;
        ctx.strokeStyle = `rgba(190, 220, 238, ${0.11 + z * 0.22})`;
        ctx.lineWidth = 0.7 + z * 1.3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.2, y + len);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(110, 140, 160, ${rain * 0.07})`;
      ctx.fillRect(0, 0, w, h);
      if (rain > 0.45) {
        const bolt = Math.max(0, Math.sin(time * 0.53 + 1.3) * Math.sin(time * 1.37 + 0.4) * Math.sin(time * 0.73 + 2.1));
        if (bolt > 0.82) {
          ctx.fillStyle = `rgba(210, 228, 255, ${Math.min(0.32, (bolt - 0.82) * 2.6 * rain)})`;
          ctx.fillRect(0, 0, w, h);
        }
      }
      ctx.restore();
    }

    drawImpactsTop(ctx, game, rot) {
      const imp = game.impacts;
      if (!imp || !imp.length) return;
      const upX = -Math.sin(rot || 0), upY = -Math.cos(rot || 0);
      ctx.save();
      for (const im of imp) {
        const ox = im.x + upX * im.z * EXTRUDE;
        const oy = im.y + upY * im.z * EXTRUDE;
        const seed = im.seed || 1;
        if (im.kind === 'rpg') {
          const R = 1.35;
          const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, R * 2.2);
          g.addColorStop(0, 'rgba(8, 8, 8, 0.92)');
          g.addColorStop(0.45, 'rgba(24, 19, 15, 0.72)');
          g.addColorStop(1, 'rgba(10, 10, 10, 0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(ox, oy, R * 2.2, 0, TAU); ctx.fill();
          ctx.fillStyle = '#0a0c0d';
          ctx.strokeStyle = 'rgba(190, 160, 120, 0.35)';
          ctx.lineWidth = 0.08;
          ctx.beginPath();
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * TAU, rr = R * (0.62 + hash01(seed + k * 1.7) * 0.55);
            const px = ox + Math.cos(a) * rr, py = oy + Math.sin(a) * rr * 0.9;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = 'rgba(10, 12, 12, 0.7)';
          ctx.lineWidth = 0.07;
          ctx.beginPath();
          for (let k = 0; k < 9; k++) {
            const a = hash01(seed * 3.1 + k * 4.3) * TAU;
            const r0 = R * 1.1, r1 = R * (1.6 + hash01(seed + k) * 1.6);
            ctx.moveTo(ox + Math.cos(a) * r0, oy + Math.sin(a) * r0);
            ctx.lineTo(ox + Math.cos(a + 0.15) * r1, oy + Math.sin(a + 0.15) * r1);
          }
          ctx.stroke();
        } else {
          const R = im.kind === 'bullet' ? 0.42 : 0.22;
          ctx.fillStyle = im.kind === 'bullet' ? 'rgba(6, 8, 9, 0.95)' : 'rgba(12, 16, 16, 0.55)';
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * TAU + seed;
            const rr = R * (0.7 + hash01(seed + k * 2.7) * 0.65);
            const px = ox + Math.cos(a) * rr, py = oy + Math.sin(a) * rr;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(214, 202, 178, 0.5)';
          ctx.lineWidth = 0.08;
          ctx.beginPath(); ctx.arc(ox, oy, R * 1.1, 0, TAU); ctx.stroke();
          if (im.kind === 'bullet') {
            ctx.strokeStyle = 'rgba(8, 10, 11, 0.75)';
            ctx.lineWidth = 0.06;
            ctx.beginPath();
            for (let k = 0; k < 5; k++) {
              const a = hash01(seed * 1.7 + k * 5.1) * TAU;
              ctx.moveTo(ox + Math.cos(a) * R * 1.0, oy + Math.sin(a) * R * 1.0);
              ctx.lineTo(ox + Math.cos(a + 0.18) * R * 2.2, oy + Math.sin(a + 0.18) * R * 2.2);
            }
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    drawImpactsFPV(ctx, game, p) {
      const imp = game.impacts;
      if (!imp || !imp.length) return;
      const { sxs, sys, focal, camX, camY, cosH, sinH, NEAR, w } = p;
      ctx.save();
      for (const im of imp) {
        const dx = im.x - camX, dy = im.y - camY;
        const fwd = dx * cosH + dy * sinH;
        if (fwd < NEAR + 0.3 || fwd > 95) continue;
        const r = -dx * sinH + dy * cosH;
        if (Math.abs(r) > fwd * 1.45 + 4) continue;
        const sx = sxs(r, fwd), sy = sys(im.z, fwd);
        if (sx < -40 || sx > w + 40) continue;
        const scale = focal / fwd;
        const R = clamp((im.kind === 'rpg' ? 1.4 : 0.22) * scale, 1.4, 190);
        const seed = im.seed || 1;
        ctx.globalAlpha = clamp(1 - (fwd - 60) / 35, 0.15, 1);
        ctx.fillStyle = 'rgba(8, 10, 11, 0.88)';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU + seed;
          const rr = R * (0.7 + hash01(seed + k * 2.3) * 0.5);
          const px = sx + Math.cos(a) * rr, py = sy + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(200, 190, 170, 0.45)';
        ctx.lineWidth = Math.max(1, R * 0.12);
        ctx.beginPath(); ctx.arc(sx, sy, R * 1.1, 0, TAU); ctx.stroke();
        if (im.kind !== 'rpg' && R > 2.2) {
          ctx.strokeStyle = 'rgba(10, 12, 12, 0.7)';
          ctx.lineWidth = Math.max(0.8, R * 0.09);
          ctx.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = hash01(seed * 1.7 + k * 5.1) * TAU;
            ctx.moveTo(sx + Math.cos(a) * R * 1.0, sy + Math.sin(a) * R * 1.0);
            ctx.lineTo(sx + Math.cos(a + 0.16) * R * 2.1, sy + Math.sin(a + 0.16) * R * 2.1);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    drawTracersTop(ctx, game) {
      const tr = game.tracers;
      if (!tr || !tr.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (const t of tr) {
        const age = (game.time - t.t) / (t.life || 0.07);
        if (age < 0 || age > 1) continue;
        ctx.globalAlpha = (1 - age) * 0.85;
        ctx.strokeStyle = t.color || '#ffe6a0';
        ctx.lineWidth = t.width || 0.12;
        ctx.beginPath();
        ctx.moveTo(t.x1 + (t.x2 - t.x1) * age * 0.6, t.y1 + (t.y2 - t.y1) * age * 0.6);
        ctx.lineTo(t.x2, t.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawCrosshair(ctx, game, fpv) {
      const w = this.w, h = this.h;
      const x = fpv ? w / 2 : (game.mouse && game.mouse.has ? game.mouse.x : w / 2);
      const y = fpv ? h / 2 : (game.mouse && game.mouse.has ? game.mouse.y : h / 2);
      ctx.save();
      ctx.translate(Math.round(x) + 0.5, Math.round(y) + 0.5);
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const g = 4, l = 10;
      ctx.moveTo(-l, 0); ctx.lineTo(-g, 0);
      ctx.moveTo(g, 0); ctx.lineTo(l, 0);
      ctx.moveTo(0, -l); ctx.lineTo(0, -g);
      ctx.moveTo(0, g); ctx.lineTo(0, l);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 200, 87, 0.95)';
      ctx.beginPath(); ctx.arc(0, 0, 1.5, 0, TAU); ctx.fill();
      ctx.restore();
    }

    drawSnowFPV(ctx, w, h, time, snow) {
      const n = Math.round(120 + snow * 150);
      ctx.save();
      for (let i = 0; i < n; i++) {
        const z = 0.2 + hash01(i * 4.3) * 0.8;
        const speed = 55 + z * 160;
        const x = (((hash01(i * 7.1) * 1.25 * w + Math.sin(time * 0.7 + i * 1.3) * (14 + z * 22) + time * 30 * z) % (w + 100)) + (w + 100)) % (w + 100) - 50;
        const y = (((hash01(i * 2.3) * 1.25 * h + time * speed) % (h + 100)) + (h + 100)) % (h + 100) - 50;
        const r = 0.8 + z * 3.2;
        ctx.fillStyle = `rgba(240, 247, 255, ${(0.28 + z * 0.55) * snow})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = `rgba(205, 224, 238, ${snow * 0.055})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    drawHumanFPV(ctx, game, w, h) {
      const hum = game.human;
      if (!hum) return;
      const wIdx = hum.weapon || 0;
      const kick = Math.min(1, hum.kick || 0);
      const moving = hum.speed > 0.3 ? 1 : 0;
      const swayX = Math.sin(hum.anim * 3.2) * (moving ? 9 : 2);
      const swayY = Math.cos(hum.anim * 6.4) * (moving ? 6 : 2);
      ctx.save();
      const bx = w * 0.66 + swayX, by = h * 0.74 + swayY + kick * 16;
      if (wIdx === 3) {
        ctx.save();
        ctx.translate(bx + 10, by + 26);
        ctx.rotate(-0.42);
        ctx.fillStyle = '#222c2a';
        ctx.strokeStyle = 'rgba(6, 10, 10, 0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-40, -22, 340, 40, 14); else ctx.rect(-40, -22, 340, 40);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#8f5a2d';
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-40, -22, 60, 40, 12); else ctx.rect(-40, -22, 60, 40); ctx.fill();
        ctx.fillStyle = '#c4422e';
        ctx.beginPath(); ctx.moveTo(300, -22); ctx.lineTo(350, -6); ctx.lineTo(300, 18); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        const cfg = [
          { len: 150, wid: 26, stock: 22, mag: 0 },
          { len: 300, wid: 20, stock: 74, mag: 0, scope: true },
          { len: 270, wid: 30, stock: 52, mag: 44 },
        ][wIdx] || { len: 150, wid: 26, stock: 22, mag: 0 };
        ctx.save();
        ctx.translate(bx + 30, by + 36);
        ctx.rotate(-0.34);
        ctx.fillStyle = '#1a2226';
        ctx.strokeStyle = 'rgba(6, 10, 10, 0.95)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-cfg.stock, -cfg.wid * 0.5, cfg.len, cfg.wid, 7); else ctx.rect(-cfg.stock, -cfg.wid * 0.5, cfg.len, cfg.wid);
        ctx.fill(); ctx.stroke();
        if (cfg.mag) {
          ctx.fillStyle = '#232d31';
          ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(46, cfg.wid * 0.5 - 4, 34, cfg.mag, 5); else ctx.rect(46, cfg.wid * 0.5 - 4, 34, cfg.mag); ctx.fill();
        }
        if (cfg.scope) {
          ctx.fillStyle = '#10171b';
          ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(10, -cfg.wid * 0.5 - 13, 96, 13, 4); else ctx.rect(10, -cfg.wid * 0.5 - 13, 96, 13); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(190, 210, 214, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-cfg.stock + 26, -cfg.wid * 0.28); ctx.lineTo(cfg.len + 8, -cfg.wid * 0.28); ctx.stroke();
        if (hum.muzzle > 0) {
          const mx = cfg.len + 26;
          ctx.globalCompositeOperation = 'lighter';
          const fg = ctx.createRadialGradient(mx, 0, 0, mx, 0, 150);
          fg.addColorStop(0, 'rgba(255, 246, 200, 0.98)');
          fg.addColorStop(0.25, 'rgba(255, 196, 92, 0.8)');
          fg.addColorStop(1, 'rgba(255, 140, 50, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath(); ctx.arc(mx, 0, 150, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255, 228, 150, 0.95)';
          ctx.beginPath();
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * TAU, rr = k % 2 === 0 ? 60 : 18;
            const px = mx + Math.cos(a) * rr, py = Math.sin(a) * rr;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }
      this.drawCrosshair(ctx, game, true);
      ctx.restore();
    }

    drawHomePin(ctx, game) {
      const h = game.home;
      if (!h) return;
      const pulse = 0.5 + 0.5 * Math.sin(game.time * 3.4);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = `rgba(255, 200, 87, ${0.14 + 0.12 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, 0, 2.1 + pulse * 0.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 200, 87, ${0.45 + 0.3 * pulse})`;
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, 2.2 + pulse * 0.3, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = 'rgba(10, 16, 18, 0.9)';
      ctx.lineWidth = 0.16;
      ctx.beginPath();
      ctx.moveTo(0, -1.15);
      ctx.lineTo(1.0, -0.22);
      ctx.lineTo(-1.0, -0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.rect(-0.68, -0.22, 1.36, 1.0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(20, 16, 8, 0.85)';
      ctx.fillRect(-0.16, 0.28, 0.32, 0.5);
      ctx.restore();
    }

    drawHomeGround(ctx, view) {
      const home = W.home;
      if (!home) return;
      if (home.plot[0][0] > view.x2 || home.plot[2][0] < view.x1 || home.plot[0][1] > view.y2 || home.plot[2][1] < view.y1) return;
      const fillPoly = (poly, fill, stroke) => {
        ctx.beginPath();
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.16; ctx.stroke(); }
      };
      ctx.save();
      ctx.lineJoin = 'round';
      fillPoly(home.plot, '#17342a', 'rgba(6, 16, 16, 0.5)');
      fillPoly(home.lane, '#333e40', 'rgba(7, 14, 16, 0.55)');
      fillPoly(home.conn, '#3c4749');
      fillPoly(home.yard, '#454f51', 'rgba(7, 14, 16, 0.5)');
      // Paver seams across the yard.
      ctx.strokeStyle = 'rgba(8, 16, 18, 0.2)';
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      for (let x = 304.2; x < 309.9; x += 1.6) { ctx.moveTo(x, 788.8); ctx.lineTo(x, 806.0); }
      for (let y = 790.6; y < 806.0; y += 1.8) { ctx.moveTo(302.6, y); ctx.lineTo(309.9, y); }
      ctx.stroke();
      // Fences and the south hedge.
      ctx.lineCap = 'butt';
      for (const f of home.fences) {
        if (f.kind === 'hedge') {
          ctx.strokeStyle = '#163a28';
          ctx.lineWidth = 1.05;
          ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
          ctx.strokeStyle = 'rgba(55, 114, 72, 0.55)';
          ctx.lineWidth = 0.42;
          ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
        } else {
          ctx.strokeStyle = '#5b4a38';
          ctx.lineWidth = 0.28;
          ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
          ctx.fillStyle = '#6d5a44';
          const len = Math.hypot(f.x2 - f.x1, f.y2 - f.y1);
          const n = Math.max(1, Math.round(len / 2.2));
          for (let k = 0; k <= n; k++) {
            const t = k / n;
            ctx.beginPath();
            ctx.arc(f.x1 + (f.x2 - f.x1) * t, f.y1 + (f.y2 - f.y1) * t, 0.22, 0, TAU);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    drawHomeTrees(ctx, view, zoom) {
      const home = W.home;
      if (!home) return;
      if (home.plot[0][0] - 10 > view.x2 || home.plot[2][0] + 10 < view.x1 || home.plot[0][1] - 10 > view.y2 || home.plot[2][1] + 10 < view.y1) return;
      ctx.save();
      for (const t of home.trees) {
        const r = t.r;
        if (t.x + r < view.x1 || t.x - r > view.x2 || t.y + r < view.y1 || t.y - r > view.y2) continue;
        ctx.fillStyle = 'rgba(3, 8, 10, 0.38)';
        ctx.beginPath();
        ctx.ellipse(t.x + r * 0.42, t.y + r * 0.46, r * 1.05, r * 0.8, 0, 0, TAU);
        ctx.fill();
        const lift = r * 0.55;
        ctx.fillStyle = '#163a29';
        ctx.beginPath();
        ctx.arc(t.x, t.y - lift * 0.2, r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#1f4e35';
        ctx.beginPath();
        ctx.arc(t.x - r * 0.22, t.y - lift * 0.5, r * 0.68, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(48, 102, 64, 0.75)';
        ctx.beginPath();
        ctx.arc(t.x - r * 0.36, t.y - lift * 0.72, r * 0.34, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(5, 12, 12, 0.5)';
        ctx.lineWidth = Math.max(0.12, 0.3 / zoom);
        ctx.beginPath();
        ctx.arc(t.x, t.y - lift * 0.2, r, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawBuildings(ctx, visible, rot, zoom) {
      const vis = this._visB || (this._visB = []);
      vis.length = 0;
      for (const b of this.buildings) {
        if (visible(b)) vis.push(b);
      }
      if (!vis.length) return;
      const sinR = Math.sin(rot || 0), cosR = Math.cos(rot || 0);
      // Screen axes expressed in world coordinates, so the oblique extrusion
      // stays upright on screen even while the map rotates.
      const downX = sinR, downY = cosR;
      const rightX = cosR, rightY = -sinR;
      const upX = -downX, upY = -downY;
      const flatMode = zoom < 0.5;
      const detail = zoom >= 1.35;
      const windows = zoom >= 2.4;
      const roofLineW = Math.max(0.22, 0.65 / zoom);
      const shadowW = Math.max(0.6, 1.1 / zoom);

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.setLineDash([]);

      if (flatMode) {
        // Whole-town view: merged paths per roof colour keep the city cheap.
        ctx.fillStyle = 'rgba(3, 8, 10, 0.42)';
        ctx.fill(this._townShadow);
        for (const g of this._townGroups) {
          ctx.fillStyle = shadeCss(g.color, 0.82);
          ctx.fill(g.path);
        }
        ctx.strokeStyle = 'rgba(7, 15, 18, 0.62)';
        ctx.lineWidth = Math.max(0.18, 0.45 / zoom);
        ctx.stroke(this._townOutline);
        ctx.restore();
        return;
      }

      // Ground shadows first, cast down-right and lengthened by height.
      for (const b of vis) {
        const h = b.height;
        const sx = downX * h * 0.30 + rightX * h * 0.16;
        const sy = downY * h * 0.30 + rightY * h * 0.16;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.fillStyle = 'rgba(3, 8, 10, 0.40)';
        ctx.fill(b.path);
        ctx.restore();
      }

      // Painter's order: buildings further up the screen first.
      vis.sort((a, b) => (a.cx * sinR + a.cy * cosR) - (b.cx * sinR + b.cy * cosR));
      const roofLine = `rgba(6, 14, 18, 0.7)`;

      for (const b of vis) {
        const h = b.height;
        const ex = upX * h * EXTRUDE;
        const ey = upY * h * EXTRUDE;
        const pts = b.pts, n = b.vcount;
        const wc = b.wallRgb;
        const canWindows = windows && b.kind !== 2 && (h >= 4.2 || b.custom) && b.area >= 32;

        // Visible facade quads (those facing the viewer/bottom of the screen).
        for (let i = 0; i < n; i += 2) {
          const j = (i + 2) % n;
          const x1 = pts[i], y1 = pts[i + 1], x2 = pts[j], y2 = pts[j + 1];
          const dx = x2 - x1, dy = y2 - y1;
          const len = Math.hypot(dx, dy);
          if (len < 0.12) continue;
          const nx = (dy / len) * b.orient, ny = (-dx / len) * b.orient;
          const facing = nx * downX + ny * downY;
          if (facing <= 0.001) continue;
          const side = nx * rightX + ny * rightY;
          const shade = clamp((0.66 + facing * 0.10 - side * 0.20) * b.wallShade, 0.36, 1.14);
          ctx.fillStyle = `rgb(${Math.round(wc[0] * shade)},${Math.round(wc[1] * shade)},${Math.round(wc[2] * shade)})`;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x2 + ex, y2 + ey);
          ctx.lineTo(x1 + ex, y1 + ey);
          ctx.closePath();
          ctx.fill();

          if (!canWindows || len < 2.6) continue;
          // Windows laid out on the facade parallelogram: u along the wall,
          // r up the wall from ground (0) to roof (1).
          const margin = Math.min(1.15, len * 0.16);
          const usable = len - margin * 2;
          if (usable < 1.1) continue;
          const spacing = b.kind === 0 ? 2.25 : b.kind === 1 ? 2.45 : b.kind === 3 ? 2.9 : 2.75;
          const cols = Math.min(9, Math.max(1, Math.floor(usable / spacing)));
          const slot = usable / cols;
          const wwHalf = Math.min(slot * 0.30, b.kind === 3 ? 0.85 : 0.58) / len;
          const safeX1 = x1 + ex * 0.06, safeY1 = y1 + ey * 0.06;
          const ewx = ex * 0.88, ewy = ey * 0.88;
          const floors = clamp(Math.round((h - 0.5) / 2.85), 1, 6);
          for (let f = 0; f < floors; f++) {
            const r0 = (f + 0.30) / floors;
            const r1 = (f + 0.72) / floors;
            for (let c = 0; c < cols; c++) {
              const u = (margin + (c + 0.5) * slot) / len;
              const du = wwHalf;
              const hv = hash01(b.id * 3.17 + i * 1.93 + c * 7.31 + f * 5.57);
              if (hv < 0.12) continue; // occasional blank wall bay
              const lit = hv < b.litProb;
              const ax = x1 + (x2 - x1) * (u - du), ay = y1 + (y2 - y1) * (u - du);
              const bx = x1 + (x2 - x1) * (u + du), by = y1 + (y2 - y1) * (u + du);
              // Rect corners in world space (base at r=0, roof at r=1).
              const k0 = r0, k1 = r1;
              ctx.fillStyle = lit
                ? (hv < b.litProb * 0.35 ? '#ffd489' : '#f4c270')
                : (shade > 0.85 ? '#142a34' : '#0f222b');
              ctx.beginPath();
              ctx.moveTo(safeX1 + (ax - x1) + ewx * k0, safeY1 + (ay - y1) + ewy * k0);
              ctx.lineTo(safeX1 + (bx - x1) + ewx * k0, safeY1 + (by - y1) + ewy * k0);
              ctx.lineTo(safeX1 + (bx - x1) + ewx * k1, safeY1 + (by - y1) + ewy * k1);
              ctx.lineTo(safeX1 + (ax - x1) + ewx * k1, safeY1 + (ay - y1) + ewy * k1);
              ctx.closePath();
              ctx.fill();
            }
          }
        }

        // Roof, lifted by the extrusion offset.
        ctx.save();
        ctx.translate(ex, ey);
        const rc = b.roofRgb;
        if (b.pitched && detail) {
          ctx.fillStyle = b.roofC;
          ctx.fill(b.path);
          ctx.save();
          ctx.clip(b.path);
          const L = b.radius * 1.35;
          const rx = b.ridgeX, ry = b.ridgeY, px = -ry, py = rx;
          // Lit slope.
          ctx.fillStyle = `rgb(${Math.min(255, Math.round(rc[0] * 1.16))},${Math.min(255, Math.round(rc[1] * 1.16))},${Math.min(255, Math.round(rc[2] * 1.16))})`;
          ctx.beginPath();
          ctx.moveTo(b.cx - rx * L, b.cy - ry * L);
          ctx.lineTo(b.cx + rx * L, b.cy + ry * L);
          ctx.lineTo(b.cx + rx * L + px * L, b.cy + ry * L + py * L);
          ctx.lineTo(b.cx - rx * L + px * L, b.cy - ry * L + py * L);
          ctx.closePath();
          ctx.fill();
          // Shaded slope.
          ctx.fillStyle = `rgb(${Math.round(rc[0] * 0.82)},${Math.round(rc[1] * 0.82)},${Math.round(rc[2] * 0.82)})`;
          ctx.beginPath();
          ctx.moveTo(b.cx - rx * L, b.cy - ry * L);
          ctx.lineTo(b.cx + rx * L, b.cy + ry * L);
          ctx.lineTo(b.cx + rx * L - px * L, b.cy + ry * L - py * L);
          ctx.lineTo(b.cx - rx * L - px * L, b.cy - ry * L - py * L);
          ctx.closePath();
          ctx.fill();
          // Ridge highlight.
          ctx.strokeStyle = 'rgba(255, 240, 220, 0.18)';
          ctx.lineWidth = Math.max(0.14, 0.3 / zoom);
          ctx.beginPath();
          ctx.moveTo(b.cx - rx * L, b.cy - ry * L);
          ctx.lineTo(b.cx + rx * L, b.cy + ry * L);
          ctx.stroke();
          // Roof windows on the hero home.
          if (b.style && b.style.skylights) {
            for (const sk of b.style.skylights) {
              ctx.save();
              ctx.translate(sk[0], sk[1]);
              ctx.rotate(Math.atan2(ry, rx));
              ctx.fillStyle = 'rgba(198, 214, 212, 0.92)';
              ctx.fillRect(-0.42, -0.6, 0.84, 1.2);
              ctx.strokeStyle = 'rgba(8, 14, 16, 0.55)';
              ctx.lineWidth = Math.max(0.06, 0.13 / zoom);
              ctx.strokeRect(-0.42, -0.6, 0.84, 1.2);
              ctx.restore();
            }
          }
          // Small chimney tucked near the ridge on houses.
          if (b.kind === 0 && b.area > 34) {
            const t = (b.h1 - 0.5) * b.radius * 0.7;
            const side = (b.h2 - 0.5) * b.radius * 0.42;
            const chx = b.cx + rx * t + px * side;
            const chy = b.cy + ry * t + py * side;
            const cs = 0.34 + b.h2 * 0.22;
            ctx.translate(chx, chy);
            ctx.rotate(Math.atan2(ry, rx));
            ctx.fillStyle = 'rgba(2, 6, 8, 0.34)';
            ctx.fillRect(-cs * 0.8 + 0.28, -cs * 0.7 + 0.36, cs * 1.9, cs * 1.5);
            ctx.fillStyle = b.h1 > 0.55 ? '#6d5a4d' : '#75675f';
            ctx.fillRect(-cs, -cs, cs * 2, cs * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.fillRect(-cs, -cs, cs * 2, cs * 0.5);
            ctx.strokeStyle = 'rgba(5, 10, 12, 0.55)';
            ctx.lineWidth = Math.max(0.08, 0.16 / zoom);
            ctx.strokeRect(-cs, -cs, cs * 2, cs * 2);
          }
          ctx.restore();
        } else {
          ctx.fillStyle = b.roofC;
          ctx.fill(b.path);
          if (detail && !b.pitched && b.area > 48) {
            // Flat roofs: subtle parapet edge, seams and rooftop plant boxes.
            ctx.save();
            ctx.clip(b.path);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.lineWidth = Math.max(0.35, 1.1 / zoom);
            ctx.stroke(b.path);
            const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
            if (b.area > 340) {
              ctx.strokeStyle = 'rgba(4, 10, 12, 0.16)';
              ctx.lineWidth = Math.max(0.12, 0.28 / zoom);
              ctx.beginPath();
              for (let k = 1; k <= 2; k++) {
                const fx = b.minX + bw * (k / 3);
                ctx.moveTo(fx, b.minY);
                ctx.lineTo(fx, b.maxY);
              }
              ctx.stroke();
            }
            const units = b.area > 520 ? 3 : b.area > 180 ? 2 : 1;
            for (let k = 0; k < units; k++) {
              const ax = hash01(b.id * 5.13 + k * 9.7);
              const ay = hash01(b.id * 8.31 + k * 4.3);
              const sz = 0.75 + hash01(b.id * 2.7 + k * 6.1) * 1.15;
              const ux = b.minX + bw * (0.22 + 0.56 * ax);
              const uy = b.minY + bh * (0.22 + 0.56 * ay);
              ctx.fillStyle = 'rgba(2, 6, 8, 0.36)';
              ctx.fillRect(ux - sz + 0.34, uy - sz + 0.44, sz * 2, sz * 2);
              const tone = 0.72 + hash01(b.id * 1.9 + k * 3.3) * 0.34;
              ctx.fillStyle = shadeCss(b.roofC, tone + 0.28);
              ctx.fillRect(ux - sz, uy - sz, sz * 2, sz * 2);
              ctx.fillStyle = shadeCss(b.roofC, tone + 0.5);
              ctx.fillRect(ux - sz, uy - sz, sz * 2, sz * 0.7);
              ctx.strokeStyle = 'rgba(5, 10, 12, 0.5)';
              ctx.lineWidth = Math.max(0.07, 0.14 / zoom);
              ctx.strokeRect(ux - sz, uy - sz, sz * 2, sz * 2);
            }
            ctx.restore();
          }
        }
        ctx.strokeStyle = roofLine;
        ctx.lineWidth = roofLineW;
        ctx.stroke(b.path);
        ctx.restore();
      }
      ctx.restore();
    }

    drawLabels(ctx, view, zoom, camRot, game) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const dogOn = game && game.actor === 'dog' && !!game.dog;
      const actor = game ? (dogOn ? game.dog : game.car) : null;
      const near = actor ? W.nearestRoad(actor.x, actor.y, 1) : null;
      const onRoad = near && near.d <= Math.max(12, C.ROAD_WIDTHS[near.cls] / 2 + 6);
      const curRoad = onRoad ? near.name : '';
      const time = game ? game.time : 0;
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);
      for (const l of this.labels) {
        if (l.x < view.x1 - 100 || l.x > view.x2 + 100 || l.y < view.y1 - 40 || l.y > view.y2 + 40) continue;
        const minor = l.cls >= 3;
        const dist = actor ? Math.hypot(l.x - actor.x, l.y - actor.y) : 1e9;
        const sameRoad = !!curRoad && l.name === curRoad;
        const hot = sameRoad || dist < 46;
        if (!hot && minor && zoom < 2.3) continue;
        if (!hot && /^Rondo\b/i.test(l.name) && l.cls >= 2 && zoom < 2.2) continue;
        if (hot && zoom < 0.25) continue;
        const baseSize = l.cls <= 1 ? 11.2 : l.cls === 2 ? 10.2 : 9.4;
        const size = hot ? baseSize + (sameRoad ? 2.4 : 1.5) : baseSize;
        const weight = l.cls <= 2 || hot ? 800 : 700;
        const fill = hot
          ? (sameRoad ? '#ffe4a4' : '#f6eedb')
          : l.cls <= 1 ? 'rgba(233,220,188,0.42)' : l.cls === 2 ? 'rgba(196,208,200,0.34)' : 'rgba(154,173,168,0.3)';
        const text = l.cls <= 2 ? l.name.toUpperCase() : l.name;
        let a = l.ang + camRot;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        if (a > Math.PI / 2) a -= Math.PI;
        else if (a < -Math.PI / 2) a += Math.PI;
        ctx.save();
        ctx.translate(l.x, l.y);
        ctx.rotate(a - camRot);
        ctx.scale(1 / zoom, 1 / zoom);
        ctx.font = `${weight} ${size}px Manrope, "Avenir Next", sans-serif`;
        if (hot) {
          const tw = ctx.measureText(text).width;
          ctx.save();
          ctx.shadowColor = 'rgba(255, 200, 87, 0.5)';
          ctx.shadowBlur = sameRoad ? 10 + pulse * 6 : 6;
          rr(ctx, -tw / 2 - 8, -10.5, tw + 16, 21, 5.5);
          ctx.fillStyle = 'rgba(10, 16, 18, 0.86)';
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = sameRoad ? hexA('#ffc857', 0.85) : `rgba(255, 214, 140, ${0.35 + 0.25 * pulse})`;
          ctx.lineWidth = sameRoad ? 1.4 : 1;
          ctx.stroke();
          ctx.restore();
          // little leading marker
          ctx.fillStyle = sameRoad ? '#ffc857' : '#ffe0a3';
          ctx.beginPath();
          ctx.moveTo(-tw / 2 - 16, 0);
          ctx.lineTo(-tw / 2 - 9, -4);
          ctx.lineTo(-tw / 2 - 9, 4);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = fill;
          ctx.fillText(text, 0, 0, 190);
        } else {
          ctx.strokeStyle = 'rgba(7, 15, 17, 0.75)';
          ctx.lineWidth = 2.8;
          ctx.strokeText(text, 0, 0, 190);
          ctx.fillStyle = fill;
          ctx.fillText(text, 0, 0, 190);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    drawRefs(ctx, view, zoom, camRot) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const r of this.refLabels) {
        if (r.x < view.x1 || r.x > view.x2 || r.y < view.y1 || r.y > view.y2) continue;
        const major = r.ref !== '844';
        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.rotate(-camRot);
        ctx.scale(1 / zoom, 1 / zoom);
        const w = r.ref.length > 2 ? 29 : 24;
        ctx.fillStyle = major ? '#bf3c36' : '#e2ab3c';
        ctx.strokeStyle = 'rgba(5, 11, 13, 0.8)';
        ctx.lineWidth = 1.4;
        rr(ctx, -w / 2, -8, w, 16, 3.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = major ? '#fff4e8' : '#191710';
        ctx.font = '700 11.5px "Barlow Condensed", "Arial Narrow", sans-serif';
        ctx.fillText(r.ref, 0, 0.8);
        ctx.restore();
      }
      ctx.restore();
    }

    drawSkids(ctx, game, time) {
      const skids = game.skids;
      if (!skids || !skids.length) return;
      // Five age buckets for cheap fading strokes.
      for (let bucket = 0; bucket < 5; bucket++) {
        ctx.beginPath();
        let any = false;
        for (const s of skids) {
          const age = time - s[4];
          if (age < 0 || age > 22) continue;
          const b = Math.min(4, Math.floor((age / 22) * 5));
          if (b !== bucket) continue;
          ctx.moveTo(s[0], s[1]);
          ctx.lineTo(s[2], s[3]);
          any = true;
        }
        if (!any) continue;
        ctx.strokeStyle = `rgba(4, 8, 10, ${0.46 - bucket * 0.085})`;
        ctx.lineWidth = 0.27;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    drawBursts(ctx, game, time) {
      const bursts = game.bursts;
      if (!bursts || !bursts.length) return;
      ctx.save();
      for (const b of bursts) {
        const age = time - b.t;
        if (age < 0 || age > 0.8) continue;
        const k = age / 0.8;
        const r = 4 + k * 20;
        ctx.strokeStyle = hexA(b.color, (1 - k) * 0.75);
        ctx.lineWidth = 0.65 * (1 - k * 0.5);
        ctx.beginPath();
        ctx.arc(b.x, b.y, r, 0, TAU);
        ctx.stroke();
        if (k < 0.45) {
          ctx.fillStyle = hexA(b.color, (1 - k * 1.5) * 0.12);
          ctx.beginPath();
          ctx.arc(b.x, b.y, 10 + k * 12, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawHeadlights(ctx, car) {
      const h = car.h;
      const c = Math.cos(h), s = Math.sin(h);
      const rx = -s, ry = c;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Soft glow at the nose.
      const nx = car.x + c * 2.1, ny = car.y + s * 2.1;
      const glow = ctx.createRadialGradient(nx, ny, 0, nx, ny, 11);
      glow.addColorStop(0, 'rgba(255, 224, 155, 0.22)');
      glow.addColorStop(1, 'rgba(255, 224, 155, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(nx, ny, 11, 0, TAU);
      ctx.fill();
      const L = 27;
      for (const side of [-1, 1]) {
        const ox = car.x + c * 2.05 + rx * 0.66 * side;
        const oy = car.y + s * 2.05 + ry * 0.66 * side;
        for (const [half, alpha] of [[0.42, 0.075], [0.25, 0.085]]) {
          const ang = h + side * 0.025;
          const p1x = ox + Math.cos(ang - half) * L, p1y = oy + Math.sin(ang - half) * L;
          const p2x = ox + Math.cos(ang + half) * L, p2y = oy + Math.sin(ang + half) * L;
          const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(ang) * L, oy + Math.sin(ang) * L);
          g.addColorStop(0, `rgba(255, 231, 170, ${alpha})`);
          g.addColorStop(0.45, `rgba(255, 223, 155, ${alpha * 0.55})`);
          g.addColorStop(1, 'rgba(255, 216, 150, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(p1x, p1y);
          ctx.lineTo(p2x, p2y);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawRoute(ctx, game, time) {
      const r = game.route;
      if (!r || r.length < 2) return;
      const carry = game.phase === 'carry';
      const color = game.mode === 'police' ? '#ff5a4a' : carry ? '#5de4d3' : '#ffc857';
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r[0][0], r[0][1]);
      for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]);
      ctx.setLineDash([]);
      ctx.strokeStyle = hexA(color, 0.2);
      ctx.lineWidth = 3.8;
      ctx.stroke();
      ctx.setLineDash([2.8, 2.2]);
      ctx.lineDashOffset = -((time * 5.4) % 5);
      ctx.strokeStyle = hexA(color, 1);
      ctx.lineWidth = 1.45;
      ctx.stroke();
      ctx.restore();
    }

    drawParticles(ctx, game) {
      const ps = game.particles;
      if (!ps || !ps.length) return;
      ctx.save();
      for (const p of ps) {
        const k = clamp(p.life / p.maxLife, 0, 1);
        ctx.globalAlpha = k * p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + (1 - k) * 0.8), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    drawMarker(ctx, p, carry, time) {
      const color = carry ? '#5de4d3' : '#ffc857';
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 22);
      glow.addColorStop(0, hexA(color, 0.26));
      glow.addColorStop(0.45, hexA(color, 0.09));
      glow.addColorStop(1, hexA(color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 22, 0, TAU);
      ctx.fill();

      for (let k = 0; k < 2; k++) {
        const ph = (time * 0.75 + k * 0.5) % 1;
        const r = 4.6 + ph * 13;
        ctx.strokeStyle = hexA(color, (1 - ph) * 0.55);
        ctx.lineWidth = 0.5 + (1 - ph) * 0.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(time * 0.65);
      ctx.setLineDash([1.15, 1.0]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.42;
      ctx.beginPath();
      ctx.arc(0, 0, 5.9, 0, TAU);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.75, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(6, 12, 14, 0.55)';
      ctx.lineWidth = 0.35;
      ctx.stroke();

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = '#0b1619';
      ctx.strokeStyle = '#0b1619';
      if (!carry) {
        // Parcel: a taped box.
        rr(ctx, -1.25, -1.05, 2.5, 2.1, 0.25);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.28;
        ctx.beginPath();
        ctx.moveTo(0.05, -1.05);
        ctx.lineTo(0.05, 1.05);
        ctx.moveTo(-1.25, 0.05);
        ctx.lineTo(1.25, 0.05);
        ctx.stroke();
      } else {
        // Drop arrow.
        ctx.beginPath();
        ctx.moveTo(0.1, 1.4);
        ctx.lineTo(-1.25, -0.35);
        ctx.lineTo(-0.45, -0.35);
        ctx.lineTo(-0.45, -1.25);
        ctx.lineTo(0.65, -1.25);
        ctx.lineTo(0.65, -0.35);
        ctx.lineTo(1.45, -0.35);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    drawCar(ctx, car, style = 'courier', time = 0) {
      const h = car.h;
      const police = style === 'police';
      const suspect = style === 'suspect';
      ctx.save();

      // Ground shadow (world offset down-right).
      ctx.save();
      ctx.translate(car.x + 0.85, car.y + 1.15);
      ctx.rotate(h);
      ctx.fillStyle = 'rgba(2, 6, 8, 0.52)';
      rr(ctx, -2.15, -0.96, 4.3, 1.92, 0.7);
      ctx.fill();
      ctx.restore();

      ctx.translate(car.x, car.y);
      ctx.rotate(h);

      // Wheels.
      ctx.fillStyle = '#070b0d';
      const wheel = (wx, wy, ang) => {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(ang);
        rr(ctx, -0.4, -0.17, 0.8, 0.34, 0.14);
        ctx.fill();
        ctx.restore();
      };
      wheel(1.32, -0.95, car.steer * 1.45);
      wheel(1.32, 0.95, car.steer * 1.45);
      wheel(-1.33, -0.95, 0);
      wheel(-1.33, 0.95, 0);

      // Mirrors.
      ctx.fillStyle = police ? '#2f5fc4' : suspect ? '#7a1b15' : '#e14c38';
      rr(ctx, 0.66, -1.1, 0.3, 0.18, 0.07); ctx.fill();
      rr(ctx, 0.66, 0.92, 0.3, 0.18, 0.07); ctx.fill();

      // Body.
      const body = ctx.createLinearGradient(0, -0.95, 0, 0.95);
      if (police) {
        body.addColorStop(0, '#f6fafc');
        body.addColorStop(0.45, '#dce8ef');
        body.addColorStop(1, '#b3c8d6');
      } else if (suspect) {
        body.addColorStop(0, '#ff5d48');
        body.addColorStop(0.45, '#dc3a2c');
        body.addColorStop(1, '#8f2018');
      } else {
        body.addColorStop(0, '#ff8c66');
        body.addColorStop(0.45, '#ff6549');
        body.addColorStop(1, '#d84130');
      }
      ctx.fillStyle = body;
      ctx.strokeStyle = police ? '#263c58' : suspect ? '#3d0f0c' : '#4b1811';
      ctx.lineWidth = 0.1;
      rr(ctx, -2.12, -0.94, 4.24, 1.88, 0.68);
      ctx.fill();
      ctx.stroke();

      // Livery stripes, clipped to the body.
      ctx.save();
      rr(ctx, -2.12, -0.94, 4.24, 1.88, 0.68);
      ctx.clip();
      if (police) {
        ctx.fillStyle = '#2f63d9';
        ctx.fillRect(-2.12, -0.94, 4.24, 0.24);
        ctx.fillRect(-2.12, 0.7, 4.24, 0.24);
        ctx.fillStyle = 'rgba(24, 48, 92, 0.22)';
        ctx.fillRect(1.66, -0.94, 0.5, 1.88);
      } else if (suspect) {
        ctx.fillStyle = 'rgba(22, 14, 14, 0.62)';
        ctx.fillRect(-2.12, -0.25, 4.24, 0.17);
        ctx.fillRect(-2.12, 0.08, 4.24, 0.17);
        ctx.fillStyle = 'rgba(52, 10, 8, 0.28)';
        ctx.fillRect(1.86, -0.94, 0.3, 1.88);
      } else {
        ctx.fillStyle = 'rgba(255, 239, 207, 0.92)';
        ctx.fillRect(-2.12, -0.25, 4.24, 0.17);
        ctx.fillRect(-2.12, 0.08, 4.24, 0.17);
        ctx.fillStyle = 'rgba(70, 18, 12, 0.18)';
        ctx.fillRect(1.86, -0.94, 0.3, 1.88);
      }
      ctx.restore();

      // Side glass strips.
      ctx.fillStyle = '#13232a';
      rr(ctx, -0.42, -0.9, 0.86, 0.13, 0.05); ctx.fill();
      rr(ctx, -0.42, 0.77, 0.86, 0.13, 0.05); ctx.fill();

      // Windscreen + rear window.
      const glass = ctx.createLinearGradient(0, -0.7, 0, 0.7);
      glass.addColorStop(0, police ? '#31536b' : '#2b4854');
      glass.addColorStop(0.5, '#13232b');
      glass.addColorStop(1, '#1c323c');
      ctx.fillStyle = glass;
      ctx.strokeStyle = police ? '#3a5776' : suspect ? '#3e1410' : '#59231b';
      ctx.lineWidth = 0.08;
      rr(ctx, 0.46, -0.7, 0.64, 1.4, 0.24); ctx.fill(); ctx.stroke();
      rr(ctx, -1.4, -0.64, 0.62, 1.28, 0.22); ctx.fill(); ctx.stroke();
      // Windscreen reflection.
      ctx.strokeStyle = 'rgba(190, 235, 240, 0.28)';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(0.62, -0.48);
      ctx.lineTo(0.86, -0.2);
      ctx.moveTo(0.58, -0.2);
      ctx.lineTo(0.74, 0.0);
      ctx.stroke();

      if (police) {
        // Roof lightbar: red/blue halves with pulsing glow.
        const phase = Math.sin(time * 14);
        const red = phase > 0 ? 1 : 0.28;
        const blue = phase > 0 ? 0.28 : 1;
        ctx.fillStyle = '#0c1420';
        rr(ctx, -0.2, -0.64, 0.4, 1.28, 0.15);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 60, 52, ${0.35 + 0.65 * red})`;
        rr(ctx, -0.13, -0.56, 0.26, 0.5, 0.08); ctx.fill();
        ctx.fillStyle = `rgba(70, 135, 255, ${0.35 + 0.65 * blue})`;
        rr(ctx, -0.13, 0.06, 0.26, 0.5, 0.08); ctx.fill();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const [side, col, a] of [[-0.3, '255, 60, 52', red], [0.3, '80, 140, 255', blue]]) {
          const g = ctx.createRadialGradient(0, side, 0, 0, side, 2.9);
          g.addColorStop(0, `rgba(${col}, ${0.34 * a})`);
          g.addColorStop(1, `rgba(${col}, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, side, 2.9, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (suspect) {
        // Dark roof panel.
        ctx.fillStyle = 'rgba(16, 20, 24, 0.62)';
        rr(ctx, -0.2, -0.34, 0.48, 0.68, 0.13);
        ctx.fill();
      } else {
        // Courier roof box.
        ctx.fillStyle = '#ffe3a2';
        ctx.strokeStyle = '#9a6a22';
        ctx.lineWidth = 0.09;
        rr(ctx, -0.19, -0.33, 0.48, 0.66, 0.13);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#16262c';
        rr(ctx, -0.05, -0.21, 0.2, 0.42, 0.06);
        ctx.fill();
        ctx.fillStyle = '#ffc857';
        ctx.beginPath();
        ctx.arc(0.05, 0, 0.055, 0, TAU);
        ctx.fill();
      }

      // Headlights.
      ctx.fillStyle = '#fff2c2';
      rr(ctx, 1.93, -0.76, 0.22, 0.34, 0.1); ctx.fill();
      rr(ctx, 1.93, 0.42, 0.22, 0.34, 0.1); ctx.fill();

      // Tail lights (brighter while braking).
      ctx.fillStyle = car.braking ? '#ff5a45' : '#a12c22';
      rr(ctx, -2.13, -0.78, 0.16, 0.34, 0.07); ctx.fill();
      rr(ctx, -2.13, 0.44, 0.16, 0.34, 0.07); ctx.fill();
      if (car.braking) {
        ctx.fillStyle = 'rgba(255, 82, 60, 0.22)';
        ctx.beginPath();
        ctx.arc(-2.35, -0.61, 0.5, 0, TAU);
        ctx.arc(-2.35, 0.61, 0.5, 0, TAU);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  HD.createGfx = (canvas) => new Gfx(canvas);
})();
