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
  const BUILDING_FILLS = ['#2f4048', '#34464d', '#39494e', '#2c3c43', '#3b4a4e'];
  const BUILDING_LARGE = ['#3f4d52', '#445358', '#3b4b52'];
  const ROAD_CASING = '#081114';
  const ROAD_FILLS = ['#4c5653', '#434e4e', '#3b4648', '#313c3e', '#2b3638'];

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
      this.roads = W.roads.map((r) => ({ ...r, path: buildPath(r.flat) }));
      // Land polygons by kind.
      this.areas = [];
      for (const kind of AREA_ORDER) {
        const list = W.areasRaw[kind] || [];
        for (const flat of list) {
          this.areas.push({ kind, path: buildPath(flat, true), ...bbox(flat) });
        }
      }
      // Waterways.
      this.waterways = W.watersRaw.map(([kind, flat]) => ({
        kind, path: buildPath(flat), ...bbox(flat),
      }));
      // Railways.
      this.rails = W.railsRaw.map(([kind, flat]) => ({
        kind, active: kind === 'rail', path: buildPath(flat), ...bbox(flat),
      }));
      // Buildings (with pre-offset shadow paths).
      this.buildings = W.buildings.map((b) => {
        const shadowFlat = new Array(b.flat.length);
        for (let i = 0; i < b.flat.length; i += 2) {
          shadowFlat[i] = b.flat[i] + 8; // +0.8 m
          shadowFlat[i + 1] = b.flat[i + 1] + 11; // +1.1 m
        }
        return {
          path: buildPath(b.flat, true),
          shadow: buildPath(shadowFlat, true),
          minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY,
          large: b.large, tone: b.tone,
        };
      });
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
      this._vis = [];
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

    render(game) {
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
      this.drawBuildings(ctx, visible);
      this.drawLabels(ctx, view, zoom, rot);
      this.drawRefs(ctx, view, zoom, rot);
      ctx.restore();

      // Building labels in screen space: upright and constant size at any zoom.
      this.drawBuildingLabels(ctx, game, zoom);

      if (game.state !== 'menu' && game.car) {
        applyWorld();
        this.drawSkids(ctx, game, time);
        this.drawBursts(ctx, game, time);
        this.drawHeadlights(ctx, game.car);
        if (game.suspect) this.drawHeadlights(ctx, game.suspect);
        if (game.route && game.route.length > 1) this.drawRoute(ctx, game, time);
        this.drawParticles(ctx, game);
        if (game.mode === 'shift' && game.targetPlace) this.drawMarker(ctx, game.targetPlace, game.phase === 'carry', time);
        if (game.suspect) {
          this.drawSuspectRing(ctx, game.suspect, time);
          this.drawCar(ctx, game.suspect, 'suspect', time);
        }
        this.drawCar(ctx, game.car, game.mode === 'police' ? 'police' : 'courier', time);
        ctx.restore();
      }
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
      const shown = [];
      for (let i = 0; i < labels.length; i++) {
        const l = labels[i];
        const minZoom = l.rank === 2 ? 0.15 : l.rank === 1 ? 1.2 : 2.4;
        if (zoom < minZoom) continue;
        const s = this.worldToScreen(l.x, l.y, cam);
        if (s.x < -120 || s.x > w + 120 || s.y < -40 || s.y > h + 40) continue;
        shown.push({ l, s, i });
      }
      if (!shown.length) return;
      shown.sort((a, b) => b.l.rank - a.l.rank || a.i - b.i);
      const placed = [];
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const { l, s } of shown) {
        let font, padX, hgt, dot, bg, border, txtCol;
        if (l.rank === 2) {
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
        rr(ctx, x, y, boxW, hgt, l.rank === 2 ? 5 : 4);
        ctx.fillStyle = bg;
        ctx.fill();
        if (border) {
          ctx.strokeStyle = border;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        const cy = y + hgt / 2;
        ctx.fillStyle = l.color;
        ctx.beginPath();
        ctx.arc(x + padX + dot / 2, cy, dot / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = txtCol;
        ctx.fillText(text, x + padX + dot + 4, cy + (l.rank === 2 ? 0.5 : 0.3));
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

    drawBuildings(ctx, visible) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.setLineDash([]);
      // Shadows first so they never cover a neighbouring roof.
      ctx.fillStyle = 'rgba(3, 8, 10, 0.5)';
      for (const b of this.buildings) {
        if (!visible(b)) continue;
        ctx.fill(b.shadow);
      }
      for (const b of this.buildings) {
        if (!visible(b)) continue;
        ctx.fillStyle = b.large ? BUILDING_LARGE[b.tone % BUILDING_LARGE.length] : BUILDING_FILLS[b.tone % BUILDING_FILLS.length];
        ctx.fill(b.path);
        ctx.strokeStyle = '#17262c';
        ctx.lineWidth = 0.3;
        ctx.stroke(b.path);
      }
      ctx.restore();
    }

    drawLabels(ctx, view, zoom, camRot) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (const l of this.labels) {
        if (l.x < view.x1 - 100 || l.x > view.x2 + 100 || l.y < view.y1 - 40 || l.y > view.y2 + 40) continue;
        const minor = l.cls >= 3;
        if (minor && zoom < 2.3) continue;
        if (/^Rondo\b/i.test(l.name) && l.cls >= 2 && zoom < 2.2) continue;
        const size = l.cls <= 1 ? 11.2 : l.cls === 2 ? 10.2 : 9.4;
        const weight = l.cls <= 2 ? 800 : 700;
        const fill = l.cls <= 1 ? 'rgba(233,220,188,0.88)' : l.cls === 2 ? 'rgba(196,208,200,0.76)' : 'rgba(154,173,168,0.7)';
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
        ctx.strokeStyle = 'rgba(7, 15, 17, 0.9)';
        ctx.lineWidth = 3.4;
        ctx.strokeText(text, 0, 0, 190);
        ctx.fillStyle = fill;
        ctx.fillText(text, 0, 0, 190);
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
