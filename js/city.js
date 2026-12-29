/* Hrubieszów Drive — city life: pedestrians, ambient traffic and the two real signalised junctions.
   Traffic lights exist only where Hrubieszów actually has them (OSM traffic_signals nodes + local news):
     1. Piłsudskiego / Mickiewicza / Ludna     (230.4, 313.7)
     2. Piłsudskiego / Staszica / Leśmiana     (-38.2, 357.3) */
(() => {
  'use strict';
  const HD = window.HD;
  const { clamp, damp, TAU } = HD.util;
  const W = HD.world;

  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const COATS = ['#b9453a', '#3f5d8a', '#6b7a52', '#c49a3f', '#557a7c', '#7c5a82', '#a35d3c', '#41546b', '#8c8c88', '#c96f4a', '#476b78', '#7c8a3e'];
  const PANTS = ['#2b3038', '#3a4250', '#4a4036', '#2e3a3e', '#1f2a33'];
  const SKINS = ['#e8b48f', '#d29a72', '#f0c7a4', '#a9724f', '#c58b66'];
  const HAIRS = ['#2a2220', '#4a3324', '#6b4a2c', '#8a8a86', '#1c1a19', '#b9894a', '#d8d2c6'];
  const CAR_COLORS = ['#9aa0a4', '#556d86', '#8f4a3e', '#4c5f54', '#b08a52', '#d8d4c8', '#3e4650', '#6d7f6b'];
  const CYCLE = 18;
  const SIGNAL_GROUPS = [
    { id: 'mickiewicza', name: 'Piłsudskiego / Mickiewicza / Ludna', x: 230.4, y: 313.7, angA: -0.05, halfA: 4.0, halfB: 3.6 },
    { id: 'staszica', name: 'Piłsudskiego / Staszica / Leśmiana', x: -38.2, y: 357.3, angA: -0.12, halfA: 4.6, halfB: 4.2 },
  ];

  // Group A = the east-west Piłsudskiego approaches; group B = the crossing roads.
  function signalStateAt(time) {
    const c = ((time % CYCLE) + CYCLE) % CYCLE;
    if (c < 7) return { A: 'green', B: 'red' };
    if (c < 9) return { A: 'amber', B: 'red' };
    if (c < 10) return { A: 'red', B: 'red' };
    if (c < 16) return { A: 'red', B: 'green' };
    if (c < 17.5) return { A: 'red', B: 'amber' };
    return { A: 'red', B: 'red' };
  }

  function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  class City {
    constructor() {
      this.time = 0;
      this.signals = this._buildSignals();
      this.peds = [];
      this.cars = [];
      this._initPeds();
      this._initCars();
    }

    _buildSignals() {
      const out = [];
      for (const g of SIGNAL_GROUPS) {
        const ca = Math.cos(g.angA), sa = Math.sin(g.angA);
        const cb = Math.cos(g.angA + Math.PI / 2), sb = Math.sin(g.angA + Math.PI / 2);
        const poles = [];
        // Four approach poles: two for Piłsudskiego (group A), two for the crossing road (group B).
        for (const dir of [1, -1]) {
          // group A: traffic along (ca, sa) * dir; pole on the right side of that approach
          const dxA = ca * dir, dyA = sa * dir;
          const rx = -dyA, ry = dxA;
          poles.push({ x: g.x + dxA * 3.1 + rx * (g.halfA + 1.1), y: g.y + dyA * 3.1 + ry * (g.halfA + 1.1), group: 'A', dir: Math.atan2(dyA, dxA) });
          // group B: traffic along the perpendicular road * dir
          const dxB = cb * dir, dyB = sb * dir;
          const rxB = -dyB, ryB = dxB;
          poles.push({ x: g.x + dxB * 3.1 + rxB * (g.halfB + 1.1), y: g.y + dyB * 3.1 + ryB * (g.halfB + 1.1), group: 'B', dir: Math.atan2(dyB, dxB) });
        }
        out.push({ ...g, poles });
      }
      return out;
    }

    _valid(x, y, r = 0.45) {
      if (x < W.bounds.minX + 18 || x > W.bounds.maxX - 18 || y < W.bounds.minY + 18 || y > W.bounds.maxY - 18) return false;
      return !W.hitsBuildingCircle(x, y, r);
    }

    _spot(cx, cy, minR, maxR, r = 0.45) {
      for (let k = 0; k < 30; k++) {
        const a = Math.random() * TAU, d = minR + Math.random() * (maxR - minR);
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (this._valid(x, y, r)) return { x, y };
      }
      return null;
    }

    _initPeds() {
      const start = W.startPoint, home = W.home || { x: 314.6, y: 801.5 };
      let id = 0;
      const make = (x, y, opts = {}) => {
        const p = {
          id: id++,
          x, y, h: Math.random() * TAU,
          homeX: x, homeY: y,
          anchor: !!opts.anchor,
          speed: 0,
          base: 1.05 + Math.random() * 0.45,
          state: opts.state || 'idle', stateT: 0.4 + Math.random() * 2.5,
          tx: null, ty: null,
          phase: Math.random() * 10,
          height: 1.62 + Math.random() * 0.22,
          coat: COATS[Math.floor(Math.random() * COATS.length)],
          pants: PANTS[Math.floor(Math.random() * PANTS.length)],
          skin: SKINS[Math.floor(Math.random() * SKINS.length)],
          hair: HAIRS[Math.floor(Math.random() * HAIRS.length)],
          bag: Math.random() < 0.28 ? (Math.random() < 0.5 ? '#3a2e24' : '#7a3b34') : null,
          hat: Math.random() < 0.14,
          pauseT: 0,
          panicT: 0, panicDir: 0, downT: 0,
        };
        this.peds.push(p);
        return p;
      };
      // A few regulars around home and the market square / start.
      make(303.8, 799.4, { anchor: true, state: 'walk' });
      make(323.4, 805.6, { anchor: true, state: 'idle' });
      make(home.spawn.x - 1.2, home.spawn.y + 6.5, { anchor: true, state: 'walk' });
      make(start.x + 3.2, start.y - 4.0, { anchor: true, state: 'walk' });
      make(start.x - 3.4, start.y - 5.2, { anchor: true, state: 'idle' });
      for (let i = 0; i < 57; i++) {
        let c = start;
        if (i % 3 === 1 && W.places.length) c = W.places[(i * 7 + 3) % W.places.length];
        else if (i % 3 === 2) c = home;
        const sp = this._spot(c.x, c.y, 9, 55, 0.4) || { x: start.x + (i % 6) * 3 - 8, y: start.y + Math.floor(i / 6) * 3 + 5 };
        make(sp.x, sp.y);
      }
    }

    _initCars() {
      for (let i = 0; i < 5; i++) {
        this.cars.push({
          id: i,
          x: 0, y: 0, h: 0, speed: 0,
          route: null, idx: 1, color: CAR_COLORS[i % CAR_COLORS.length],
          wait: i * 1.4, spawnDelay: 1.5 + i * 1.2,
          length: 3.9 + Math.random() * 0.4, width: 1.72,
          blinker: 0, stopped: false,
        });
      }
    }

    _planCarRoute(car, rx, ry) {
      const from = W.nearestRoad(rx + (Math.random() - 0.5) * 60, ry + (Math.random() - 0.5) * 60, 6);
      if (!from) return false;
      const opts = [];
      for (let k = 0; k < W.places.length; k++) {
        const p = W.places[k];
        const dist = Math.hypot(p.x - from.qx, p.y - from.qy);
        if (dist < 90 || dist > 700) continue;
        const r = W.findRoute({ x: from.qx, y: from.qy, segId: from.segId }, p);
        if (r && r.dist > 80) opts.push({ r, d: r.dist });
      }
      if (!opts.length) return false;
      const pick = opts[Math.floor(Math.random() * opts.length)];
      car.route = [[from.qx, from.qy], ...pick.r.points];
      car.idx = 1;
      car.x = from.qx; car.y = from.qy;
      car.h = Math.atan2(car.route[1][1] - car.y, car.route[1][0] - car.x);
      car.speed = 0;
      car.wait = 0;
      return true;
    }

    // Called by car AI: should this vehicle stop for a signal ahead?
    _signalStop(x, y, h, distAhead = 16) {
      const st = signalStateAt(this.time);
      for (const g of this.signals) {
        const dx = g.x - x, dy = g.y - y;
        const along = dx * Math.cos(h) + dy * Math.sin(h);
        const lat = Math.abs(-dx * Math.sin(h) + dy * Math.cos(h));
        if (along < -2 || along > distAhead || lat > 6.5) continue;
        // Which axis is this car travelling on? Compare heading with the two road axes.
        const ca = Math.cos(g.angA), sa = Math.sin(g.angA);
        const cb = Math.cos(g.angA + Math.PI / 2), sb = Math.sin(g.angA + Math.PI / 2);
        const dotA = Math.abs(Math.cos(h) * ca + Math.sin(h) * sa);
        const dotB = Math.abs(Math.cos(h) * cb + Math.sin(h) * sb);
        const state = dotA >= dotB ? st.A : st.B;
        if (state !== 'green') return true;
      }
      return false;
    }

    panic(x, y, radius) {
      for (const p of this.peds) {
        if (p.state === 'down') continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d >= radius) continue;
        p.panicT = Math.max(p.panicT || 0, 2.6 + Math.random() * 2.2);
        p.panicDir = Math.atan2(p.y - y, p.x - x) + (Math.random() - 0.5) * 0.8;
        p.tx = null; p.state = 'idle'; p.pauseT = 0;
      }
    }

    nearestPed(x, y) {
      let best = null, bd = Infinity;
      for (const p of this.peds) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bd) { bd = d; best = p; }
      }
      return best ? { p: best, d: bd } : null;
    }

    _movePed(p, speed, dt) {
      const nx = p.x + Math.cos(p.h) * speed * dt, ny = p.y + Math.sin(p.h) * speed * dt;
      if (this._valid(nx, ny, 0.36)) { p.x = nx; p.y = ny; return true; }
      if (this._valid(nx, p.y, 0.36)) { p.x = nx; p.h = wrap(p.h + 0.8); return true; }
      if (this._valid(p.x, ny, 0.36)) { p.y = ny; p.h = wrap(p.h - 0.8); return true; }
      p.tx = null; p.stateT = 0.2; p.h = wrap(p.h + 2.1);
      return false;
    }

    update(dt, game) {
      this.time = game.time;
      const menu = game.state === 'menu';
      const dogOn = game.actor === 'dog' && !!game.dog;
      const actor = dogOn ? game.dog : game.car;
      const rx = menu ? game.cam.x : (actor ? actor.x : 0);
      const ry = menu ? game.cam.y : (actor ? actor.y : 0);
      const actorSpeed = menu || !actor ? 0 : (actor.speed || 0);
      if (menu) return; // keep the attract view calm; city life runs while playing

      // ── Pedestrians ──────────────────────────────────────────────────────
      for (const p of this.peds) {
        p.phase += dt;
        const dActor = Math.hypot(p.x - rx, p.y - ry);
        if (p.state === 'down') {
          p.downT = (p.downT || 0) + dt;
          p.speed = 0;
          if (p.downT > 8.5) {
            if (!p.anchor) {
              const sp = this._spot(rx, ry, 26, 75, 0.4);
              if (sp) { p.x = sp.x; p.y = sp.y; p.homeX = sp.x; p.homeY = sp.y; }
            }
            p.state = 'idle'; p.stateT = 0.6 + Math.random() * 2; p.downT = 0; p.panicT = 0; p.tx = null; p.pauseT = 0;
          }
          continue;
        }
        if (p.panicT > 0) {
          p.panicT -= dt;
          const want = p.panicDir || Math.atan2(p.y - ry, p.x - rx);
          p.h = wrap(p.h + clamp(wrap(want - p.h), -1, 1) * 8 * dt);
          p.speed = damp(p.speed, 3.8, 8, dt);
          this._movePed(p, p.speed, dt);
          continue;
        }
        if (!p.anchor && dActor > 155) {
          const sp = this._spot(rx, ry, 20, 70, 0.4);
          if (sp) {
            p.x = sp.x; p.y = sp.y; p.homeX = sp.x; p.homeY = sp.y;
            p.state = 'idle'; p.stateT = 0.4 + Math.random() * 2; p.speed = 0; p.tx = null; p.pauseT = 0;
          }
          continue;
        }
        // Pause and look at Biscuit when he trots up; step aside for a fast car.
        if (dogOn && dActor < 4.6) {
          p.pauseT = 1.2;
          p.h = wrap(p.h + wrap(Math.atan2(actor.y - p.y, actor.x - p.x) - p.h) * (1 - Math.exp(-5 * dt)));
        } else if (!dogOn && actorSpeed > 4.5 && dActor < 8) {
          p.pauseT = 0.8;
          const away = Math.atan2(p.y - ry, p.x - rx);
          if (!W.hitsBuildingCircle(p.x + Math.cos(away) * 0.6, p.y + Math.sin(away) * 0.6, 0.36)) {
            p.x += Math.cos(away) * 2.2 * dt; p.y += Math.sin(away) * 2.2 * dt;
          }
        }
        if (p.pauseT > 0) {
          p.pauseT -= dt;
          p.speed = damp(p.speed, 0, 12, dt);
          p.stateT = Math.max(p.stateT, 0.25);
          continue;
        }
        p.stateT -= dt;
        if (p.state === 'walk' && p.tx !== null) {
          const dd = Math.hypot(p.tx - p.x, p.ty - p.y);
          if (dd < 0.6) { p.tx = null; p.state = 'idle'; p.stateT = 0.8 + Math.random() * 3.2; p.speed = 0; }
          else {
            const want = Math.atan2(p.ty - p.y, p.tx - p.x);
            p.h = wrap(p.h + clamp(wrap(want - p.h), -1, 1) * 5 * dt);
            p.speed = damp(p.speed, p.base, 5, dt);
            this._movePed(p, p.speed, dt);
          }
        } else {
          p.speed = damp(p.speed, 0, 10, dt);
          if (p.stateT <= 0) {
            const sp = this._spot(p.homeX, p.homeY, 3, 26, 0.4);
            if (sp) { p.tx = sp.x; p.ty = sp.y; p.state = 'walk'; p.stateT = 6 + Math.random() * 8; }
            else { p.stateT = 1; }
          }
        }
      }

      // ── Ambient cars ─────────────────────────────────────────────────────
      for (const car of this.cars) {
        if (!car.route) {
          car.spawnDelay -= dt;
          if (car.spawnDelay <= 0) {
            if (!this._planCarRoute(car, rx, ry)) car.spawnDelay = 1.5;
            else car.spawnDelay = 0;
          }
          continue;
        }
        const end = car.route[car.route.length - 1];
        const dEnd = Math.hypot(end[0] - car.x, end[1] - car.y);
        if (dEnd < 4 || Math.hypot(car.x - rx, car.y - ry) > 260) {
          car.route = null; car.speed = 0; car.spawnDelay = 2 + Math.random() * 5;
          continue;
        }
        let wp = car.route[car.idx];
        while (wp && Math.hypot(wp[0] - car.x, wp[1] - car.y) < 4.2 && car.idx < car.route.length - 1) {
          car.idx++;
          wp = car.route[car.idx];
        }
        if (!wp) { car.route = null; car.spawnDelay = 2; continue; }
        const want = Math.atan2(wp[1] - car.y, wp[0] - car.x);
        const delta = Math.abs(wrap(want - car.h));
        const turnRate = 2.6 + 2.4 / (1 + car.speed * 0.18);
        car.h = wrap(car.h + clamp(wrap(want - car.h), -1, 1) * Math.min(turnRate, 8) * dt);
        let target = 10.5;
        if (delta > 0.7) target = 6.4;
        else if (delta > 0.35) target = 8.2;
        if (this._signalStop(car.x, car.y, car.h, 17)) target = 0;
        else {
          // Don't drive into the player's car or Biscuit.
          const fx = Math.cos(car.h), fy = Math.sin(car.h);
          const tdx = rx - car.x, tdy = ry - car.y;
          const ahead = tdx * fx + tdy * fy;
          const side = Math.abs(-tdx * fy + tdy * fx);
          const gap = dogOn ? 4.5 : 7.2;
          if (ahead > 0 && ahead < gap + car.speed * 0.5 && side < 2.4) target = 0;
        }
        car.stopped = target === 0;
        car.speed = damp(car.speed, target, target > car.speed ? 1.9 : 4.2, dt);
        if (car.speed < 0.05) car.speed = 0;
        const nx = car.x + Math.cos(car.h) * car.speed * dt;
        const ny = car.y + Math.sin(car.h) * car.speed * dt;
        car.x = nx; car.y = ny;
      }
    }

    // ── top-down drawing (inside the world transform) ──────────────────────
    drawTop(ctx, game, time, zoom, rot, view) {
      const inView = (x, y, m) => !view || (x > view.x1 - m && x < view.x2 + m && y > view.y1 - m && y < view.y2 + m);
      // Pedestrians
      for (const p of this.peds) if (inView(p.x, p.y, 4)) drawPedTop(ctx, p, time);
      // Ambient cars
      for (const car of this.cars) if (car.route && inView(car.x, car.y, 8)) drawCarTop(ctx, car, time);
      // Traffic signals at the two real junctions
      const st = signalStateAt(time);
      for (const g of this.signals) {
        for (const pole of g.poles) {
          if (inView(pole.x, pole.y, 6)) drawSignalTop(ctx, pole, st[pole.group], time, zoom);
        }
      }
      this.drawHuman(ctx, game, time);
    }

    drawHuman(ctx, game, time) {
      if (game.actor !== 'human' || !game.human) return;
      const h = game.human;
      const moving = clamp((h.speed || 0) / 3, 0, 1);
      const ph = h.anim * 9;
      const bob = Math.sin(ph * 2) * 0.02 * moving;
      const w = h.weapon || 0;
      ctx.save();
      // shadow
      ctx.save();
      ctx.translate(h.x + 0.32, h.y + 0.38);
      ctx.rotate(h.h);
      ctx.fillStyle = 'rgba(2, 6, 8, 0.44)';
      ctx.beginPath(); ctx.ellipse(0, 0, 0.42, 0.34, 0, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.translate(h.x, h.y + bob);
      ctx.rotate(h.h);
      ctx.scale(1.9, 1.9);
      // legs
      if (moving > 0.08) {
        const st = Math.sin(ph) * 0.14 * moving;
        ctx.fillStyle = '#1e2730';
        ctx.beginPath(); ctx.ellipse(st, -0.19, 0.12, 0.09, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-st, 0.19, 0.12, 0.09, 0, 0, TAU); ctx.fill();
      }
      // backpack
      ctx.fillStyle = '#3a3126';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-0.36, -0.22, 0.22, 0.44, 0.07); else ctx.rect(-0.36, -0.22, 0.22, 0.44);
      ctx.fill();
      // jacket
      ctx.fillStyle = '#2f6f5e';
      ctx.strokeStyle = 'rgba(8, 14, 14, 0.65)';
      ctx.lineWidth = 0.045;
      ctx.beginPath(); ctx.ellipse(0, 0, 0.3, 0.39, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath(); ctx.ellipse(-0.06, 0, 0.17, 0.26, 0, 0, TAU); ctx.fill();
      // arms forward holding the gun
      ctx.fillStyle = '#2a6254';
      ctx.beginPath(); ctx.ellipse(0.16, -0.3, 0.13, 0.09, -0.25, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0.16, 0.3, 0.13, 0.09, 0.25, 0, TAU); ctx.fill();
      // hands
      ctx.fillStyle = '#d6a77f';
      ctx.beginPath(); ctx.arc(0.27, -0.25, 0.06, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(0.27, 0.25, 0.06, 0, TAU); ctx.fill();
      // weapon pointing forward
      const gunLen = w === 3 ? 0.95 : w === 1 ? 0.85 : w === 2 ? 0.7 : 0.36;
      const gunW = w === 3 ? 0.17 : w === 2 ? 0.16 : 0.11;
      ctx.fillStyle = '#151b1e';
      ctx.strokeStyle = 'rgba(180, 196, 196, 0.28)';
      ctx.lineWidth = 0.03;
      if (ctx.roundRect) ctx.roundRect(0.2, -gunW * 0.5, gunLen, gunW, 0.04); else ctx.rect(0.2, -gunW * 0.5, gunLen, gunW);
      ctx.fill(); ctx.stroke();
      if (w === 2) { ctx.fillStyle = '#20282c'; ctx.fillRect(0.45, 0.06, 0.16, 0.24); }
      if (w === 1) { ctx.fillStyle = '#3d2a1a'; ctx.fillRect(0.55, -0.035, 0.3, 0.07); }
      if (w === 3) { ctx.fillStyle = '#26322d'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(0.08, -0.16, 1.05, 0.24, 0.08); else ctx.rect(0.08, -0.16, 1.05, 0.24); ctx.fill(); }
      // head
      ctx.fillStyle = '#dcab84';
      ctx.beginPath(); ctx.arc(0.07, 0, 0.2, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(10, 8, 8, 0.45)'; ctx.lineWidth = 0.035; ctx.stroke();
      ctx.fillStyle = '#2a2320';
      ctx.beginPath(); ctx.arc(-0.02, 0, 0.19, 0, TAU); ctx.fill();
      // muzzle flash
      if (h.muzzle > 0) {
        const tip = 0.2 + gunLen + 0.08;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 224, 140, 0.95)';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU, rr2 = k % 2 === 0 ? 0.32 : 0.11;
          const px = tip + Math.cos(a) * rr2, py = Math.sin(a) * rr2;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255, 150, 60, 0.4)';
        ctx.beginPath(); ctx.arc(tip, 0, 0.42, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    drawFPVOne(ctx, kind, obj, r, fwd, proj) {
      if (kind === 'ped') drawPedFPV(ctx, obj, r, fwd, proj, this.time);
      else if (kind === 'car') drawCarFPV(ctx, obj, r, fwd, proj, this.time);
      else if (kind === 'signal') drawSignalFPV(ctx, obj, r, fwd, proj, this.time);
    }
  }

  // ── pedestrian top-down sprite ─────────────────────────────────────────
  function drawPedTop(ctx, p, time) {
    if (p.state === 'down') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.h + 1.57);
      ctx.scale(1.85, 1.85);
      const fade = clamp(1 - Math.max(0, (p.downT || 0) - 5.5) / 3, 0.2, 1);
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(70, 16, 16, 0.35)';
      ctx.beginPath(); ctx.ellipse(0.05, 0.05, 0.36, 0.32, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = p.coat;
      ctx.strokeStyle = 'rgba(8,12,14,0.55)';
      ctx.lineWidth = 0.045;
      ctx.beginPath(); ctx.ellipse(0, 0, 0.3, 0.24, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = p.pants;
      ctx.beginPath(); ctx.ellipse(-0.34, -0.1, 0.2, 0.11, 0.2, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-0.34, 0.1, 0.2, 0.11, -0.2, 0, TAU); ctx.fill();
      ctx.fillStyle = p.skin;
      ctx.beginPath(); ctx.arc(0.32, 0, 0.17, 0, TAU); ctx.fill();
      ctx.fillStyle = p.hair;
      ctx.beginPath(); ctx.arc(0.28, 0, 0.15, 0, TAU); ctx.fill();
      ctx.restore();
      return;
    }
    const sc = 1.85;
    const moving = clamp(p.speed / 1.2, 0, 1);
    const ph = p.phase * (5.4 + p.speed * 2.2);
    const bob = Math.abs(Math.sin(ph)) * 0.03 * moving;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.h);
    ctx.scale(sc, sc);
    // shadow
    ctx.fillStyle = 'rgba(2, 6, 8, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0.14, 0.06, 0.34, 0.38, 0, 0, TAU);
    ctx.fill();
    // feet
    if (moving > 0.1) {
      ctx.fillStyle = '#1a1d22';
      const st = Math.sin(ph) * 0.16 * moving;
      ctx.beginPath(); ctx.ellipse(st, -0.19, 0.13, 0.095, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-st, 0.19, 0.13, 0.095, 0, 0, TAU); ctx.fill();
    }
    // coat / shoulders
    ctx.fillStyle = p.coat;
    ctx.strokeStyle = 'rgba(8, 12, 14, 0.55)';
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.3, 0.39, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // coat highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.ellipse(-0.06, 0, 0.17, 0.27, 0, 0, TAU);
    ctx.fill();
    // swinging arms
    ctx.fillStyle = p.coat;
    const swing = Math.sin(ph) * 0.14 * moving;
    ctx.beginPath(); ctx.ellipse(0.1 + swing, -0.37, 0.11, 0.1, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0.1 - swing, 0.37, 0.11, 0.1, 0, 0, TAU); ctx.fill();
    // hands
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.arc(0.18 + swing, -0.37, 0.06, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0.18 - swing, 0.37, 0.06, 0, TAU); ctx.fill();
    // bag
    if (p.bag) {
      ctx.fillStyle = p.bag;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(0.02, 0.33, 0.25, 0.18, 0.05) : ctx.rect(0.02, 0.33, 0.25, 0.18);
      ctx.fill();
    }
    // head
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.arc(0.08, 0, 0.22, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10, 8, 8, 0.45)';
    ctx.lineWidth = 0.04;
    ctx.stroke();
    // hair (covers the back half of the head) or hat
    if (p.hat) {
      ctx.fillStyle = '#2d3a4a';
      ctx.beginPath(); ctx.arc(0.04, 0, 0.24, 0, TAU); ctx.fill();
      ctx.fillStyle = '#202a36';
      ctx.beginPath(); ctx.ellipse(0.24, 0, 0.12, 0.2, 0, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = p.hair;
      ctx.beginPath();
      ctx.arc(-0.02, 0, 0.205, 0, TAU);
      ctx.fill();
    }
    // tiny nose/face direction hint
    ctx.fillStyle = 'rgba(40, 24, 16, 0.35)';
    ctx.beginPath(); ctx.ellipse(0.26, 0, 0.06, 0.08, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawCarTop(ctx, car, time) {
    const len = car.length, w = car.width;
    ctx.save();
    // shadow
    ctx.save();
    ctx.translate(car.x + 0.8, car.y + 1.05);
    ctx.rotate(car.h);
    ctx.fillStyle = 'rgba(2, 6, 8, 0.42)';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-len / 2, -w / 2, len, w, 0.55) : ctx.rect(-len / 2, -w / 2, len, w);
    ctx.fill();
    ctx.restore();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.h);
    // wheels
    ctx.fillStyle = '#070b0d';
    for (const [wx, wy] of [[len * 0.3, -w / 2 - 0.02], [len * 0.3, w / 2 + 0.02], [-len * 0.3, -w / 2 - 0.02], [-len * 0.3, w / 2 + 0.02]]) {
      ctx.beginPath(); ctx.ellipse(wx, wy, 0.36, 0.16, 0, 0, TAU); ctx.fill();
    }
    // body
    const g = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
    g.addColorStop(0, car.color);
    g.addColorStop(1, 'rgba(10, 14, 16, 0.55)');
    ctx.fillStyle = car.color;
    ctx.strokeStyle = 'rgba(8, 12, 14, 0.7)';
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-len / 2, -w / 2, len, w, 0.58) : ctx.rect(-len / 2, -w / 2, len, w);
    ctx.fill();
    ctx.stroke();
    // windows
    ctx.fillStyle = '#14242c';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-len * 0.28, -w * 0.36, len * 0.52, w * 0.72, 0.2) : ctx.rect(-len * 0.28, -w * 0.36, len * 0.52, w * 0.72);
    ctx.fill();
    ctx.fillStyle = 'rgba(180, 220, 230, 0.18)';
    ctx.fillRect(len * 0.06, -w * 0.36, len * 0.09, w * 0.72);
    // lights
    ctx.fillStyle = '#fff0c0';
    ctx.beginPath(); ctx.ellipse(len / 2 - 0.18, -w * 0.32, 0.14, 0.22, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(len / 2 - 0.18, w * 0.32, 0.14, 0.22, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = car.stopped ? '#ff4a3c' : '#b12a22';
    ctx.beginPath(); ctx.ellipse(-len / 2 + 0.14, -w * 0.32, 0.12, 0.2, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-len / 2 + 0.14, w * 0.32, 0.12, 0.2, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function signalLampColor(state) {
    return state === 'green' ? '#4fe07a' : state === 'amber' ? '#ffc23d' : '#ff4b3e';
  }

  function drawSignalTop(ctx, pole, state, time, zoom) {
    const pulse = 0.7 + 0.3 * Math.sin(time * 4 + pole.x);
    const col = signalLampColor(state);
    ctx.save();
    ctx.translate(pole.x, pole.y);
    // base
    ctx.fillStyle = 'rgba(2, 6, 8, 0.4)';
    ctx.beginPath(); ctx.ellipse(0.25, 0.3, 0.62, 0.42, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a2226';
    ctx.beginPath(); ctx.arc(0, 0, 0.28, 0, TAU); ctx.fill();
    // housing, aligned to the facing axis (vertical bar of lights)
    ctx.rotate((pole.dir || 0) + Math.PI / 2);
    ctx.fillStyle = '#0d1417';
    ctx.strokeStyle = 'rgba(180, 200, 200, 0.35)';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-0.32, -0.95, 0.64, 1.9, 0.22) : ctx.rect(-0.32, -0.95, 0.64, 1.9);
    ctx.fill(); ctx.stroke();
    // three lenses: red (top), amber, green
    const lenses = [['red', -0.58, '#ff4b3e'], ['amber', 0, '#ffc23d'], ['green', 0.58, '#4fe07a']];
    for (const [name, ly, c] of lenses) {
      const on = name === state;
      if (on) {
        ctx.save();
        ctx.globalAlpha = 0.35 * pulse;
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(0, ly, 0.55, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = on ? c : 'rgba(60, 70, 74, 0.75)';
      ctx.beginPath(); ctx.arc(0, ly, 0.22, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // ── FPV sprites ────────────────────────────────────────────────────────
  function fpvColor(proj, hex, fogK, shade = 1) {
    const [r, g, b] = hexRgb(hex);
    return proj.fogCss(clamp(r * shade, 0, 255), clamp(g * shade, 0, 255), clamp(b * shade, 0, 255), fogK);
  }

  function drawPedFPV(ctx, p, r, fwd, proj, time) {
    const x = proj.sxs(r, fwd);
    if (x < -120 || x > proj.w + 120) return;
    const pxm = proj.focal / fwd;
    const baseY = proj.sys(0, fwd);
    const fogK = clamp((fwd - 22) / 150, 0, 0.62);
    const u = pxm;
    const hgt = p.height;
    const moving = clamp(p.speed / 1.2, 0, 1);
    const ph = p.phase * (5.4 + p.speed * 2.2);
    const swing = Math.sin(ph) * 0.16 * moving;
    ctx.save();
    ctx.translate(x, baseY);
    // shadow
    ctx.fillStyle = 'rgba(2, 6, 8, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.34 * u, 0.11 * u, 0, 0, TAU);
    ctx.fill();
    // legs
    ctx.strokeStyle = fpvColor(proj, p.pants, fogK, 0.85);
    ctx.lineWidth = Math.max(1.5, 0.13 * u);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.06 * u, -0.82 * hgt * u);
    ctx.lineTo((-0.06 + swing * 0.5) * u, 0);
    ctx.moveTo(0.06 * u, -0.82 * hgt * u);
    ctx.lineTo((0.06 - swing * 0.5) * u, 0);
    ctx.stroke();
    // coat / torso
    ctx.fillStyle = fpvColor(proj, p.coat, fogK, 0.92);
    const torsoTop = -hgt * 0.83 * u;
    const shoulderW = 0.23 * u;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-shoulderW, torsoTop, shoulderW * 2, hgt * 0.42 * u, 0.1 * u);
    else ctx.rect(-shoulderW, torsoTop, shoulderW * 2, hgt * 0.42 * u);
    ctx.fill();
    // arms
    ctx.strokeStyle = fpvColor(proj, p.coat, fogK, 0.8);
    ctx.lineWidth = Math.max(1.4, 0.085 * u);
    ctx.beginPath();
    ctx.moveTo(-shoulderW, torsoTop + 0.06 * u);
    ctx.lineTo((-shoulderW - 0.07 * u), torsoTop + 0.36 * u + swing * 0.15 * u);
    ctx.moveTo(shoulderW, torsoTop + 0.06 * u);
    ctx.lineTo((shoulderW + 0.07 * u), torsoTop + 0.36 * u - swing * 0.15 * u);
    ctx.stroke();
    // bag
    if (p.bag) {
      ctx.fillStyle = fpvColor(proj, p.bag, fogK, 0.9);
      ctx.fillRect(shoulderW - 0.02 * u, torsoTop + 0.3 * u, 0.12 * u, 0.16 * u);
    }
    // head
    const headY = torsoTop - (hgt - 0.83 * hgt) * u * 0.5;
    const headR = 0.115 * u;
    ctx.fillStyle = fpvColor(proj, p.skin, fogK, 1);
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, TAU);
    ctx.fill();
    if (p.hat) {
      ctx.fillStyle = fpvColor(proj, '#2d3a4a', fogK, 1);
      ctx.beginPath();
      ctx.ellipse(0, headY - headR * 0.55, headR * 1.05, headR * 0.8, 0, 0, TAU);
      ctx.fill();
      ctx.fillRect(-headR * 1.35, headY - headR * 0.45, headR * 2.7, headR * 0.25);
    } else {
      ctx.fillStyle = fpvColor(proj, p.hair, fogK, 1);
      ctx.beginPath();
      ctx.arc(0, headY - headR * 0.2, headR * 0.98, Math.PI * 1.02, Math.PI * 1.98);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCarFPV(ctx, car, r, fwd, proj, time) {
    const x = proj.sxs(r, fwd);
    if (x < -140 || x > proj.w + 140) return;
    const pxm = proj.focal / fwd;
    const baseY = proj.sys(0, fwd);
    const fogK = clamp((fwd - 20) / 150, 0, 0.62);
    const u = pxm;
    if (u < 2) return;
    const w = car.width * u, bh = 0.72 * u, ch = 0.5 * u;
    ctx.save();
    ctx.translate(x, baseY);
    ctx.fillStyle = 'rgba(2, 6, 8, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.56, 0.12 * u, 0, 0, TAU);
    ctx.fill();
    // wheels
    ctx.fillStyle = '#0a0f11';
    ctx.fillRect(-w * 0.5, -0.1 * u, w * 0.2, 0.12 * u);
    ctx.fillRect(w * 0.3, -0.1 * u, w * 0.2, 0.12 * u);
    // body
    ctx.fillStyle = fpvColor(proj, car.color, fogK, 0.9);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w * 0.5, -(bh + 0.05 * u), w, bh, 0.12 * u);
    else ctx.rect(-w * 0.5, -(bh + 0.05 * u), w, bh);
    ctx.fill();
    // cabin
    ctx.fillStyle = fpvColor(proj, car.color, fogK, 0.72);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-w * 0.36, -(bh + ch), w * 0.72, ch + 0.1 * u, 0.1 * u);
    else ctx.rect(-w * 0.36, -(bh + ch), w * 0.72, ch + 0.1 * u);
    ctx.fill();
    // windscreen
    ctx.fillStyle = fpvColor(proj, '#1c2f38', fogK, 1);
    ctx.fillRect(-w * 0.27, -(bh + ch * 0.82), w * 0.54, ch * 0.5);
    // lights
    const glow = ctx.createRadialGradient(0, -(bh * 0.5), 0, 0, -(bh * 0.5), w * 0.8);
    glow.addColorStop(0, 'rgba(255, 238, 190, 0.28)');
    glow.addColorStop(1, 'rgba(255, 238, 190, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-w, -(bh + 0.2 * u), w * 2, bh + 0.2 * u);
    ctx.fillStyle = '#fff2c4';
    ctx.beginPath(); ctx.ellipse(-w * 0.34, -(bh * 0.52), 0.11 * u, 0.08 * u, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(w * 0.34, -(bh * 0.52), 0.11 * u, 0.08 * u, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8443a';
    ctx.beginPath(); ctx.ellipse(-w * 0.34, -0.14 * u, 0.08 * u, 0.055 * u, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(w * 0.34, -0.14 * u, 0.08 * u, 0.055 * u, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawSignalFPV(ctx, pole, r, fwd, proj, time) {
    const st = signalStateAt(time);
    const state = st[pole.group];
    const x = proj.sxs(r, fwd);
    if (x < -90 || x > proj.w + 90) return;
    const pxm = proj.focal / fwd;
    const baseY = proj.sys(0, fwd);
    const topY = proj.sys(3.5, fwd);
    if (baseY - topY < 8) return;
    const fogK = clamp((fwd - 20) / 150, 0, 0.55);
    const poleW = Math.max(1.4, 0.11 * pxm);
    ctx.save();
    // pole
    ctx.strokeStyle = fpvColor(proj, '#2a3338', fogK, 1);
    ctx.lineWidth = poleW;
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, topY);
    ctx.stroke();
    // head housing
    const headW = Math.max(5, 0.44 * pxm);
    const headH = Math.max(13, 1.15 * pxm);
    const hy = topY + headH * 0.15;
    ctx.fillStyle = fpvColor(proj, '#0d1417', fogK, 1);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - headW * 0.5, hy, headW, headH, headW * 0.25);
    else ctx.rect(x - headW * 0.5, hy, headW, headH);
    ctx.fill();
    ctx.strokeStyle = fpvColor(proj, '#9aa8a8', fogK, 0.8);
    ctx.lineWidth = Math.max(0.8, headW * 0.07);
    ctx.stroke();
    const lamps = [['red', hy + headH * 0.2, '#ff4b3e'], ['amber', hy + headH * 0.5, '#ffc23d'], ['green', hy + headH * 0.8, '#4fe07a']];
    for (const [name, ly, c] of lamps) {
      const on = name === state;
      if (on) {
        const R = headW * 1.5;
        const glow = ctx.createRadialGradient(x, ly, 0, x, ly, R);
        glow.addColorStop(0, c);
        glow.addColorStop(0.35, c);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, ly, R, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = on ? c : fpvColor(proj, '#3c474b', fogK, 1);
      ctx.beginPath();
      ctx.arc(x, ly, Math.max(1.6, headW * 0.28), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  HD.City = City;
  HD.signalStateAt = signalStateAt;
})();
