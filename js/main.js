/* Hrubieszów Drive — game loop, input, HUD & flow */
(() => {
  'use strict';
  const HD = window.HD;
  const { clamp, damp, fmtInt, fmtDist, fmtTime, roadDisplayName } = HD.util;
  const C = HD.C;
  const W = HD.world;
  const sound = HD.sound;

  const $ = (id) => document.getElementById(id);
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function boot() {
    const app = $('app');
    const gfx = HD.createGfx($('game'));
    const minimap = HD.createMinimap($('minimap'));

    const el = {
      app,
      hud: $('hud'),
      menu: $('overlay-menu'), pause: $('overlay-pause'), over: $('overlay-over'),
      modeLabel: $('mode-label'), missionCard: $('mission-card'), missionTag: $('mission-tag'),
      missionName: $('mission-name'), missionDist: $('mission-dist'), missionMeta: $('mission-meta'),
      timer: $('timer'), timerFill: $('timer-fill'), timerLabel: $('timer-label'), pursuitFill: $('pursuit-fill'),
      scoreLabel: $('score-label'), deliveriesLabel: $('deliveries-label'),
      score: $('score'), deliveries: $('deliveries'),
      speed: $('speed'), gear: $('gear'), speedFill: $('speed-fill'), street: $('street'), speedCard: $('speed-card'),
      odo: $('odo'), minimapCard: $('minimap-card'),
      offroad: $('offroad-warn'), hint: $('controls-hint'), toast: $('toast'),
      targetBadge: $('target-badge'), tbTag: $('tb-tag'), tbName: $('tb-name'), tbDist: $('tb-dist'),
      btnSound: $('btn-sound'), btnPause: $('btn-pause'), btnCam: $('btn-cam'), camLabel: $('cam-label'), soundLabel: $('sound-label'),
      btnView: $('btn-view'), viewLabel: $('view-label'),
      btnStart: $('btn-start'), btnPolice: $('btn-police'), btnFree: $('btn-free'),
      btnResume: $('btn-resume'), btnPauseRestart: $('btn-pause-restart'), btnPauseMenu: $('btn-pause-menu'),
      pauseCopy: $('pause-copy'), pauseKicker: $('pause-kicker'),
      overKicker: $('over-kicker'), overTitle: $('over-title'), overScoreLabel: $('over-score-label'),
      overStat1Label: $('over-stat1-label'), overStat4Label: $('over-stat4-label'),
      overScore: $('over-score'), newBest: $('new-best'), overDeliveries: $('over-deliveries'),
      overDistance: $('over-distance'), overTop: $('over-top'), overBest: $('over-best'),
      btnAgain: $('btn-again'), btnOverFree: $('btn-over-free'), btnOverMenu: $('btn-over-menu'),
      briefBest: $('brief-best'), briefPoliceBest: $('brief-police-best'),
      briefStreets: $('brief-streets'), briefPlaces: $('brief-places'),
      touch: $('touch'),
    };

    // Static menu facts come straight from the generated map data.
    el.briefStreets.textContent = String(new Set(W.roads.map((r) => r.name).filter(Boolean)).size);
    el.briefPlaces.textContent = String(W.places.length);

    // ── persistent best + settings ─────────────────────────────────────────
    let best = { score: 0, deliveries: 0 };
    try {
      const raw = localStorage.getItem(C.BEST_KEY);
      if (raw) {
        const b = JSON.parse(raw);
        if (b && Number.isFinite(b.score)) best = { score: Math.max(0, b.score), deliveries: Number(b.deliveries) || 0 };
      }
    } catch (_) { /* ignore */ }
    const saveBest = () => { try { localStorage.setItem(C.BEST_KEY, JSON.stringify(best)); } catch (_) { /* ignore */ } };
    let bestPolice = { score: 0, timeLeft: 0 };
    try {
      const raw = localStorage.getItem(C.POLICE_BEST_KEY);
      if (raw) {
        const b = JSON.parse(raw);
        if (b && Number.isFinite(b.score)) bestPolice = { score: Math.max(0, b.score), timeLeft: Number(b.timeLeft) || 0 };
      }
    } catch (_) { /* ignore */ }
    const saveBestPolice = () => { try { localStorage.setItem(C.POLICE_BEST_KEY, JSON.stringify(bestPolice)); } catch (_) { /* ignore */ } };

    // ── state ──────────────────────────────────────────────────────────────
    const game = {
      state: 'menu', mode: 'menu', phase: null, target: null, targetPlace: null,
      score: 0, deliveries: 0, ramHits: 0, timeLeft: C.SHIFT_START, route: null, routeDist: 0, legDist: 0,
      time: 0, shake: 0, timeScale: 1, suspect: null,
      car: { x: W.startPoint.x, y: W.startPoint.y, h: W.startPoint.heading, vx: 0, vy: 0, steer: 0, speed: 0, vf: 0, braking: false, drifting: false, offroad: false, near: null },
      cam: { x: 0, y: 0, zoom: 2.6, rot: 0 }, view: 'top',
      skids: [], particles: [], bursts: [],
      stats: { distance: 0, topSpeed: 0 },
      _badgeOff: null, _offroadShown: false, _low: false,
    };
    const keys = { gas: false, brake: false, left: false, right: false, hand: false };
    const txtCache = new WeakMap();
    const setText = (node, val) => { if (txtCache.get(node) !== val) { txtCache.set(node, val); node.textContent = val; } };
    let badgeWidth = 220;
    let minimapRect = { left: 0, top: 0, right: 0, bottom: 0 };
    let speedRect = { left: 0, top: 0, right: 0, bottom: 0 };
    let hintTimer = 0, toastTimer = 0, attractT = 0, lastFrame = performance.now();

    // ── camera ─────────────────────────────────────────────────────────────
    let camMode = 'heading';
    try {
      const savedCam = localStorage.getItem(C.CAM_KEY);
      if (savedCam === 'north') camMode = 'north';
    } catch (_) { /* ignore */ }
    const dampAngle = (cur, target, lambda, dt) => {
      const d = Math.atan2(Math.sin(target - cur), Math.cos(target - cur));
      return cur + d * (1 - Math.exp(-lambda * dt));
    };
    const desiredCamRot = () => (camMode === 'heading' ? -Math.PI / 2 - game.car.h : 0);
    const updateCamButton = () => {
      if (el.camLabel) el.camLabel.textContent = camMode === 'heading' ? 'CAR UP' : 'NORTH UP';
    };
    const toggleCamera = () => {
      camMode = camMode === 'heading' ? 'north' : 'heading';
      try { localStorage.setItem(C.CAM_KEY, camMode); } catch (_) { /* ignore */ }
      updateCamButton();
    };
    // View mode: top-down map camera or first-person driver camera.
    let viewMode = 'top';
    try {
      if (localStorage.getItem(C.VIEW_KEY) === 'fpv') viewMode = 'fpv';
    } catch (_) { /* ignore */ }
    game.view = viewMode;
    const updateViewButton = () => {
      if (el.viewLabel) el.viewLabel.textContent = viewMode === 'fpv' ? 'FPV VIEW' : 'TOP VIEW';
      if (el.btnView) {
        el.btnView.classList.toggle('active', viewMode === 'fpv');
        el.btnView.setAttribute('aria-pressed', viewMode === 'fpv' ? 'true' : 'false');
      }
    };
    const toggleView = () => {
      viewMode = viewMode === 'fpv' ? 'top' : 'fpv';
      game.view = viewMode;
      try { localStorage.setItem(C.VIEW_KEY, viewMode); } catch (_) { /* ignore */ }
      updateViewButton();
      if (game.state !== 'menu') {
        showToast(viewMode === 'fpv'
          ? '<strong>FIRST-PERSON VIEW</strong><span>Driver camera — press <b>V</b> for top-down</span>'
          : '<strong>TOP-DOWN VIEW</strong><span>Map camera — press <b>V</b> for first person</span>', '', 1700);
      }
    };
    const ZOOM_STEP = 1.65, ZOOM_MAX = 2.2;
    let zoomMult = 1;
    const zoomBase = () => clamp(Math.min(window.innerWidth / 1240, window.innerHeight / 760), 0.58, 1.25);
    const fitZoomForRotation = (rot) => {
      const b = W.bounds, mw = b.maxX - b.minX, mh = b.maxY - b.minY;
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      const needW = mw * c + mh * s, needH = mw * s + mh * c;
      return Math.min(gfx.w / (needW * 1.04), gfx.h / (needH * 1.04));
    };
    // Smallest multiplier that fits the whole town at any map rotation.
    const minZoomMult = () => {
      const b = W.bounds;
      const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY);
      const fit = Math.min(gfx.w, gfx.h) / (diag * 1.04);
      return clamp(fit / (zoomBase() * 5.4), 0.01, 0.5);
    };
    const activeZoom = () => {
      const min = minZoomMult();
      if (zoomMult <= min + 1e-4) return fitZoomForRotation(game.cam.rot || 0) / (zoomBase() * 5.4);
      return zoomMult;
    };
    const zoomToast = () => {
      const atMin = zoomMult <= minZoomMult() + 1e-4;
      const label = atMin ? 'WHOLE TOWN' : `${Math.round(zoomMult * 100)}%`;
      showToast(`<strong>ZOOM</strong><span>${label}</span>`, '', 900);
    };
    const changeZoom = (dir) => {
      const min = minZoomMult();
      const cur = clamp(zoomMult, min, ZOOM_MAX);
      const next = dir < 0 ? Math.max(min, cur / ZOOM_STEP) : Math.min(ZOOM_MAX, cur * ZOOM_STEP);
      zoomMult = next;
      zoomToast();
    };
    const resetZoom = () => {
      zoomMult = 1;
      zoomToast();
    };
    const clampCameraToTown = () => {
      const b = W.bounds;
      const halfW = gfx.w / 2 / game.cam.zoom, halfH = gfx.h / 2 / game.cam.zoom;
      const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
      game.cam.x = halfW * 2 >= b.maxX - b.minX ? cx : clamp(game.cam.x, b.minX + halfW, b.maxX - halfW);
      game.cam.y = halfH * 2 >= b.maxY - b.minY ? cy : clamp(game.cam.y, b.minY + halfH, b.maxY - halfH);
    };
    const snapAttractCamera = () => {
      game.cam.zoom = zoomBase() * 2.02;
      game.cam.x = 300 + Math.sin(attractT * 0.055) * 260;
      game.cam.y = 20 + Math.cos(attractT * 0.045) * 190;
      game.cam.rot = 0;
    };
    const updateAttractCamera = (dt) => {
      game.cam.x = damp(game.cam.x, 300 + Math.sin(attractT * 0.055) * 260 + Math.sin(attractT * 0.13) * 30, 1.2, dt);
      game.cam.y = damp(game.cam.y, 20 + Math.cos(attractT * 0.045) * 190, 1.2, dt);
      game.cam.zoom = damp(game.cam.zoom, zoomBase() * 2.02, 1.4, dt);
      game.cam.rot = dampAngle(game.cam.rot, 0, 4, dt);
    };
    const snapCamera = () => {
      game.cam.x = game.car.x; game.cam.y = game.car.y;
      game.cam.rot = desiredCamRot();
      game.cam.zoom = zoomBase() * 5.4 * activeZoom();
      clampCameraToTown();
    };
    const updateCamera = (dt) => {
      const car = game.car;
      game.cam.x = damp(game.cam.x, car.x + car.vx * 0.52, 3.8, dt);
      game.cam.y = damp(game.cam.y, car.y + car.vy * 0.52, 3.8, dt);
      game.cam.rot = dampAngle(game.cam.rot, desiredCamRot(), 7, dt);
      const targetZoom = zoomBase() * (5.4 - 1.4 * clamp(car.speed / C.MAX_SPEED, 0, 1)) * activeZoom();
      game.cam.zoom = damp(game.cam.zoom, targetZoom, 2.3, dt);
      clampCameraToTown();
      const targetShake = car.offroad ? clamp(car.speed * 0.08, 0.3, 2.2) : 0;
      game.shake = game.shake > targetShake ? Math.max(targetShake, game.shake - dt * 32) : damp(game.shake, targetShake, 6, dt);
    };

    // ── toast ──────────────────────────────────────────────────────────────
    function showToast(html, cls = '', duration = 2400) {
      clearTimeout(toastTimer);
      el.toast.classList.remove('show');
      void el.toast.offsetWidth;
      el.toast.innerHTML = html;
      el.toast.className = `toast show ${cls}`.trim();
      toastTimer = setTimeout(() => el.toast.classList.remove('show'), duration);
    }
    const hideToast = () => { clearTimeout(toastTimer); el.toast.classList.remove('show'); };

    // ── best / labels ──────────────────────────────────────────────────────
    function updateBestUi() {
      el.briefBest.textContent = best.score > 0 ? `${fmtInt(best.score)} pts · ${best.deliveries} drops` : '—';
      el.briefPoliceBest.textContent = bestPolice.score > 0 ? `${fmtInt(bestPolice.score)} pts · ${fmtTime(bestPolice.timeLeft)} left` : '—';
      if (game.mode === 'police') el.overBest.textContent = fmtInt(bestPolice.score);
      else el.overBest.textContent = fmtInt(best.score);
    }

    function measureUi() {
      const mm = el.minimapCard.getBoundingClientRect();
      minimapRect = { left: mm.left, top: mm.top, right: mm.right, bottom: mm.bottom };
      const sr = el.speedCard.getBoundingClientRect();
      speedRect = { left: sr.left, top: sr.top, right: sr.right, bottom: sr.bottom };
      badgeWidth = el.targetBadge.offsetWidth || badgeWidth;
    }

    function hideBadge() {
      el.targetBadge.classList.remove('visible', 'offscreen');
      game._badgeOff = null;
    }

    // ── mission selection ──────────────────────────────────────────────────
    function choosePickup(excludeIndex = -1) {
      const near = W.nearestRoad(game.car.x, game.car.y, 12);
      if (!near) return false;
      const from = { x: near.qx, y: near.qy, segId: near.segId };
      const extra = Math.hypot(near.qx - game.car.x, near.qy - game.car.y);
      const opts = [];
      for (let i = 0; i < W.places.length; i++) {
        if (i === excludeIndex) continue;
        const p = W.places[i];
        const r = W.findRoute(from, p);
        if (!r) continue;
        const dist = extra + r.dist;
        if (dist < 110) continue;
        opts.push({ i, dist, points: r.points });
      }
      if (!opts.length) return false;
      let pool = opts.filter((o) => o.dist >= 130 && o.dist <= 620);
      if (!pool.length) pool = opts.filter((o) => o.dist <= 900);
      if (!pool.length) pool = opts;
      let pick = null, bestScore = Infinity;
      for (const o of pool) {
        const sc = Math.abs(o.dist - 300) + Math.random() * 140;
        if (sc < bestScore) { bestScore = sc; pick = o; }
      }
      game.target = pick.i;
      game.targetPlace = W.places[pick.i];
      game.phase = 'pickup';
      game.legDist = pick.dist;
      game.route = [[game.car.x, game.car.y], ...pick.points];
      game.routeDist = pick.dist;
      return true;
    }

    function chooseDropoff() {
      const from = game.targetPlace;
      const opts = [];
      for (let i = 0; i < W.places.length; i++) {
        if (i === game.target) continue;
        const p = W.places[i];
        const r = W.findRoute(from, p);
        if (!r || r.dist < 180) continue;
        opts.push({ i, dist: r.dist, points: r.points });
      }
      if (!opts.length) return false;
      let pool = opts.filter((o) => o.dist >= 320 && o.dist <= 1050);
      if (!pool.length) pool = opts.filter((o) => o.dist >= 220);
      if (!pool.length) pool = opts;
      let pick = null, bestScore = Infinity;
      for (const o of pool) {
        const sc = Math.abs(o.dist - 650) + Math.random() * 180;
        if (sc < bestScore) { bestScore = sc; pick = o; }
      }
      game.target = pick.i;
      game.targetPlace = W.places[pick.i];
      game.phase = 'carry';
      game.legDist = pick.dist;
      game.route = [[from.x, from.y], ...pick.points];
      game.routeDist = pick.dist;
      return true;
    }

    function recalcRoute() {
      if (game.mode === 'police' && game.suspect) {
        const near = W.nearestRoad(game.car.x, game.car.y, 12);
        const sn = W.nearestRoad(game.suspect.x, game.suspect.y, 12);
        if (!near || !sn) return;
        const r = W.findRoute(
          { x: near.qx, y: near.qy, segId: near.segId },
          { x: sn.qx, y: sn.qy, segId: sn.segId },
        );
        if (!r) return;
        game.route = [[game.car.x, game.car.y], ...r.points];
        game.routeDist = r.dist + Math.hypot(near.qx - game.car.x, near.qy - game.car.y);
        return;
      }
      if (game.mode !== 'shift' || !game.targetPlace) return;
      const near = W.nearestRoad(game.car.x, game.car.y, 12);
      if (!near) return;
      const r = W.findRoute({ x: near.qx, y: near.qy, segId: near.segId }, game.targetPlace);
      if (!r) return;
      game.route = [[game.car.x, game.car.y], ...r.points];
      game.routeDist = r.dist + Math.hypot(near.qx - game.car.x, near.qy - game.car.y);
    }

    function refreshMission() {
      const shift = game.mode === 'shift';
      const police = game.mode === 'police';
      const low = (shift || police) && game.timeLeft <= 15;
      game._low = low;
      if (police) {
        el.missionCard.className = `mission-card police${low ? ' low' : ''}`;
        el.missionTag.textContent = 'SUSPECT';
        el.missionName.textContent = game.suspect ? 'Getaway car' : '—';
        setText(el.tbTag, 'SUSPECT');
        setText(el.tbName, 'Getaway car');
        el.targetBadge.classList.remove('carry', 'pickup');
        el.targetBadge.classList.add('police');
        badgeWidth = el.targetBadge.offsetWidth || badgeWidth;
        return;
      }
      el.targetBadge.classList.remove('police');
      if (!shift) {
        el.missionCard.className = 'mission-card free';
        el.missionTag.textContent = 'FREE ROAM';
        el.missionName.textContent = 'Explore Hrubieszów';
        el.targetBadge.classList.remove('carry', 'pickup');
        return;
      }
      const carry = game.phase === 'carry';
      el.missionCard.className = `mission-card ${carry ? 'carry' : 'pickup'}${low ? ' low' : ''}`;
      el.missionTag.textContent = carry ? 'DROP OFF' : 'PICK UP';
      el.missionName.textContent = game.targetPlace ? game.targetPlace.name : '—';
      setText(el.tbTag, carry ? 'DROP OFF' : 'PICK UP');
      setText(el.tbName, game.targetPlace ? game.targetPlace.name : '');
      el.targetBadge.classList.toggle('carry', carry);
      el.targetBadge.classList.toggle('pickup', !carry);
      badgeWidth = el.targetBadge.offsetWidth || badgeWidth;
    }

    // ── particles, skids ───────────────────────────────────────────────────
    function spawnSparks(x, y, count, color = '#ffd27a', speed = 11) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.3 + Math.random() * 0.7);
        game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.25 + Math.random() * 0.35, maxLife: 0.6, size: 0.16 + Math.random() * 0.2, color, alpha: 1 });
      }
      if (game.particles.length > 220) game.particles.splice(0, game.particles.length - 220);
    }
    function spawnDust(x, y, vx, vy, car) {
      game.particles.push({
        x: x + (Math.random() - 0.5) * 1.5, y: y + (Math.random() - 0.5) * 1.5,
        vx: -vx * 0.25 + (Math.random() - 0.5) * 3 + car.vx * 0.15,
        vy: -vy * 0.25 + (Math.random() - 0.5) * 3 + car.vy * 0.15,
        life: 0.5 + Math.random() * 0.6, maxLife: 1.1, size: 0.55 + Math.random() * 0.7, color: '#b7a37d', alpha: 0.32,
      });
    }
    function updateParticles(dt) {
      const ps = game.particles;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life -= dt;
        if (p.life <= 0) { ps.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const drag = Math.exp(-2.6 * dt);
        p.vx *= drag;
        p.vy *= drag;
      }
      if (game.bursts.length) game.bursts = game.bursts.filter((b) => game.time - b.t < 1.1);
    }

    // ── sound button ───────────────────────────────────────────────────────
    function updateSoundButton() {
      el.btnSound.classList.toggle('muted', sound.muted);
      el.btnSound.setAttribute('aria-pressed', sound.muted ? 'true' : 'false');
      el.btnSound.title = sound.muted ? 'Unmute (M)' : 'Mute (M)';
      setText(el.soundLabel, sound.muted ? 'MUTED' : 'SOUND ON');
    }
    function toggleSound() {
      sound.ensure();
      sound.setMuted(!sound.muted);
      updateSoundButton();
      if (!sound.muted) sound.click();
    }

    // ── car physics ────────────────────────────────────────────────────────
    function updateCarPhysics(dt) {
      const car = game.car, k = keys;
      let c = Math.cos(car.h), s = Math.sin(car.h);
      let vf = car.vx * c + car.vy * s;
      let rx = -s, ry = c;
      let vr = car.vx * rx + car.vy * ry;

      const near = W.nearestRoad(car.x, car.y, 3);
      car.near = near;
      const onRoad = near ? near.onRoad : false;
      if (!onRoad !== car.offroad) car.offroad = !onRoad;

      const speedAbs = Math.min(C.MAX_SPEED, Math.abs(vf));
      const limit = 0.56 / (1 + speedAbs * 0.16 + speedAbs * speedAbs * 0.004);
      const steerTarget = ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * limit;
      car.steer = damp(car.steer, steerTarget, 9, dt);

      // Yaw from the bicycle model, then express the old velocity in the new frame.
      // A turn that would swing the body into a building is refused, so the car can
      // scrape along walls instead of rotating into them and getting wedged.
      const yawRate = (vf / C.WHEELBASE) * Math.tan(car.steer) * (k.hand ? 1.18 : 1);
      const newH = car.h + yawRate * dt;
      if (!W.hitsBuilding(car.x, car.y, newH)) car.h = newH;
      c = Math.cos(car.h); s = Math.sin(car.h); rx = -s; ry = c;
      vf = car.vx * c + car.vy * s;
      vr = car.vx * rx + car.vy * ry;

      const thr = k.gas ? 1 : 0, brk = k.brake ? 1 : 0;
      let accel = 0;
      if (thr) {
        if (vf < -0.8) accel += 22;
        else {
          const t = clamp(vf / C.MAX_SPEED, 0, 1);
          accel += 12.5 * (1 - t * 0.72);
        }
      }
      if (brk) {
        if (vf > 0.8) accel -= 24;
        else {
          const t = clamp(-vf / 11, 0, 1);
          accel -= 7.6 * (1 - t * 0.85);
        }
      }
      if (k.hand) accel -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 7.5);

      let drag = 0.42 + 0.092 * Math.abs(vf);
      if (!onRoad) { accel *= 0.5; drag *= 2.15; }
      vf += accel * dt;
      const dv = drag * dt;
      vf = Math.abs(vf) <= dv ? 0 : vf - Math.sign(vf) * dv;
      const cap = onRoad ? C.MAX_SPEED : 11.5;
      if (vf > cap) vf = Math.max(cap, vf - 28 * dt);
      if (vf < -11.5) vf = Math.min(-11.5, vf + 28 * dt);

      const grip = k.hand ? 1.15 : onRoad ? 8.8 : 4.8;
      vr *= Math.exp(-grip * dt);

      car.vx = c * vf + rx * vr;
      car.vy = s * vf + ry * vr;
      car.braking = !!(brk || k.hand);
      car.drifting = Math.abs(vr) > 3.2 && Math.abs(vf) > 4;

      // Move, blocked by buildings and the playable edge.
      const nx = car.x + car.vx * dt, ny = car.y + car.vy * dt;
      let px = nx, py = ny;
      if (W.hitsBuilding(nx, ny, car.h)) {
        let slid = false;
        if (!W.hitsBuilding(nx, car.y, car.h)) { px = nx; py = car.y; car.vy *= -0.2; slid = true; }
        else if (!W.hitsBuilding(car.x, ny, car.h)) { px = car.x; py = ny; car.vx *= -0.2; slid = true; }
        else { px = car.x; py = car.y; car.vx *= -0.2; car.vy *= -0.2; }
        car.vx *= 0.55; car.vy *= 0.55;
        game.shake = Math.max(game.shake, slid ? 5 : 10);
        if (game.time - game._crashAt > 0.35) {
          game._crashAt = game.time;
          sound.crash();
          spawnSparks(car.x + c * 1.9, car.y + s * 1.9, slid ? 6 : 12);
        }
      }
      {
        const minX = W.bounds.minX + 18, maxX = W.bounds.maxX - 18;
        const minY = W.bounds.minY + 18, maxY = W.bounds.maxY - 18;
        let cx = px, cy = py, edge = false;
        if (cx < minX) { cx = minX; if (car.vx < 0) car.vx = 0; edge = true; }
        else if (cx > maxX) { cx = maxX; if (car.vx > 0) car.vx = 0; edge = true; }
        if (cy < minY) { cy = minY; if (car.vy < 0) car.vy = 0; edge = true; }
        else if (cy > maxY) { cy = maxY; if (car.vy > 0) car.vy = 0; edge = true; }
        if (edge && game.time - (game._edgeAt || -10) > 2.6) {
          game._edgeAt = game.time;
          car.vx *= 0.5; car.vy *= 0.5;
          showToast('<strong>EDGE OF TOWN</strong><span>Turn back into Hrubieszów</span>', 'warn', 1600);
        }
        car.x = cx; car.y = cy;
      }

      car.speed = Math.hypot(car.vx, car.vy);
      car.vf = car.vx * c + car.vy * s;
      car.offroad = !onRoad;

      // Stats.
      const moved = Math.hypot(car.x - game._lastX, car.y - game._lastY);
      if (moved < 6) game.stats.distance += moved;
      game._lastX = car.x; game._lastY = car.y;
      const kmh = car.speed * 3.6;
      if (kmh > game.stats.topSpeed) game.stats.topSpeed = kmh;

      // Skid marks from both rear wheels.
      const skidding = (car.drifting && Math.abs(vf) > 4 && onRoad) || (k.hand && car.speed > 6) || (brk && car.speed > 16 && !onRoad);
      if (skidding) {
        const rearX = car.x - c * 1.32, rearY = car.y - s * 1.32;
        const wl = { x: rearX - rx * 0.78, y: rearY - ry * 0.78 };
        const wr = { x: rearX + rx * 0.78, y: rearY + ry * 0.78 };
        const prev = game._skidPrev;
        if (prev) {
          game.skids.push([prev.l.x, prev.l.y, wl.x, wl.y, game.time], [prev.r.x, prev.r.y, wr.x, wr.y, game.time]);
        }
        game._skidPrev = { l: wl, r: wr };
      } else {
        game._skidPrev = null;
      }

      // Dust trail when off the tarmac.
      if (!onRoad && car.speed > 3.2) {
        game._dustAcc = (game._dustAcc || 0) + dt * Math.min(26, car.speed * 1.6);
        while (game._dustAcc >= 1) {
          game._dustAcc -= 1;
          spawnDust(car.x - c * 1.5, car.y - s * 1.5, car.vx, car.vy, car);
        }
      } else {
        game._dustAcc = 0;
      }
    }

    // ── pickup / delivery ──────────────────────────────────────────────────
    function checkTarget() {
      if (game.mode !== 'shift' || !game.targetPlace) return;
      const p = game.targetPlace;
      if (Math.hypot(game.car.x - p.x, game.car.y - p.y) > C.PICKUP_RADIUS) return;

      if (game.phase === 'pickup') {
        const picked = p;
        if (!chooseDropoff()) return;
        refreshMission();
        recalcRoute();
        game._routeTimer = 0.4;
        game.bursts.push({ x: picked.x, y: picked.y, t: game.time, color: '#ffc857' });
        sound.pickup();
        showToast(`<strong>PARCEL COLLECTED</strong><span>Deliver to <b>${escapeHtml(game.targetPlace.name)}</b></span>`, 'cyan', 2600);
        return;
      }

      // Delivery!
      const dropped = p;
      const leg = game.legDist || 500;
      const timeBefore = Math.max(0, game.timeLeft);
      const bonusTime = Math.round(30 + Math.min(leg, 1600) / 50);
      const earned = Math.round(120 + leg * 0.45 + timeBefore * 1.5);
      game.timeLeft += bonusTime;
      game.deliveries += 1;
      game.score += earned;
      game.lastDropIndex = game.target;
      setText(el.score, fmtInt(game.score));
      setText(el.deliveries, String(game.deliveries));
      game.bursts.push({ x: dropped.x, y: dropped.y, t: game.time, color: '#5de4d3' });
      spawnSparks(dropped.x, dropped.y, 16, '#5de4d3', 7);
      sound.deliver();
      showToast(`<strong>DELIVERED</strong><span class="pts">+${fmtInt(earned)} pts</span><span class="time">+${bonusTime}s</span><span>· ${escapeHtml(dropped.name)}</span>`, 'good', 2800);

      if (!choosePickup(game.lastDropIndex)) {
        refreshMission();
        return;
      }
      refreshMission();
      recalcRoute();
      game._routeTimer = 0.4;
    }

    // ── police pursuit ─────────────────────────────────────────────────────
    const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

    function snapPoint(x, y, ring = 8) {
      const n = W.nearestRoad(x, y, ring);
      if (!n) return null;
      return { x: n.qx, y: n.qy, segId: n.segId, heading: n.heading };
    }

    function chooseSuspectSpawn() {
      const from = W.startPoint;
      const opts = [];
      for (let i = 0; i < W.places.length; i++) {
        const p = W.places[i];
        const r = W.findRoute(from, p);
        if (!r) continue;
        if (r.dist < 120 || r.dist > 900) continue;
        opts.push({ i, p, dist: r.dist });
      }
      if (!opts.length) {
        for (let i = 0; i < W.places.length; i++) {
          const p = W.places[i];
          const r = W.findRoute(from, p);
          if (r && r.dist >= 60) opts.push({ i, p, dist: r.dist });
        }
      }
      if (!opts.length) return null;
      const pool = opts.filter((o) => o.dist >= 180 && o.dist <= 540);
      const list = pool.length ? pool : opts;
      const pick = list[Math.floor(Math.random() * list.length)];
      const snap = snapPoint(pick.p.x, pick.p.y, 8);
      if (!snap) return null;
      return { ...snap, name: pick.p.name, placeIndex: pick.i };
    }

    function pickSuspectDestination(suspect) {
      const fromSnap = snapPoint(suspect.x, suspect.y, 8);
      if (!fromSnap) return false;
      const opts = [];
      for (let i = 0; i < W.places.length; i++) {
        if (i === suspect.destIndex) continue;
        const p = W.places[i];
        if (Math.hypot(p.x - suspect.x, p.y - suspect.y) < 90) continue;
        const snap = snapPoint(p.x, p.y, 6);
        if (!snap) continue;
        const r = W.findRoute(fromSnap, snap);
        if (!r || r.dist < 120) continue;
        const awayFromCop = Math.hypot(p.x - game.car.x, p.y - game.car.y);
        opts.push({ i, snap, points: r.points, score: r.dist + awayFromCop * 0.45 + Math.random() * 260 });
      }
      if (!opts.length) return false;
      opts.sort((a, b) => b.score - a.score);
      const pick = opts[Math.floor(Math.random() * Math.min(4, opts.length))];
      suspect.route = [[suspect.x, suspect.y], ...pick.points];
      suspect.routeIdx = 1;
      suspect.destIndex = pick.i;
      suspect.destX = pick.snap.x;
      suspect.destY = pick.snap.y;
      return true;
    }

    function spawnSuspect() {
      const sp = chooseSuspectSpawn();
      if (!sp) return null;
      const suspect = {
        x: sp.x, y: sp.y, h: sp.heading, vx: 0, vy: 0, speed: 0, steer: 0,
        braking: false, drifting: false, offroad: false,
        route: null, routeIdx: 1, destIndex: -1, destX: sp.x, destY: sp.y,
        health: 100, maxHealth: 100, stagger: 0, hitCooldown: 0, rerouteTimer: 0, smokeAcc: 0, _boxed: 0,
        name: 'Getaway car',
      };
      pickSuspectDestination(suspect);
      if (!suspect.route) suspect.route = [[suspect.x, suspect.y]];
      if (suspect.route[1]) {
        const wp = suspect.route[1];
        suspect.h = Math.atan2(wp[1] - suspect.y, wp[0] - suspect.x);
      }
      return suspect;
    }

    function updateSuspect(dt) {
      const s = game.suspect, car = game.car;
      if (!s) return;
      s.hitCooldown = Math.max(0, s.hitCooldown - dt);
      s.stagger = Math.max(0, s.stagger - dt);
      s.rerouteTimer -= dt;
      if (s.rerouteTimer <= 0) {
        s.rerouteTimer = 5 + Math.random() * 3;
        if (s.routeIdx >= s.route.length - 1) pickSuspectDestination(s);
      }
      let wp = s.route && s.route[s.routeIdx];
      if (!wp) {
        pickSuspectDestination(s);
        wp = s.route && s.route[s.routeIdx];
      }
      if (!wp) { s.speed = damp(s.speed, 0, 3, dt); return; }
      let dx = wp[0] - s.x, dy = wp[1] - s.y;
      let dist = Math.hypot(dx, dy);
      while (dist < 5 && s.routeIdx < s.route.length - 1) {
        s.routeIdx++;
        wp = s.route[s.routeIdx];
        dx = wp[0] - s.x; dy = wp[1] - s.y;
        dist = Math.hypot(dx, dy);
      }
      if (s.routeIdx >= s.route.length - 1 && dist < 5) {
        if (pickSuspectDestination(s) && s.route[1]) {
          wp = s.route[1];
          dx = wp[0] - s.x; dy = wp[1] - s.y; dist = Math.hypot(dx, dy);
        }
      }
      const desired = Math.atan2(dy, dx);
      const diff = wrapAngle(desired - s.h);
      const maxTurn = (4.4 + (s.speed < 8 ? 1.5 : 0)) * dt;
      s.h = wrapAngle(s.h + clamp(diff, -maxTurn, maxTurn));

      // Ease off for corners and apply light rubber-banding so the chase stays close.
      let targetSpeed = 24;
      if (s.route[s.routeIdx + 1]) {
        const n = s.route[s.routeIdx + 1];
        const a1 = Math.atan2(dy, dx);
        const a2 = Math.atan2(n[1] - wp[1], n[0] - wp[0]);
        const turn = Math.abs(wrapAngle(a2 - a1));
        if (turn > 0.55) targetSpeed = 13.5;
        if (turn > 1.1) targetSpeed = 9.5;
        if (turn > 0.55 && dist < 18) targetSpeed = Math.min(targetSpeed, 10.5);
      }
      if (Math.abs(diff) > 0.65) targetSpeed = Math.min(targetSpeed, 13.5);
      const copDist = Math.hypot(car.x - s.x, car.y - s.y);
      if (copDist > 150) targetSpeed *= 0.78;
      if (copDist > 300) targetSpeed *= 0.65;
      if (s.stagger > 0) targetSpeed *= 0.22;
      if (s.health < 45) targetSpeed *= 0.88;

      s.speed = damp(s.speed, targetSpeed, s.stagger > 0 ? 7 : 2.1, dt);
      const c = Math.cos(s.h), sn = Math.sin(s.h);
      s.vx = c * s.speed;
      s.vy = sn * s.speed;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const nextWp = s.route[s.routeIdx + 1];
      s.braking = s.stagger > 0 || !!(nextWp && dist < 14 && s.speed > 11);
      s.drifting = Math.abs(diff) > 0.35 && s.speed > 10;
      const b = W.bounds;
      s.x = clamp(s.x, b.minX + 24, b.maxX - 24);
      s.y = clamp(s.y, b.minY + 24, b.maxY - 24);

      // Tyre / damage smoke.
      if (s.stagger > 0 || s.health < 50) {
        s.smokeAcc += dt * (s.stagger > 0 ? 26 : 10);
        while (s.smokeAcc >= 1) {
          s.smokeAcc -= 1;
          game.particles.push({
            x: s.x - c * 1.7 + (Math.random() - 0.5) * 1.2,
            y: s.y - sn * 1.7 + (Math.random() - 0.5) * 1.2,
            vx: (Math.random() - 0.5) * 2.4 - s.vx * 0.1,
            vy: (Math.random() - 0.5) * 2.4 - s.vy * 0.1,
            life: 0.7 + Math.random() * 0.5, maxLife: 1.2,
            size: 0.6 + Math.random() * 0.7,
            color: s.health < 25 ? '#6f6a63' : '#8f9894', alpha: 0.36,
          });
        }
        if (game.particles.length > 260) game.particles.splice(0, game.particles.length - 260);
      }
    }

    function updatePoliceCollision(dt) {
      const s = game.suspect, car = game.car;
      if (!s) return;
      const dx = s.x - car.x, dy = s.y - car.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 3.85;
      if (dist >= 6.2) s._boxed = 0;

      if (dist < minDist && dist > 1e-4) {
        const nx = dx / dist, ny = dy / dist;
        const overlap = minDist - dist;
        const sx = s.x + nx * overlap * 0.75, sy = s.y + ny * overlap * 0.75;
        if (!W.hitsBuilding(sx, sy, s.h)) { s.x = sx; s.y = sy; }
        const cx = car.x - nx * overlap * 0.35, cy = car.y - ny * overlap * 0.35;
        if (!W.hitsBuilding(cx, cy, car.h)) { car.x = cx; car.y = cy; }

        if (s.hitCooldown <= 0) {
          const copClose = -(car.vx * nx + car.vy * ny);
          const susAway = s.vx * nx + s.vy * ny;
          const impact = Math.max(copClose - susAway, Math.hypot(car.vx - s.vx, car.vy - s.vy) * 0.5);
          if (car.speed >= 2.2 || impact >= 2.2) {
            s.hitCooldown = 0.42;
            const dmg = Math.round(clamp(10 + impact * 1.75 + car.speed * 0.35, 12, 40));
            s.health = Math.max(0, s.health - dmg);
            s.stagger = 0.75;
            s.speed *= 0.28;
            s.vx *= 0.35;
            s.vy *= 0.35;
            game.ramHits += 1;
            game.score = game.ramHits * 50;
            setText(el.score, fmtInt(game.score));
            setText(el.deliveries, String(game.ramHits));
            const bounce = Math.min(impact * 0.28, 7);
            car.vx -= nx * bounce;
            car.vy -= ny * bounce;
            game.shake = Math.max(game.shake, 8);
            sound.crash();
            const mx = (car.x + s.x) / 2, my = (car.y + s.y) / 2;
            spawnSparks(mx, my, 14, '#ffd27a', 12);
            game.bursts.push({ x: mx, y: my, t: game.time, color: '#ff5a4a' });
            if (s.health <= 0) { endPolice(true); return; }
            el.pursuitFill.style.width = `${(s.health / s.maxHealth * 100).toFixed(1)}%`;
            showToast(`<strong>RAM!</strong><span>Suspect integrity <b>${s.health}%</b></span>`, 'warn', 1300);
          }
        }
      }

      // Box in a suspect that is pinned and nearly stopped.
      if (dist < 6.5 && s.speed < 2.2) {
        s._boxed = (s._boxed || 0) + dt;
        if (s._boxed > 1.0) { s.health = 0; endPolice(true); }
      } else if (s.speed >= 2.2) {
        s._boxed = 0;
      }
    }

    function endPolice(caught) {
      if (game.state !== 'playing' || game.mode !== 'police') return;
      game.state = 'gameover';
      resetKeys();
      sound.silence();
      const timeLeft = Math.max(0, game.timeLeft);
      if (caught) {
        game.score = Math.round(1000 + timeLeft * 15 + game.ramHits * 50);
        sound.caught();
      } else {
        game.score = game.ramHits * 50;
        sound.gameover();
      }
      const isNew = caught && game.score > bestPolice.score;
      if (isNew) {
        bestPolice = { score: game.score, timeLeft };
        saveBestPolice();
      }
      el.overKicker.textContent = caught ? 'PURSUIT COMPLETE' : "TIME'S UP";
      el.overTitle.textContent = caught ? 'SUSPECT CAUGHT' : 'SUSPECT ESCAPED';
      el.overScoreLabel.textContent = 'FINAL SCORE';
      el.overScore.textContent = fmtInt(game.score);
      el.newBest.textContent = 'NEW BEST PURSUIT';
      el.newBest.classList.toggle('hidden', !isNew);
      el.overStat1Label.textContent = caught ? 'TIME LEFT' : 'RAM HITS';
      el.overDeliveries.textContent = caught ? fmtTime(timeLeft) : String(game.ramHits);
      el.overDistance.textContent = `${(game.stats.distance / 1000).toFixed(1)} km`;
      el.overTop.textContent = `${Math.round(game.stats.topSpeed)} km/h`;
      el.overStat4Label.textContent = 'BEST PURSUIT';
      el.overBest.textContent = fmtInt(bestPolice.score);
      el.btnAgain.querySelector('span').textContent = 'PURSUIT AGAIN';
      app.dataset.state = 'gameover';
      el.over.classList.remove('hidden');
      el.pause.classList.add('hidden');
      hideBadge();
      el.offroad.classList.remove('show');
      el.speedCard.classList.remove('warn');
      updateBestUi();
    }

    // ── respawn at home (ul. Różana 5) ─────────────────────────────────────
    function respawnHome() {
      if (game.state !== 'playing') return;
      const home = W.home;
      const sp = home && home.spawn;
      if (!sp) return;
      const car = game.car;
      car.x = sp.x; car.y = sp.y; car.h = sp.h;
      car.vx = 0; car.vy = 0; car.steer = 0; car.speed = 0; car.vf = 0;
      car.offroad = false; car.near = W.nearestRoad(sp.x, sp.y, 16);
      game.shake = 0; game._skidPrev = null;
      game.cam.x = car.x; game.cam.y = car.y;
      sound.click();
      showToast(`<strong>HOME</strong><span>ul. ${escapeHtml(home.name)} — respawned home</span>`, '', 1600);
    }

    // ── reset car to nearest road ──────────────────────────────────────────
    function resetCar() {
      if (game.state !== 'playing') return;
      const car = game.car;
      const near = W.nearestRoad(car.x, car.y, 16);
      if (!near) return;
      let h = near.heading;
      if (car.speed > 1) {
        const va = Math.atan2(car.vy, car.vx);
        if (Math.cos(va - h) < 0) h += Math.PI;
      }
      car.x = near.qx; car.y = near.qy; car.h = h;
      car.vx = 0; car.vy = 0; car.steer = 0; car.speed = 0; car.vf = 0;
      car.offroad = false; car.near = near;
      game.shake = 0; game._skidPrev = null;
      sound.click();
      showToast(`<strong>BACK ON THE ROAD</strong><span>${escapeHtml(roadDisplayName(near.name))}</span>`, '', 1500);
    }

    // ── HUD updates ────────────────────────────────────────────────────────
    function updateTimerHud(total) {
      const t = Math.max(0, game.timeLeft);
      setText(el.timer, fmtTime(t));
      el.timerFill.style.width = `${(clamp(t / total, 0, 1) * 100).toFixed(1)}%`;
      const low = t <= 15;
      if (low !== game._low) {
        game._low = low;
        el.missionCard.classList.toggle('low', low);
      }
    }

    function updateHudLive() {
      const car = game.car;
      const kmh = Math.round(car.speed * 3.6);
      setText(el.speed, String(kmh));
      let gear = 'N';
      if (car.vf < -0.4) gear = 'R';
      else if (kmh > 2) gear = String(Math.min(5, Math.floor(kmh / 24) + 1));
      setText(el.gear, gear);
      el.speedFill.style.width = `${(clamp(car.speed / C.MAX_SPEED, 0, 1) * 100).toFixed(0)}%`;

      const info = car.near;
      const street = info && info.d <= 16 ? roadDisplayName(info.name) : 'Off-road · Hrubieszów';
      setText(el.street, street);
      setText(el.odo, `${(game.stats.distance / 1000).toFixed(1)} KM DRIVEN`);

      const warn = !!car.offroad;
      if (warn !== game._offroadShown) {
        game._offroadShown = warn;
        el.offroad.classList.toggle('show', warn);
        el.speedCard.classList.toggle('warn', warn);
      }

      if (game.mode === 'free') {
        setText(el.score, `${(game.stats.distance / 1000).toFixed(2)} km`);
        setText(el.deliveries, `${Math.round(game.stats.topSpeed)} km/h`);
      } else if (game.targetPlace) {
        const d = Math.hypot(game.targetPlace.x - car.x, game.targetPlace.y - car.y);
        const ds = fmtDist(d);
        setText(el.missionDist, ds);
        setText(el.tbDist, ds);
      }
    }

    function updateBadge() {
      const show = game.state === 'playing' && (game.mode === 'shift' || game.mode === 'police') && game.targetPlace;
      if (!show) { hideBadge(); return; }
      const p = game.targetPlace;
      const s = gfx.screenPoint(p.x, p.y, game);
      const vw = gfx.w, vh = gfx.h;
      const bw = badgeWidth || 220, bh = 34;
      const safeLeft = 14 + bw / 2;
      let safeRight = Math.max(safeLeft, vw - 14 - bw / 2);
      let safeTop = 108 + bh / 2;
      let safeBottom;
      if (el.app.classList.contains('is-touch')) {
        // Touch HUD hugs the corners: the free strip is usually just above the speed card.
        const bottom = Math.max(safeTop, (speedRect.top || vh - 190) - 14 - bh / 2);
        const belowMinimap = (minimapRect.bottom || 0) + 16 + bh / 2;
        if (belowMinimap < bottom - 10) {
          safeTop = belowMinimap;
          safeBottom = bottom;
        } else {
          safeTop = 96 + bh / 2;
          safeBottom = bottom;
          safeRight = Math.max(safeLeft, (minimapRect.left || vw) - 12 - bw / 2);
        }
      } else {
        const hudTop = Math.min(speedRect.top || vh - 190, minimapRect.top || vh - 270);
        safeBottom = Math.max(safeTop, hudTop - 14 - bh / 2);
      }
      // On-screen badge: above the marker, unless it would collide with HUD cards.
      const bx1 = s.x - bw / 2, bx2 = s.x + bw / 2, by1 = s.y - 36 - bh, by2 = s.y - 36;
      const hitsRect = (r) => r.right > 0 && bx2 > r.left - 8 && bx1 < r.right + 8 && by2 > r.top - 8 && by1 < r.bottom + 8;
      const on = bx1 > 8 && bx2 < vw - 8 && by1 > 96 && by2 < vh - 16 && !hitsRect(speedRect) && !hitsRect(minimapRect);

      if (on) {
        const x = s.x, y = s.y - 36;
        el.targetBadge.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        if (game._badgeOff !== false) {
          game._badgeOff = false;
          el.targetBadge.classList.remove('offscreen');
          badgeWidth = el.targetBadge.offsetWidth || bw;
        }
      } else {
        const x = clamp(s.x, safeLeft, safeRight), y = clamp(s.y, safeTop, safeBottom);
        const ang = Math.atan2(s.y - y, s.x - x);
        el.targetBadge.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.targetBadge.style.setProperty('--ang', `${ang.toFixed(3)}rad`);
        if (game._badgeOff !== true) {
          game._badgeOff = true;
          el.targetBadge.classList.add('offscreen');
          badgeWidth = el.targetBadge.offsetWidth || bw;
        }
      }
      el.targetBadge.classList.add('visible');
    }

    // ── state transitions ──────────────────────────────────────────────────
    function resetKeys() {
      for (const k of Object.keys(keys)) keys[k] = false;
      document.querySelectorAll('#touch button.active').forEach((b) => b.classList.remove('active'));
    }

    function showMenu() {
      game.state = 'menu'; game.mode = 'menu'; game.phase = null; game.target = null; game.targetPlace = null; game.route = null;
      game.suspect = null; game.ramHits = 0;
      el.targetBadge.classList.remove('police', 'carry', 'pickup');
      resetKeys();
      sound.silence();
      el.menu.classList.remove('hidden');
      el.pause.classList.add('hidden');
      el.over.classList.add('hidden');
      app.dataset.state = 'menu';
      el.hud.setAttribute('aria-hidden', 'true');
      el.touch.setAttribute('aria-hidden', 'true');
      el.offroad.classList.remove('show');
      el.speedCard.classList.remove('warn');
      el.hint.classList.remove('faded');
      clearTimeout(hintTimer);
      hideToast();
      hideBadge();
      attractT = 0;
      snapAttractCamera();
      updateBestUi();
    }

    function startRun(mode) {
      sound.ensure();
      sound.setMuted(sound.muted);
      sound.start();
      el.menu.classList.add('hidden');
      el.pause.classList.add('hidden');
      el.over.classList.add('hidden');
      app.dataset.state = 'playing';
      el.hud.setAttribute('aria-hidden', 'false');
      el.touch.setAttribute('aria-hidden', 'false');
      resetKeys();
      hideToast();
      hideBadge();

      const sp = W.startPoint;
      const car = game.car;
      car.x = sp.x; car.y = sp.y; car.h = sp.heading; car.vx = 0; car.vy = 0; car.steer = 0; car.speed = 0; car.vf = 0;
      car.braking = false; car.drifting = false; car.offroad = false; car.near = W.startInfo;

      game.mode = mode; game.state = 'playing';
      game.phase = mode === 'shift' ? 'pickup' : null;
      game.target = null; game.targetPlace = null; game.route = null; game.routeDist = 0; game.legDist = 0;
      game.score = 0; game.deliveries = 0; game.ramHits = 0; game.suspect = null;
      game.timeLeft = mode === 'police' ? C.PURSUIT_TIME : C.SHIFT_START;
      game.stats = { distance: 0, topSpeed: 0 };
      game.skids = []; game.particles = []; game.bursts = [];
      game.shake = 0; game._badgeOff = null; game._offroadShown = false; game._low = false;
      game._lastX = car.x; game._lastY = car.y;
      game._skidPrev = null; game._dustAcc = 0; game._routeTimer = 0; game._lastTick = null;
      game._crashAt = -10; game._edgeAt = -10;

      el.offroad.classList.remove('show');
      el.speedCard.classList.remove('warn');
      el.hint.classList.remove('faded');
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => el.hint.classList.add('faded'), 12000);

      measureUi();
      snapCamera();
      setText(el.street, roadDisplayName(W.startInfo.name));
      setText(el.timer, fmtTime(C.SHIFT_START));
      el.timerFill.style.width = '100%';
      el.speedFill.style.width = '0%';
      setText(el.speed, '0');
      setText(el.gear, 'N');
      setText(el.odo, '0.0 KM DRIVEN');

      if (mode === 'shift') {
        el.modeLabel.textContent = 'COURIER SHIFT';
        el.scoreLabel.textContent = 'SCORE';
        el.deliveriesLabel.textContent = 'DELIVERIES';
        el.timerLabel.textContent = 'SHIFT LEFT';
        setText(el.score, '0');
        setText(el.deliveries, '0');
        choosePickup(-1);
        refreshMission();
        recalcRoute();
        // Point the car along the first stretch of the route so the shift opens facing forward.
        if (game.route && game.route.length > 1) {
          for (let i = 1; i < game.route.length; i++) {
            const dx = game.route[i][0] - car.x, dy = game.route[i][1] - car.y;
            if (Math.hypot(dx, dy) > 16) { car.h = Math.atan2(dy, dx); break; }
          }
          snapCamera();
        }
        updateTimerHud(C.SHIFT_START);
        showToast('<strong>SHIFT STARTED</strong><span>Pick up the parcel — the clock is running.</span>', '', 2800);
      } else if (mode === 'police') {
        el.modeLabel.textContent = 'POLICE PURSUIT';
        el.scoreLabel.textContent = 'SCORE';
        el.deliveriesLabel.textContent = 'RAM HITS';
        el.timerLabel.textContent = 'PURSUIT LEFT';
        setText(el.score, '0');
        setText(el.deliveries, '0');
        game.suspect = spawnSuspect();
        game.targetPlace = game.suspect;
        refreshMission();
        el.pursuitFill.style.width = '100%';
        recalcRoute();
        if (game.route && game.route.length > 1) {
          for (let i = 1; i < game.route.length; i++) {
            const dx = game.route[i][0] - car.x, dy = game.route[i][1] - car.y;
            if (Math.hypot(dx, dy) > 16) { car.h = Math.atan2(dy, dx); break; }
          }
          snapCamera();
        }
        updateTimerHud(C.PURSUIT_TIME);
        showToast('<strong>PURSUIT STARTED</strong><span>Ram the getaway car to end the chase.</span>', 'warn', 3200);
      } else {
        el.modeLabel.textContent = 'FREE ROAM';
        el.scoreLabel.textContent = 'DISTANCE';
        el.deliveriesLabel.textContent = 'TOP SPEED';
        el.timerLabel.textContent = 'SHIFT LEFT';
        setText(el.score, '0.00 km');
        setText(el.deliveries, '0 km/h');
        refreshMission();
        setText(el.missionDist, '');
        showToast('<strong>FREE ROAM</strong><span>No clock. No parcels. Just drive.</span>', '', 3000);
      }
      lastFrame = performance.now();
    }

    function pauseGame() {
      if (game.state !== 'playing') return;
      game.state = 'paused';
      app.dataset.state = 'paused';
      resetKeys();
      sound.silence();
      if (game.mode === 'police') {
        el.pauseKicker.textContent = 'PURSUIT ON HOLD';
        el.pauseCopy.textContent = 'The chase is paused. The suspect will wait.';
        el.btnPauseRestart.querySelector('span').textContent = 'RESTART PURSUIT';
      } else if (game.mode === 'shift') {
        el.pauseKicker.textContent = 'TAKE A BREATH';
        el.pauseCopy.textContent = 'The clock is stopped. Hrubieszów will wait.';
        el.btnPauseRestart.querySelector('span').textContent = 'RESTART SHIFT';
      } else {
        el.pauseKicker.textContent = 'TAKE A BREATH';
        el.pauseCopy.textContent = 'Free roam is on hold. The streets will wait.';
        el.btnPauseRestart.querySelector('span').textContent = 'RESTART';
      }
      el.pause.classList.remove('hidden');
    }
    function resumeGame() {
      if (game.state !== 'paused') return;
      game.state = 'playing';
      app.dataset.state = 'playing';
      el.pause.classList.add('hidden');
      sound.ensure();
      measureUi();
      lastFrame = performance.now();
    }
    function togglePause() {
      if (game.state === 'playing') pauseGame();
      else if (game.state === 'paused') resumeGame();
    }

    function gameOver() {
      game.state = 'gameover';
      game.timeLeft = 0;
      resetKeys();
      sound.silence();
      sound.gameover();
      const isNew = game.score > best.score;
      if (isNew) {
        best = { score: game.score, deliveries: game.deliveries };
        saveBest();
      }
      el.overKicker.textContent = "TIME'S UP";
      el.overTitle.textContent = 'SHIFT OVER';
      el.overScoreLabel.textContent = 'FINAL SCORE';
      el.newBest.textContent = 'NEW BEST SHIFT';
      el.overStat1Label.textContent = 'DELIVERIES';
      el.overStat4Label.textContent = 'BEST SHIFT';
      el.btnAgain.querySelector('span').textContent = 'DRIVE AGAIN';
      el.overScore.textContent = fmtInt(game.score);
      el.newBest.classList.toggle('hidden', !isNew);
      el.overDeliveries.textContent = String(game.deliveries);
      el.overDistance.textContent = `${(game.stats.distance / 1000).toFixed(1)} km`;
      el.overTop.textContent = `${Math.round(game.stats.topSpeed)} km/h`;
      el.overBest.textContent = fmtInt(best.score);
      app.dataset.state = 'gameover';
      el.over.classList.remove('hidden');
      el.pause.classList.add('hidden');
      hideBadge();
      el.offroad.classList.remove('show');
      el.speedCard.classList.remove('warn');
      updateBestUi();
    }

    // ── per-frame simulation ───────────────────────────────────────────────
    function updatePlaying(dt) {
      updateCarPhysics(dt);

      if (game.mode === 'shift') {
        game.timeLeft -= dt;
        if (game.timeLeft <= 0) { gameOver(); return; }
        const sec = Math.ceil(game.timeLeft);
        if (game.timeLeft <= 10 && sec !== game._lastTick) {
          game._lastTick = sec;
          sound.beep(sec <= 3);
        }
        game._routeTimer -= dt;
        if (game._routeTimer <= 0) {
          game._routeTimer = 0.4;
          recalcRoute();
        }
        checkTarget();
        updateTimerHud(C.SHIFT_START);
      } else if (game.mode === 'police') {
        game.timeLeft -= dt;
        if (game.timeLeft <= 0) { endPolice(false); return; }
        const sec = Math.ceil(game.timeLeft);
        if (game.timeLeft <= 10 && sec !== game._lastTick) {
          game._lastTick = sec;
          sound.beep(sec <= 3);
        }
        updateSuspect(dt);
        updatePoliceCollision(dt);
        if (game.state !== 'playing') return;
        game._routeTimer -= dt;
        if (game._routeTimer <= 0) {
          game._routeTimer = 0.45;
          recalcRoute();
        }
        updateTimerHud(C.PURSUIT_TIME);
        if (game.suspect) {
          el.pursuitFill.style.width = `${(clamp(game.suspect.health / game.suspect.maxHealth, 0, 1) * 100).toFixed(1)}%`;
        }
      }

      updateParticles(dt);
      if (game.skids.length > 900) game.skids.splice(0, game.skids.length - 900);
      updateCamera(dt);
      updateHudLive();
      updateBadge();

      sound.update({
        speedKmh: Math.round(game.car.speed * 3.6),
        throttle: keys.gas,
        offroad: game.car.offroad,
        drifting: game.car.drifting,
        braking: game.car.braking,
        siren: game.mode === 'police' && !!game.suspect,
      });
    }

    function frame(now) {
      const dt = clamp((now - lastFrame) / 1000, 0, 0.033);
      lastFrame = now;
      game.time += dt;
      if (game.state === 'menu') {
        attractT += dt;
        updateAttractCamera(dt);
      } else if (game.state === 'playing') {
        updatePlaying(dt);
      }
      gfx.render(game);
      if (game.state !== 'menu') minimap.draw(game);
      requestAnimationFrame(frame);
    }

    // ── events ─────────────────────────────────────────────────────────────
    const KEYMAP = {
      KeyW: 'gas', ArrowUp: 'gas',
      KeyS: 'brake', ArrowDown: 'brake',
      KeyA: 'left', ArrowLeft: 'left',
      KeyD: 'right', ArrowRight: 'right',
      Space: 'hand',
    };
    const isTyping = (target) => target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    const isButtonFocused = () => {
      const a = document.activeElement;
      return a && (a.tagName === 'BUTTON' || a.tagName === 'A');
    };

    window.addEventListener('keydown', (e) => {
      if (isTyping(e.target)) return;
      const k = KEYMAP[e.code];
      if (k) {
        if (game.state === 'playing') {
          keys[k] = true;
          if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
        }
        return;
      }
      if (e.repeat) return;
      if (e.code === 'KeyM') { toggleSound(); return; }
      if (e.code === 'KeyC') { toggleCamera(); return; }
      if (e.code === 'KeyV') {
        if (game.state === 'playing' || game.state === 'paused' || game.state === 'gameover') toggleView();
        return;
      }
      if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.code === 'Equal' || e.code === 'NumpadAdd' || e.code === 'Digit0' || e.code === 'Numpad0') {
        if (game.state === 'playing') {
          e.preventDefault();
          if (viewMode === 'fpv') return;
          if (e.code === 'Digit0' || e.code === 'Numpad0') resetZoom();
          else changeZoom(e.code === 'Minus' || e.code === 'NumpadSubtract' ? -1 : 1);
        }
        return;
      }
      if (e.code === 'KeyP') { if (game.state === 'playing' || game.state === 'paused') { e.preventDefault(); togglePause(); } return; }
      if (e.code === 'Escape') {
        if (game.state === 'playing') { e.preventDefault(); pauseGame(); }
        else if (game.state === 'paused') { e.preventDefault(); resumeGame(); }
        return;
      }
      if (e.code === 'KeyR') { if (game.state === 'playing') resetCar(); return; }
      if (e.code === 'KeyH') { if (game.state === 'playing') respawnHome(); return; }
      if (e.code === 'Enter') {
        if (isButtonFocused()) return;
        if (game.state === 'menu') { e.preventDefault(); startRun('shift'); }
        else if (game.state === 'paused') { e.preventDefault(); resumeGame(); }
        else if (game.state === 'gameover') { e.preventDefault(); startRun(game.mode === 'police' ? 'police' : 'shift'); }
      }
    });

    window.addEventListener('keyup', (e) => {
      const k = KEYMAP[e.code];
      if (k) keys[k] = false;
    });

    window.addEventListener('blur', () => {
      if (game.state === 'playing') pauseGame();
      else resetKeys();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.state === 'playing') pauseGame();
    });
    window.addEventListener('resize', () => {
      gfx.resize();
      zoomMult = clamp(zoomMult, minZoomMult(), ZOOM_MAX);
      measureUi();
    });

    // Touch controls.
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) app.classList.add('is-touch');
    const TOUCH_ACTION = { gas: 'gas', brake: 'brake', left: 'left', right: 'right', hand: 'hand' };
    el.touch.querySelectorAll('button[data-action]').forEach((btn) => {
      const action = TOUCH_ACTION[btn.dataset.action];
      if (!action) return;
      const down = (e) => {
        e.preventDefault();
        keys[action] = true;
        btn.classList.add('active');
        if (btn.setPointerCapture && e.pointerId !== undefined) { try { btn.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } }
      };
      const up = (e) => {
        if (e) e.preventDefault();
        keys[action] = false;
        btn.classList.remove('active');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // Buttons.
    const bindClick = (node, fn) => node.addEventListener('click', (e) => { e.preventDefault(); node.blur(); fn(); });
    bindClick(el.btnStart, () => startRun('shift'));
    bindClick(el.btnPolice, () => startRun('police'));
    bindClick(el.btnFree, () => startRun('free'));
    bindClick(el.btnSound, () => { toggleSound(); el.btnSound.blur(); });
    bindClick(el.btnCam, () => { toggleCamera(); el.btnCam.blur(); });
    if (el.btnView) bindClick(el.btnView, () => { toggleView(); el.btnView.blur(); });
    bindClick(el.btnPause, () => { togglePause(); el.btnPause.blur(); });
    bindClick(el.btnResume, () => resumeGame());
    bindClick(el.btnPauseRestart, () => startRun(game.mode === 'free' ? 'free' : game.mode === 'police' ? 'police' : 'shift'));
    bindClick(el.btnPauseMenu, () => showMenu());
    bindClick(el.btnAgain, () => startRun(game.mode === 'police' ? 'police' : 'shift'));
    bindClick(el.btnOverFree, () => startRun('free'));
    bindClick(el.btnOverMenu, () => showMenu());

    // ── go ─────────────────────────────────────────────────────────────────
    HD.debug = { game, keys, startRun, showMenu, toggleCamera, toggleView, respawnHome, zoom: () => zoomMult, view: () => viewMode };
    updateSoundButton();
    updateCamButton();
    updateViewButton();
    showMenu();
    measureUi();
    requestAnimationFrame(frame);
  }

  try {
    boot();
  } catch (err) {
    console.error(err);
    const box = document.getElementById('boot-error');
    if (box) {
      box.textContent = `Could not start Hrubieszów Drive: ${err && err.message ? err.message : err}`;
      box.classList.remove('hidden');
    }
  }
})();
