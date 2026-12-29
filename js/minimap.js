/* Hrubieszów Drive — minimap: static city overview + live route, target and car */
(() => {
  'use strict';
  const HD = window.HD;
  const W = HD.world;
  const { TAU, hexA } = HD.util;

  const AREA_FILL = {
    residential: null, farmland: '#18261f', green: '#153028', allotment: '#1a3026',
    forest: '#122c25', park: '#15362c', sport: '#1c3739', cemetery: '#173029',
    civic: '#1b2d32', urban: '#1d2e33', water: '#173f50',
  };
  const MINI_ROAD_FILL = ['#7b8580', '#6e7a77', '#5f6d6b', '#405254', '#3a4b4d'];
  const MINI_ROAD_CASING = [5.4, 4.7, 3.9, 2.8, 2.3];
  const MINI_ROAD_WIDTH = [3.2, 2.7, 2.2, 1.25, 1.0];

  function addPoly(path, flat, sx, ox, sy, oy) {
    for (let i = 0; i < flat.length; i += 2) {
      const x = flat[i] / W.S, y = flat[i + 1] / W.S;
      if (i === 0) path.moveTo(x * sx + ox, y * sy + oy);
      else path.lineTo(x * sx + ox, y * sy + oy);
    }
    path.closePath();
  }

  class Minimap {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.w = canvas.width;
      this.h = canvas.height;
      const bw = W.bounds.maxX - W.bounds.minX;
      const bh = W.bounds.maxY - W.bounds.minY;
      const pad = 8;
      this.scale = Math.min((this.w - pad * 2) / bw, (this.h - pad * 2) / bh);
      this.offX = (this.w - bw * this.scale) / 2 - W.bounds.minX * this.scale;
      this.offY = (this.h - bh * this.scale) / 2 - W.bounds.minY * this.scale;
      this.mapRect = {
        x: W.bounds.minX * this.scale + this.offX,
        y: W.bounds.minY * this.scale + this.offY,
        w: bw * this.scale,
        h: bh * this.scale,
      };
      this.bg = this.buildBackground();
    }

    px(x) { return x * this.scale + this.offX; }
    py(y) { return y * this.scale + this.offY; }

    buildBackground() {
      const c = document.createElement('canvas');
      c.width = this.w; c.height = this.h;
      const ctx = c.getContext('2d');
      const r = this.mapRect;
      ctx.fillStyle = '#0c191d';
      ctx.fillRect(0, 0, this.w, this.h);

      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();

      // Land + subtle grid of land-use colours.
      ctx.fillStyle = '#12272a';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      for (const kind of Object.keys(AREA_FILL)) {
        const fill = AREA_FILL[kind];
        const list = W.areasRaw[kind];
        if (!fill || !list || !list.length) continue;
        const path = new Path2D();
        for (const flat of list) addPoly(path, flat, this.scale, this.offX, this.scale, this.offY);
        ctx.fillStyle = fill;
        ctx.fill(path);
      }

      // Roads.
      const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D()];
      for (const road of W.roads) {
        const path = paths[road.cls];
        const flat = road.flat;
        for (let i = 0; i < flat.length; i += 2) {
          const x = (flat[i] / W.S) * this.scale + this.offX;
          const y = (flat[i + 1] / W.S) * this.scale + this.offY;
          if (i === 0) path.moveTo(x, y);
          else path.lineTo(x, y);
        }
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#081216';
      for (let cls = 0; cls < 5; cls++) {
        ctx.lineWidth = MINI_ROAD_CASING[cls];
        ctx.stroke(paths[cls]);
      }
      for (let cls = 4; cls >= 0; cls--) {
        ctx.strokeStyle = MINI_ROAD_FILL[cls];
        ctx.lineWidth = MINI_ROAD_WIDTH[cls];
        ctx.stroke(paths[cls]);
      }
      ctx.restore();

      // Map edge.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      return c;
    }

    draw(game) {
      const ctx = this.ctx;
      const r = this.mapRect;
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.drawImage(this.bg, 0, 0);

      const { route, phase, targetPlace, time } = game;
      const dogOn = game.actor === 'dog' && !!game.dog;
      const actor = dogOn ? game.dog : game.car;
      if (!actor) return;
      const police = game.mode === 'police';
      const color = police ? '#ff5a4a' : phase === 'carry' ? '#5de4d3' : '#ffc857';
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Home marker (default Różana 5, or wherever the player set home).
      const home = game.home || W.home;
      if (home) {
        const hx = this.px(home.x), hy = this.py(home.y);
        ctx.save();
        ctx.translate(hx, hy);
        ctx.fillStyle = 'rgba(7, 15, 17, 0.82)';
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(5.2, -0.2);
        ctx.lineTo(-5.2, -0.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(-3.2, -0.2, 6.4, 4.2);
        ctx.restore();
      }

      if (route && route.length > 1) {
        ctx.beginPath();
        ctx.moveTo(this.px(route[0][0]), this.py(route[0][1]));
        for (let i = 1; i < route.length; i++) ctx.lineTo(this.px(route[i][0]), this.py(route[i][1]));
        ctx.strokeStyle = hexA(color, 0.22);
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = 4.4;
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -((time * 20) % 18);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (targetPlace && !police) {
        const x = this.px(targetPlace.x), y = this.py(targetPlace.y);
        const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
        ctx.fillStyle = hexA(color, 0.16 + 0.14 * pulse);
        ctx.beginPath();
        ctx.arc(x, y, 18 + pulse * 4, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(x, y, 9.5, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 4.8, 0, TAU);
        ctx.fill();
      }

      if (police && game.suspect) {
        const sx = this.px(game.suspect.x), sy = this.py(game.suspect.y);
        const pulse = 0.5 + 0.5 * Math.sin(time * 6);
        ctx.fillStyle = hexA('#ff5a4a', 0.16 + 0.14 * pulse);
        ctx.beginPath();
        ctx.arc(sx, sy, 16 + pulse * 5, 0, TAU);
        ctx.fill();
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(game.suspect.h);
        ctx.fillStyle = '#ff5a4a';
        ctx.strokeStyle = '#071013';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-8, -8);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Ambient animals as tiny dots so cats, dogs and squirrels are findable.
      if (HD.animals) {
        for (const a of HD.animals.list) {
          const col = a.species === 'cat' ? '#e0a05a' : a.species === 'dog' ? '#ffd166' : a.species === 'squirrel' ? '#c07a42' : a.species === 'pigeon' ? '#cfd8dc' : null;
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(this.px(a.x), this.py(a.y), a.species === 'pigeon' ? 2.2 : 2.8, 0, TAU);
          ctx.fill();
        }
      }

      // Parked car dot while Biscuit is out.
      if (dogOn && game.car) {
        const cx = this.px(game.car.x), cy = this.py(game.car.y);
        ctx.fillStyle = 'rgba(7, 15, 17, 0.8)';
        ctx.beginPath();
        ctx.arc(cx, cy, 9.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ff6b4a';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, TAU);
        ctx.fill();
      }

      // Active actor arrow (car, or Biscuit in gold).
      const x = this.px(actor.x), y = this.py(actor.y);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(actor.h);
      ctx.fillStyle = dogOn ? '#ffd166' : police ? '#eaf1ff' : '#ff6b4a';
      ctx.strokeStyle = '#071013';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(dogOn ? 12 : 15, 0);
      ctx.lineTo(dogOn ? -8 : -10, dogOn ? -8 : -10);
      ctx.lineTo(dogOn ? -4 : -5, 0);
      ctx.lineTo(dogOn ? -8 : -10, dogOn ? 8 : 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();
    }
  }

  HD.createMinimap = (canvas) => new Minimap(canvas);
})();
