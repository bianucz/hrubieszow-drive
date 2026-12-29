/* Hrubieszów Drive — game loop, input, HUD & flow */
(() => {
  'use strict';
  const HD = window.HD;
  const { clamp, damp, fmtInt, fmtDist, fmtTime, roadDisplayName, TAU } = HD.util;
  const C = HD.C;
  const W = HD.world;
  const sound = HD.sound;
  const t = (k, vars) => HD.i18n.t(k, vars);

  const $ = (id) => document.getElementById(id);
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function boot() {
    const app = $('app');
    const gfx = HD.createGfx($('game'));
    const minimap = HD.createMinimap($('minimap'));
    const animals = (HD.animals = new HD.Animals());
    const city = (HD.city = new HD.City());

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
      odo: $('odo'), minimapCard: $('minimap-card'), passing: $('passing'),
      offroad: $('offroad-warn'), hint: $('controls-hint'), toast: $('toast'),
      targetBadge: $('target-badge'), tbTag: $('tb-tag'), tbName: $('tb-name'), tbDist: $('tb-dist'),
      btnSound: $('btn-sound'), btnPause: $('btn-pause'), btnCam: $('btn-cam'), camLabel: $('cam-label'), soundLabel: $('sound-label'),
      btnView: $('btn-view'), viewLabel: $('view-label'),
      btnDog: $('btn-dog'), dogLabel: $('dog-label'),
      btnHuman: $('btn-human'), humanLabel: $('human-label'),
      homeNow: $('home-now'), btnSetHome: $('btn-set-home'),
      btnLangMenu: $('btn-lang-menu'), btnLangPause: $('btn-lang-pause'),
      btnStart: $('btn-start'), btnPolice: $('btn-police'), btnFree: $('btn-free'), btnShoot: $('btn-shoot'),
      modeSelect: $('mode-select'),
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

    // ── language ───────────────────────────────────────────────────────────
    HD.i18n.init();

    // ── home: chosen by the player, defaults to Różana 5 ───────────────────
    const DEFAULT_HOME = { x: W.home.spawn.x, y: W.home.spawn.y, h: W.home.spawn.h, label: 'ul. Różana 5' };
    let savedHome = null;
    try {
      const raw = localStorage.getItem(C.HOME_KEY);
      if (raw) {
        const h = JSON.parse(raw);
        if (h && Number.isFinite(h.x) && Number.isFinite(h.y)) {
          savedHome = {
            x: h.x, y: h.y, h: Number(h.h) || 0,
            label: typeof h.label === 'string' && h.label ? h.label : t('customSpot'),
          };
        }
      }
    } catch (_) { /* ignore */ }
    const homeState = savedHome || { ...DEFAULT_HOME };

    // ── state ──────────────────────────────────────────────────────────────
    const game = {
      state: 'menu', mode: 'menu', phase: null, target: null, targetPlace: null,
      score: 0, deliveries: 0, ramHits: 0, timeLeft: C.SHIFT_START, route: null, routeDist: 0, legDist: 0,
      time: 0, shake: 0, timeScale: 1, suspect: null,
      car: { x: W.startPoint.x, y: W.startPoint.y, h: W.startPoint.heading, vx: 0, vy: 0, steer: 0, speed: 0, vf: 0, braking: false, drifting: false, offroad: false, near: null },
      actor: 'car',
      dog: {
        x: W.startPoint.x + 2.4, y: W.startPoint.y, h: W.startPoint.heading, vx: 0, vy: 0, speed: 0,
        anim: 0, sit: 0, excited: 0, distract: null, nextDistractAt: 6, bubble: '', _bonkAt: -10, _dustAcc: 0,
      },
      human: {
        x: W.startPoint.x + 2.4, y: W.startPoint.y + 1.4, h: W.startPoint.heading, aimH: W.startPoint.heading,
        vx: 0, vy: 0, speed: 0, anim: 0, weapon: 0, cooldown: 0, muzzle: 0, kick: 0,
      },
      impacts: [], tracers: [],
      mouse: { x: 0, y: 0, has: false, movedAt: -10, down: false },
      cam: { x: 0, y: 0, zoom: 2.6, rot: 0 }, view: 'top',
      skids: [], particles: [], bursts: [],
      stats: { distance: 0, topSpeed: 0 },
      _badgeOff: null, _offroadShown: false, _low: false,
      _pass: { road: '', building: '', until: 0 },
      amb: { barkAt: 2.5, carAt: 4, chatAt: 4, hornAt: 12 },
      home: homeState,
      tod: 0.58, rain: 0, rainTarget: 0, snow: 0, snowTarget: 0, weatherMode: 0, weatherTimer: 22,
    };
    const keys = { gas: false, brake: false, left: false, right: false, hand: false };
    const DOG_MAX = 16.5;
    const HUMAN_MAX = 6.4;
    const WEAPONS = [
      { id: 'pistol', nameKey: 'wpnPistol', cd: 0.24, dmg: 34, spread: 0.025, range: 82, shake: 1.2, sound: 'pistol' },
      { id: 'rifle', nameKey: 'wpnRifle', cd: 0.42, dmg: 58, spread: 0.012, range: 168, shake: 1.8, sound: 'rifle' },
      { id: 'mg', nameKey: 'wpnMg', cd: 0.075, dmg: 17, spread: 0.06, range: 112, shake: 1.0, sound: 'mg' },
      { id: 'rpg', nameKey: 'wpnRpg', cd: 1.15, dmg: 130, spread: 0.01, range: 150, splash: 8.5, shake: 9, sound: 'rpg' },
    ];
    const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const activeActor = () => (game.actor === 'human' ? game.human : game.actor === 'dog' ? game.dog : game.car);
    const activeMax = () => (game.actor === 'human' ? HUMAN_MAX : game.actor === 'dog' ? DOG_MAX : C.MAX_SPEED);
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
    const desiredCamRot = () => {
      if (game.actor === 'human') return viewMode === 'fpv' ? -Math.PI / 2 - game.human.h : 0;
      return camMode === 'heading' ? -Math.PI / 2 - activeActor().h : 0;
    };
    const updateCamButton = () => {
      if (!el.camLabel) return;
      if (game.actor === 'human') el.camLabel.textContent = viewMode === 'fpv' ? t('camFoot') : t('camNorth');
      else el.camLabel.textContent = camMode === 'heading' ? (game.actor === 'dog' ? t('camDog') : t('camCar')) : t('camNorth');
    };
    const updateDogButton = () => {
      const dogOn = game.actor === 'dog';
      if (el.dogLabel) el.dogLabel.textContent = dogOn ? t('carBtn') : t('dogBtn');
      if (el.btnDog) {
        el.btnDog.classList.toggle('active', dogOn);
        el.btnDog.setAttribute('aria-pressed', dogOn ? 'true' : 'false');
        el.btnDog.title = dogOn ? t('titleDogBack') : t('titleDogWalk');
        el.btnDog.setAttribute('aria-label', dogOn ? t('titleDogBack') : t('titleDogWalk'));
      }
    };
    const updateActorUi = () => {
      const humanOn = game.actor === 'human';
      if (el.app) el.app.classList.toggle('actor-human', humanOn);
      document.querySelectorAll('.weapon-slot').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.w) === game.human.weapon);
      });
      const hand = el.touch && el.touch.querySelector('.t-hand');
      if (hand) hand.textContent = humanOn ? t('touchFire') : t('touchDrift');
      if (el.modeSelect) el.modeSelect.value = game.actor;
    };
    const updateHumanButton = () => {
      const on = game.actor === 'human';
      if (el.humanLabel) el.humanLabel.textContent = on ? t('carBtn') : t('humanBtn');
      if (el.btnHuman) {
        el.btnHuman.classList.toggle('active', on);
        el.btnHuman.setAttribute('aria-pressed', on ? 'true' : 'false');
        el.btnHuman.title = on ? t('titleHumanOff') : t('titleHumanOn');
        el.btnHuman.setAttribute('aria-label', on ? t('titleHumanOff') : t('titleHumanOn'));
      }
      updateActorUi();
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
      if (el.viewLabel) el.viewLabel.textContent = viewMode === 'fpv' ? t('viewFpv') : t('viewTop');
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
      updateCamButton();
      if (game.state !== 'menu') {
        const camName = game.actor === 'human' ? t('camFoot') : game.actor === 'dog' ? t('camDog') : t('camDriver');
        showToast(viewMode === 'fpv'
          ? t('toastFirstPerson', { cam: camName })
          : t('toastTopDown'), '', 1700);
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
      const label = atMin ? t('zoomWhole') : `${Math.round(zoomMult * 100)}%`;
      showToast(`<strong>${t('zoomTitle')}</strong><span>${label}</span>`, '', 900);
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
      const actor = activeActor();
      game.cam.x = actor.x; game.cam.y = actor.y;
      game.cam.rot = desiredCamRot();
      game.cam.zoom = zoomBase() * 5.4 * activeZoom();
      clampCameraToTown();
    };
    const updateCamera = (dt) => {
      const actor = activeActor();
      game.cam.x = damp(game.cam.x, actor.x + actor.vx * 0.52, 3.8, dt);
      game.cam.y = damp(game.cam.y, actor.y + actor.vy * 0.52, 3.8, dt);
      game.cam.rot = dampAngle(game.cam.rot, desiredCamRot(), 7, dt);
      const targetZoom = zoomBase() * (5.4 - 1.4 * clamp(actor.speed / activeMax(), 0, 1)) * activeZoom();
      game.cam.zoom = damp(game.cam.zoom, targetZoom, 2.3, dt);
      clampCameraToTown();
      const targetShake = game.actor === 'car' && actor.offroad ? clamp(actor.speed * 0.022, 0.1, 0.65) : 0;
      game.shake = game.shake > targetShake ? Math.max(targetShake, game.shake - dt * 32) : damp(game.shake, targetShake, 6, dt);
    };

    // ── home, music and language controls ─────────────────────────────────
    function updateHomeUi() {
      if (el.homeNow) el.homeNow.textContent = game.home.label;
    }

    function persistHome() {
      try { localStorage.setItem(C.HOME_KEY, JSON.stringify(game.home)); } catch (_) { /* ignore */ }
    }

    function setHomeHere() {
      if (game.state !== 'playing' && game.state !== 'paused') return;
      const actor = activeActor();
      const near = W.nearestRoad(actor.x, actor.y, 1);
      const onRoad = near && near.d <= Math.max(12, C.ROAD_WIDTHS[near.cls] / 2 + 6);
      const label = onRoad && near.name ? roadDisplayName(near.name) : t('customSpot');
      game.home = { x: actor.x, y: actor.y, h: actor.h, label };
      persistHome();
      updateHomeUi();
      sound.click();
      if (game.state === 'playing') {
        showToast(`<strong>${t('toastHomeSetTitle')}</strong><span>${escapeHtml(t('toastHomeSetSub', { label }))}</span>`, '', 2200);
      }
    }

    function populateMusicSelects() {
      const opts = [0, 1, 2, 3, 4, 5, 6, -1].map((i) => ({
        value: String(i),
        label: i < 0 ? t('trackOff') : `${t('track' + i)} — ${t('track' + i + 'Kind')}`,
      }));
      document.querySelectorAll('.music-select').forEach((sel) => {
        sel.innerHTML = '';
        for (const o of opts) {
          const opt = document.createElement('option');
          opt.value = o.value; opt.textContent = o.label;
          sel.appendChild(opt);
        }
        sel.value = String(sound.trackIndex);
      });
      const info = sound.trackIndex < 0 ? t('trackOffInfo') : t('track' + sound.trackIndex + 'Info');
      document.querySelectorAll('.music-info').forEach((n) => { n.textContent = info; });
    }

    function populateModeSelect() {
      if (!el.modeSelect) return;
      const opts = [['car', t('optCar')], ['human', t('optFoot')], ['dog', t('optDog')]];
      el.modeSelect.innerHTML = '';
      for (const [v, label] of opts) {
        const o = document.createElement('option');
        o.value = v; o.textContent = label;
        el.modeSelect.appendChild(o);
      }
      el.modeSelect.value = game.actor;
    }

    function setActorMode(mode) {
      if (mode === game.actor) return;
      if (mode === 'human') { if (game.actor !== 'human') toggleHuman(); }
      else if (mode === 'dog') { if (game.actor !== 'dog') toggleDog(); }
      else if (game.actor === 'human') toggleHuman();
      else if (game.actor === 'dog') toggleDog();
      populateModeSelect();
    }

    function updateLangButtons() {
      const label = t('langSwitch');
      [el.btnLangMenu, el.btnLangPause].forEach((b) => { if (b) b.textContent = label; });
    }

    function applyLanguage() {
      HD.i18n.applyStatic();
      populateMusicSelects();
      populateModeSelect();
      updateLangButtons();
      updateSoundButton();
      updateCamButton();
      updateDogButton();
      updateHumanButton();
      updateViewButton();
      updateBestUi();
      updateHomeUi();
      if (game.state === 'playing' || game.state === 'paused' || game.state === 'gameover') {
        applyModeHud();
        refreshMission();
        if (game.state === 'paused') updatePauseText();
        if (game.state === 'gameover') updateOverText();
        updateHudLive();
      }
    }

    function setMusicTrack(i) {
      sound.ensure();
      const idx = sound.setTrack(i);
      populateMusicSelects();
      if (game.state !== 'menu') {
        const name = idx < 0 ? t('trackOff') : t('track' + idx);
        showToast(`<strong>${t('trackToast', { name })}</strong>`, '', 1200);
      }
    }

    function cycleMusic() {
      sound.ensure();
      const idx = sound.nextTrack();
      populateMusicSelects();
      const name = idx < 0 ? t('trackOff') : t('track' + idx);
      showToast(`<strong>${t('trackToast', { name })}</strong>`, '', 1200);
    }

    function toggleLanguage() {
      HD.i18n.toggle();
      sound.click();
      if (game.state === 'playing') showToast(`<strong>${t('toastLangSet', { name: HD.i18n.lang === 'pl' ? 'Polski' : 'English' })}</strong>`, '', 1200);
    }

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
      el.briefBest.textContent = best.score > 0 ? t('bestShiftFmt', { score: fmtInt(best.score), drops: best.deliveries }) : '—';
      el.briefPoliceBest.textContent = bestPolice.score > 0 ? t('bestPursuitFmt', { score: fmtInt(bestPolice.score), time: fmtTime(bestPolice.timeLeft) }) : '—';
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
      const actor = activeActor();
      const near = W.nearestRoad(actor.x, actor.y, 12);
      if (!near) return false;
      const from = { x: near.qx, y: near.qy, segId: near.segId };
      const extra = Math.hypot(near.qx - actor.x, near.qy - actor.y);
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
      game.route = [[actor.x, actor.y], ...pick.points];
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
      const actor = activeActor();
      if (game.mode === 'police' && game.suspect) {
        const near = W.nearestRoad(actor.x, actor.y, 12);
        const sn = W.nearestRoad(game.suspect.x, game.suspect.y, 12);
        if (!near || !sn) return;
        const r = W.findRoute(
          { x: near.qx, y: near.qy, segId: near.segId },
          { x: sn.qx, y: sn.qy, segId: sn.segId },
        );
        if (!r) return;
        game.route = [[actor.x, actor.y], ...r.points];
        game.routeDist = r.dist + Math.hypot(near.qx - actor.x, near.qy - actor.y);
        return;
      }
      if (game.mode !== 'shift' || !game.targetPlace) return;
      const near = W.nearestRoad(actor.x, actor.y, 12);
      if (!near) return;
      const r = W.findRoute({ x: near.qx, y: near.qy, segId: near.segId }, game.targetPlace);
      if (!r) return;
      game.route = [[actor.x, actor.y], ...r.points];
      game.routeDist = r.dist + Math.hypot(near.qx - actor.x, near.qy - actor.y);
    }

    function refreshMission() {
      const shift = game.mode === 'shift';
      const police = game.mode === 'police';
      const low = (shift || police) && game.timeLeft <= 15;
      game._low = low;
      if (police) {
        el.missionCard.className = `mission-card police${low ? ' low' : ''}`;
        el.missionTag.textContent = t('tagSuspect');
        el.missionName.textContent = game.suspect ? t('getawayCar') : '—';
        setText(el.tbTag, t('tagSuspect'));
        setText(el.tbName, t('getawayCar'));
        el.targetBadge.classList.remove('carry', 'pickup');
        el.targetBadge.classList.add('police');
        badgeWidth = el.targetBadge.offsetWidth || badgeWidth;
        return;
      }
      el.targetBadge.classList.remove('police');
      if (!shift) {
        el.missionCard.className = 'mission-card free';
        el.missionTag.textContent = t('modeFree');
        el.missionName.textContent = t('exploreTown');
        el.targetBadge.classList.remove('carry', 'pickup');
        return;
      }
      const carry = game.phase === 'carry';
      el.missionCard.className = `mission-card ${carry ? 'carry' : 'pickup'}${low ? ' low' : ''}`;
      el.missionTag.textContent = carry ? t('tagDropOff') : t('tagPickUp');
      el.missionName.textContent = game.targetPlace ? game.targetPlace.name : '—';
      setText(el.tbTag, carry ? t('tagDropOff') : t('tagPickUp'));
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
      el.btnSound.title = sound.muted ? t('titleSoundOff') : t('titleSoundOn');
      setText(el.soundLabel, sound.muted ? t('soundMuted') : t('soundOn'));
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
      // Gentle, speed-sensitive steering: smaller max lock, smoother input and a
      // much tighter lock-off as speed rises so turns feel calm and predictable.
      const limit = 0.48 / (1 + speedAbs * 0.21 + speedAbs * speedAbs * 0.0085);
      const steerTarget = ((k.right ? 1 : 0) - (k.left ? 1 : 0)) * limit;
      car.steer = damp(car.steer, steerTarget, 6.2, dt);
      const steerAmt = clamp(Math.abs(car.steer) / 0.48, 0, 1);

      // Yaw from the bicycle model, then express the old velocity in the new frame.
      // A turn that would swing the body into a building is refused, so the car can
      // scrape along walls instead of rotating into them and getting wedged.
      const yawRate = (vf / C.WHEELBASE) * Math.tan(car.steer) * (k.hand ? 1.04 : 0.9);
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
      // Ease off the throttle and add cornering drag while steering so the car
      // naturally slows into bends instead of snapping round at full speed.
      if (thr && steerAmt > 0.05) accel *= 1 - Math.min(0.45, steerAmt * 0.55);
      let drag = 0.42 + 0.092 * Math.abs(vf) + steerAmt * Math.abs(vf) * 0.055 + steerAmt * 1.4;
      // Off-road is only a light penalty (Horizon-style): grass, courtyards and
      // parks are slower mostly through drag, not a hard speed cap.
      if (!onRoad) { accel *= 0.86; drag *= 1.22; }
      vf += accel * dt;
      const dv = drag * dt;
      vf = Math.abs(vf) <= dv ? 0 : vf - Math.sign(vf) * dv;
      const cap = onRoad ? C.MAX_SPEED : C.MAX_SPEED * 0.9;
      if (vf > cap) vf = Math.max(cap, vf - 24 * dt);
      if (vf < -11.5) vf = Math.min(-11.5, vf + 28 * dt);

      const grip = k.hand ? 1.1 : onRoad ? 9.4 : 7.0;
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
          showToast(`<strong>${t('toastEdgeTitle')}</strong><span>${t('toastEdgeSub')}</span>`, 'warn', 1600);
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

    // ── Biscuit the Cavalier King Charles Spaniel ──────────────────────────
    function findDogSpot(x, y, h) {
      const c = Math.cos(h), s = Math.sin(h);
      for (const [lx, ly] of [[2.35, 0], [-2.35, 0], [0, 2.35], [0, -2.35], [0, 3.5], [2.35, 1.6], [-2.35, -1.6]]) {
        const wx = x + c * lx - s * ly, wy = y + s * lx + c * ly;
        if (!W.hitsBuildingCircle(wx, wy, 0.6)) return { x: wx, y: wy };
      }
      return { x, y };
    }

    function endDistraction(d, note) {
      d.distract = null; d.bubble = '';
      d.excited = Math.max(d.excited || 0, 0.85);
      d.nextDistractAt = game.time + 10 + Math.random() * 8;
      if (note) showToast(`<strong>${t('toastBall')}</strong><span>${escapeHtml(note)}</span>`, '', 1700);
    }

    function startDistraction(d) {
      if (!animals) return;
      const time = game.time;
      const near = [];
      for (const a of animals.list) {
        if ((a.alt || 0) > 2.4) continue;
        const dist = Math.hypot(a.x - d.x, a.y - d.y);
        if (dist > 1.2 && dist < 27) near.push({ a, dist });
      }
      const want = ['squirrel', 'cat', 'pigeon', 'butterfly', 'dog'];
      const cands = near.filter((c) => want.includes(c.a.species));
      const rank = { squirrel: 0, cat: 1, pigeon: 2, dog: 3, butterfly: 4 };
      cands.sort((p, q) => rank[p.a.species] - rank[q.a.species] || p.dist - q.dist);
      const roll = Math.random();
      if (cands.length && roll < 0.74) {
        const pick = cands[Math.floor(Math.random() * Math.min(3, cands.length))].a;
        animals.startle(pick, time);
        const meta = {
          squirrel: [t('dSquirrelTitle'), t('dSquirrelToast'), t('dSquirrelBubble')],
          cat: [t('dCatTitle'), t('dCatToast'), t('dCatBubble')],
          pigeon: [t('dPigeonTitle'), t('dPigeonToast'), t('dPigeonBubble')],
          butterfly: [t('dButterflyTitle'), t('dButterflyToast'), t('dButterflyBubble')],
          dog: [t('dFriendTitle'), t('dFriendToast'), t('dFriendBubble')],
        }[pick.species] || [t('dSomethingTitle'), t('dSomethingToast'), t('dSomethingBubble')];
        d.distract = { kind: 'chase', target: pick, t: 0, max: 5.2, label: meta[2] };
        d.bubble = meta[2];
        d.excited = 1;
        if (pick.species === 'dog') pick.friend = Math.max(pick.friend, 9);
        else pick.scared = Math.max(pick.scared, 3.6);
        sound.ensure(); sound.bark();
        showToast(`<strong>${meta[0]}</strong><span>${meta[1]}</span>`, '', 2400);
        return;
      }
      if (roll < 0.88) {
        const ang = Math.random() * TAU, r = 5 + Math.random() * 5.5;
        const tx = d.x + Math.cos(ang) * r, ty = d.y + Math.sin(ang) * r;
        if (!W.hitsBuildingCircle(tx, ty, 0.7)) {
          d.distract = { kind: 'sniff', tx, ty, t: 0, max: 24, phase: 'go' };
          d.bubble = t('dSmellBubble');
          d.excited = 0.9;
          showToast(`<strong>${t('dSmellTitle')}</strong><span>${t('dSmellToast')}</span>`, '', 2400);
          return;
        }
      }
      if (roll < 0.95) {
        d.distract = { kind: 'tail', t: 0, max: 2.4 };
        d.bubble = t('dTailBubble');
        d.excited = 1;
        showToast(`<strong>${t('dTailTitle')}</strong><span>${t('dTailToast')}</span>`, '', 2200);
        return;
      }
      d.distract = { kind: 'zoom', t: 0, max: 2.8, ang: d.h + (Math.random() - 0.5) * 2 };
      d.bubble = t('dZoomBubble');
      d.excited = 1;
      sound.ensure(); sound.bark();
      showToast(`<strong>${t('dZoomTitle')}</strong><span>${t('dZoomToast')}</span>`, '', 2200);
    }

    function updateDogPhysics(dt) {
      const d = game.dog, k = keys, time = game.time;
      let auto = false;
      const dis = d.distract;
      if (dis) {
        dis.t += dt;
        if (dis.kind === 'chase') {
          const a = dis.target;
          if (!a || (a.alt || 0) > 2.6 || dis.t > dis.max) {
            endDistraction(d);
          } else {
            const dx = a.x - d.x, dy = a.y - d.y;
            const dd = Math.hypot(dx, dy);
            if (dd < 1.25) {
              const what = dis.label.replace('!', '');
              const msg = a.species === 'dog' ? t('dFriendMade')
                : a.species === 'butterfly' ? t('dFlutter', { what })
                : t('dGotAway', { what });
              endDistraction(d, msg);
            } else {
              const want = Math.atan2(dy, dx);
              const delta = Math.abs(wrapAngle(want - d.h));
              d.h = wrapAngle(d.h + clamp(wrapAngle(want - d.h), -1, 1) * 4.9 * dt);
              const tSpeed = dd < 3 ? 6.2 : 8.7;
              d.speed = damp(d.speed, tSpeed, 5, dt);
              auto = true;
              if (delta > 1.8) {
                dis.stuck = (dis.stuck || 0) + dt;
                if (dis.stuck > 1.2) endDistraction(d);
              } else dis.stuck = 0;
            }
          }
        } else if (dis.kind === 'sniff') {
          if (dis.phase === 'sniff') {
            d.speed = damp(d.speed, 0, 14, dt);
            d.h = wrapAngle(d.h + Math.sin(time * 2.4) * 0.5 * dt);
            if (dis.t > dis.max) endDistraction(d, t('dSmellEnd'));
            auto = true;
          } else {
            const dx = dis.tx - d.x, dy = dis.ty - d.y;
            const dd = Math.hypot(dx, dy);
            if (dd < 1.35) {
              dis.phase = 'sniff'; dis.t = 0; dis.max = 2.4;
              d.bubble = t('dSniffBubble');
              d.speed *= 0.2;
              auto = true;
            } else if (dis.t > 8) {
              endDistraction(d);
            } else {
              const want = Math.atan2(dy, dx);
              d.h = wrapAngle(d.h + clamp(wrapAngle(want - d.h), -1, 1) * 4.4 * dt);
              d.speed = damp(d.speed, dd < 3 ? 3.2 : 5.2, 6, dt);
              auto = true;
            }
          }
        } else if (dis.kind === 'tail') {
          d.speed = damp(d.speed, 0, 14, dt);
          d.h = wrapAngle(d.h + 10.8 * dt);
          if (dis.t > dis.max) endDistraction(d, t('dDizzy'));
          auto = true;
        } else if (dis.kind === 'zoom') {
          const want = dis.ang + dis.t * 2.7;
          d.h = wrapAngle(d.h + clamp(wrapAngle(want - d.h), -1, 1) * 6.5 * dt);
          d.speed = damp(d.speed, 9.6, 6, dt);
          if (dis.t > dis.max) endDistraction(d);
          auto = true;
        }
      }
      if (auto && (k.brake || k.hand)) {
        endDistraction(d, t('dStay'));
        auto = false;
      }
      if (!d.distract) auto = false;

      if (!auto) {
        const steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
        const turnRate = 2.2 + 2.2 / (1 + Math.abs(d.speed) * 0.24);
        if (steer) d.h = wrapAngle(d.h + steer * turnRate * dt);
        const thr = k.gas ? 1 : 0;
        const brk = k.brake || k.hand ? 1 : 0;
        if (thr) d.speed += 19 * (1 - clamp(d.speed / DOG_MAX, 0, 0.86)) * dt;
        if (brk) d.speed = Math.max(0, d.speed - (k.hand ? 48 : 34) * dt);
        if (!thr && !brk) d.speed *= Math.exp(-3.2 * dt);
        if (Math.abs(d.speed) < 0.05) d.speed = 0;
        d.speed = clamp(d.speed, 0, DOG_MAX);
      } else {
        const steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
        if (steer) d.h = wrapAngle(d.h + steer * 1.4 * dt);
        if (k.gas) d.speed = Math.min(DOG_MAX, d.speed + 8 * dt);
      }

      const c = Math.cos(d.h), s = Math.sin(d.h);
      if (d.speed > 0.001) {
        const nx = d.x + c * d.speed * dt, ny = d.y + s * d.speed * dt;
        let px = nx, py = ny;
        if (W.hitsBuildingCircle(nx, ny, 0.5)) {
          if (!W.hitsBuildingCircle(nx, d.y, 0.5)) { px = nx; py = d.y; }
          else if (!W.hitsBuildingCircle(d.x, ny, 0.5)) { px = d.x; py = ny; }
          else { px = d.x; py = d.y; }
          d.speed *= 0.3;
          if (time - d._bonkAt > 0.6) {
            d._bonkAt = time;
            d.excited = Math.max(d.excited || 0, 0.6);
            game.shake = Math.max(game.shake, 2.2);
            if (sound.yip) sound.yip();
          }
        }
        const minX = W.bounds.minX + 18, maxX = W.bounds.maxX - 18;
        const minY = W.bounds.minY + 18, maxY = W.bounds.maxY - 18;
        if (px < minX) { px = minX; d.speed *= 0.4; }
        else if (px > maxX) { px = maxX; d.speed *= 0.4; }
        if (py < minY) { py = minY; d.speed *= 0.4; }
        else if (py > maxY) { py = maxY; d.speed *= 0.4; }
        d.x = px; d.y = py;
      }
      d.vx = Math.cos(d.h) * d.speed;
      d.vy = Math.sin(d.h) * d.speed;
      d.anim = (d.anim || 0) + d.speed * dt * 1.3;
      const moving = d.speed > 0.35 || auto;
      d.sit = damp(d.sit || 0, moving || d.distract ? 0 : 1, 7, dt);
      d.excited = Math.max(0, (d.excited || 0) - dt * 0.5);
      if (d.excited < 0.02) d.excited = 0;

      const moved = Math.hypot(d.x - game._lastX, d.y - game._lastY);
      if (moved < 6) game.stats.distance += moved;
      game._lastX = d.x; game._lastY = d.y;
      const kmh = d.speed * 3.6;
      if (kmh > game.stats.topSpeed) game.stats.topSpeed = kmh;

      const near = W.nearestRoad(d.x, d.y, 1);
      if (d.speed > 3 && !(near && near.onRoad)) {
        d._dustAcc = (d._dustAcc || 0) + dt * Math.min(20, d.speed * 1.4);
        while (d._dustAcc >= 1) {
          d._dustAcc -= 1;
          spawnDust(d.x - c * 0.5, d.y - s * 0.5, d.vx, d.vy, d);
        }
      } else {
        d._dustAcc = 0;
      }

      if (!d.distract && time >= d.nextDistractAt) {
        if (d.speed < 1 && k.hand) d.nextDistractAt = time + 1.5;
        else startDistraction(d);
      }
    }

    function toggleDog() {
      if (game.state !== 'playing' && game.state !== 'paused') return;
      const car = game.car, dog = game.dog;
      if (game.actor !== 'dog') {
        const src = activeActor();
        if (game.actor === 'car') {
          car.vx = 0; car.vy = 0; car.speed = 0; car.vf = 0; car.steer = 0;
          car.braking = false; car.drifting = false; car.offroad = false;
        } else {
          game.human.vx = 0; game.human.vy = 0; game.human.speed = 0;
          game.mouse.down = false;
        }
        const spot = findDogSpot(src.x, src.y, src.h);
        dog.x = spot.x; dog.y = spot.y; dog.h = src.h;
        dog.vx = 0; dog.vy = 0; dog.speed = 0; dog.sit = 0; dog.excited = 1;
        dog.distract = null; dog.bubble = ''; dog._dustAcc = 0;
        dog.nextDistractAt = game.time + 5 + Math.random() * 6;
        game.actor = 'dog';
        game._lastX = dog.x; game._lastY = dog.y;
        game._skidPrev = null;
        sound.ensure(); sound.bark();
        showToast(`<strong>${t('toastDogOffTitle')}</strong><span>${t('toastDogOffSub')}</span>`, '', 2800);
      } else {
        dog.distract = null; dog.bubble = '';
        dog.speed = 0; dog.vx = 0; dog.vy = 0; dog.sit = 0;
        game.actor = 'car';
        game._lastX = car.x; game._lastY = car.y;
        sound.click();
        showToast(`<strong>${t('toastBackCarTitle')}</strong><span>${t('toastBackCarSub')}</span>`, '', 1800);
      }
      resetKeys();
      const actor = activeActor();
      game.cam.x = actor.x; game.cam.y = actor.y;
      game.cam.rot = desiredCamRot();
      updateDogButton();
      updateHumanButton();
      updateCamButton();
    }

    // ── on-foot human, weapons and shooting ────────────────────────────────
    function selectWeapon(i) {
      i = clamp(Math.round(i), 0, WEAPONS.length - 1);
      const changed = game.human.weapon !== i;
      game.human.weapon = i;
      if (changed && game.state === 'playing' && game.actor === 'human') {
        sound.click();
        showToast(`<strong>${t('wpnSelected', { name: t(WEAPONS[i].nameKey) })}</strong>`, '', 1100);
      }
      updateActorUi();
    }

    function cycleWeapon(dir = 1) {
      selectWeapon((game.human.weapon + dir + WEAPONS.length) % WEAPONS.length);
    }

    function toggleHuman() {
      if (game.state !== 'playing' && game.state !== 'paused') return;
      const car = game.car, dog = game.dog, hum = game.human;
      if (game.actor === 'human') {
        hum.vx = 0; hum.vy = 0; hum.speed = 0; hum.cooldown = 0; hum.muzzle = 0; hum.kick = 0;
        game.mouse.down = false;
        game.actor = 'car';
        game._lastX = car.x; game._lastY = car.y;
        sound.click();
        resetKeys();
        showToast(`<strong>${t('toastCarTitle')}</strong><span>${t('toastCarSub')}</span>`, '', 1800);
      } else {
        const src = activeActor();
        if (game.actor === 'car') {
          car.vx = 0; car.vy = 0; car.speed = 0; car.vf = 0; car.steer = 0;
          car.braking = false; car.drifting = false; car.offroad = false;
        } else {
          dog.speed = 0; dog.vx = 0; dog.vy = 0; dog.distract = null; dog.bubble = '';
        }
        const spot = findDogSpot(src.x, src.y, src.h);
        hum.x = spot.x; hum.y = spot.y; hum.h = src.h; hum.aimH = src.h;
        hum.vx = 0; hum.vy = 0; hum.speed = 0; hum.anim = 0; hum.cooldown = 0; hum.muzzle = 0; hum.kick = 0;
        game.actor = 'human';
        game._lastX = hum.x; game._lastY = hum.y;
        game.mouse.down = false;
        sound.ensure(); sound.click();
        showToast(`<strong>${t('toastFootTitle')}</strong><span>${t('toastFootSub')}</span>`, '', 2400);
      }
      resetKeys();
      const actor = activeActor();
      game.cam.x = actor.x; game.cam.y = actor.y; game.cam.rot = desiredCamRot();
      updateHumanButton(); updateDogButton(); updateCamButton();
    }

    function findAutoTarget(x, y, radius) {
      let best = null, bd = radius;
      for (const p of city.peds) {
        if (p.state === 'down') continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bd) { bd = d; best = { x: p.x, y: p.y }; }
      }
      for (const a of animals.list) {
        if (a.hitDown || (a.alt || 0) > 1.6) continue;
        const d = Math.hypot(a.x - x, a.y - y);
        if (d < bd) { bd = d; best = { x: a.x, y: a.y }; }
      }
      if (game.suspect) {
        const d = Math.hypot(game.suspect.x - x, game.suspect.y - y);
        if (d < bd) { bd = d; best = { x: game.suspect.x, y: game.suspect.y }; }
      }
      return best;
    }

    function updateHumanPhysics(dt) {
      const h = game.human, k = keys;
      const fpv = viewMode === 'fpv';
      if (fpv) {
        const turn = (k.right ? 1 : 0) - (k.left ? 1 : 0);
        if (turn) h.h = wrapAngle(h.h + turn * 2.4 * dt);
        const fwd = (k.gas ? 1 : 0) - (k.brake ? 1 : 0);
        h.vx = damp(h.vx, Math.cos(h.h) * fwd * 4.8, 14, dt);
        h.vy = damp(h.vy, Math.sin(h.h) * fwd * 4.8, 14, dt);
        h.aimH = h.h;
      } else {
        const rx = (k.right ? 1 : 0) - (k.left ? 1 : 0);
        const ry = (k.brake ? 1 : 0) - (k.gas ? 1 : 0);
        let mx = 0, my = 0;
        if (rx || ry) { const l = Math.hypot(rx, ry); mx = rx / l; my = ry / l; }
        h.vx = damp(h.vx, mx * 5.3, 12, dt);
        h.vy = damp(h.vy, my * 5.3, 12, dt);
        let aimH = h.aimH;
        if (game.mouse.has && (game.time - game.mouse.movedAt < 6)) {
          const camp = game.cam, rot = camp.rot || 0, c = Math.cos(rot), sn = Math.sin(rot);
          const ux = (game.mouse.x - gfx.w / 2) / camp.zoom, uy = (game.mouse.y - gfx.h / 2) / camp.zoom;
          const wx = camp.x + ux * c + uy * sn;
          const wy = camp.y - ux * sn + uy * c;
          aimH = Math.atan2(wy - h.y, wx - h.x);
        } else {
          const autoAim = el.app.classList.contains('is-touch');
          const target = autoAim ? findAutoTarget(h.x, h.y, 46) : null;
          if (target && (keys.hand || game.mouse.down)) aimH = Math.atan2(target.y - h.y, target.x - h.x);
          else if (target && !(rx || ry)) aimH = Math.atan2(target.y - h.y, target.x - h.x);
          else if (mx || my) aimH = Math.atan2(my, mx);
        }
        h.aimH = aimH;
        h.h = wrapAngle(h.h + wrapAngle(aimH - h.h) * (1 - Math.exp(-14 * dt)));
      }
      const nx = h.x + h.vx * dt, ny = h.y + h.vy * dt;
      let px = nx, py = ny;
      if (W.hitsBuildingCircle(nx, ny, 0.42)) {
        if (!W.hitsBuildingCircle(nx, h.y, 0.42)) { px = nx; py = h.y; }
        else if (!W.hitsBuildingCircle(h.x, ny, 0.42)) { px = h.x; py = ny; }
        else { px = h.x; py = h.y; }
        h.vx *= 0.2; h.vy *= 0.2;
      }
      const minX = W.bounds.minX + 18, maxX = W.bounds.maxX - 18;
      const minY = W.bounds.minY + 18, maxY = W.bounds.maxY - 18;
      h.x = clamp(px, minX, maxX);
      h.y = clamp(py, minY, maxY);
      h.speed = Math.hypot(h.vx, h.vy);
      h.anim += dt * (0.6 + h.speed * 0.7);
      h.muzzle = Math.max(0, h.muzzle - dt);
      h.cooldown = Math.max(0, h.cooldown - dt);
      h.kick = Math.max(0, h.kick - dt * 4.5);

      const moved = Math.hypot(h.x - game._lastX, h.y - game._lastY);
      if (moved < 6) game.stats.distance += moved;
      game._lastX = h.x; game._lastY = h.y;
      const kmh = h.speed * 3.6;
      if (kmh > game.stats.topSpeed) game.stats.topSpeed = kmh;

      if ((keys.hand || game.mouse.down) && h.cooldown <= 0) fireWeapon();
    }

    function addImpact(x, y, z, kind) {
      game.impacts.push({ x, y, z, kind, seed: Math.random() * 1000, t: game.time });
      if (game.impacts.length > 240) game.impacts.shift();
    }
    function addTracer(x1, y1, x2, y2, color, width, life) {
      game.tracers.push({ x1, y1, x2, y2, color: color || '#ffe6a0', width: width || 0.11, t: game.time, life: life || 0.07 });
      if (game.tracers.length > 60) game.tracers.shift();
    }
    function puff(x, y, color, count, speed = 3.5) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU, v = speed * (0.25 + Math.random() * 0.85);
        game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.25 + Math.random() * 0.4, maxLife: 0.65, size: 0.15 + Math.random() * 0.24, color, alpha: 0.9 });
      }
      if (game.particles.length > 280) game.particles.splice(0, game.particles.length - 280);
    }

    function fireWeapon() {
      const h = game.human, w = WEAPONS[h.weapon];
      h.cooldown = w.cd;
      h.muzzle = 0.085;
      h.kick = Math.min(1, (h.kick || 0) + (w.id === 'rpg' ? 1 : 0.32));
      game.shake = Math.max(game.shake, w.shake);
      sound.gunshot(w.sound);
      const base = viewMode === 'fpv' ? h.h : h.aimH;
      const ang = base + (Math.random() - 0.5) * 2 * w.spread;
      const ox = h.x + Math.cos(ang) * 0.55, oy = h.y + Math.sin(ang) * 0.55;
      if (w.id === 'rpg') fireRPG(ox, oy, ang, w);
      else fireBullet(ox, oy, ang, w);
    }

    function fireBullet(ox, oy, ang, w) {
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const step = 0.9;
      let hit = null;
      for (let t = 1.3; t < w.range; t += step) {
        const x = ox + dx * t, y = oy + dy * t;
        if (x < W.bounds.minX + 12 || x > W.bounds.maxX - 12 || y < W.bounds.minY + 12 || y > W.bounds.maxY - 12) {
          hit = { x, y, z: 0.1, type: 'ground' }; break;
        }
        if (W.hitsBuildingCircle(x, y, 0.09)) {
          hit = { x, y, z: 1.0 + Math.random() * 0.9, type: 'building' }; break;
        }
        let found = false;
        for (const p of city.peds) {
          if (p.state === 'down') continue;
          if (Math.hypot(p.x - x, p.y - y) < 0.66) { hit = { x, y, z: 1.05, type: 'ped', ref: p }; found = true; break; }
        }
        if (found) break;
        for (const a of animals.list) {
          if (a.hitDown || (a.alt || 0) > 1.6) continue;
          const rr = a.species === 'dog' ? 0.7 : a.species === 'cat' ? 0.62 : 0.44;
          if (Math.hypot(a.x - x, a.y - y) < rr) { hit = { x, y, z: a.species === 'dog' ? 0.85 : 0.4, type: 'animal', ref: a }; found = true; break; }
        }
        if (found) break;
        if (game.suspect && Math.hypot(game.suspect.x - x, game.suspect.y - y) < 2.2) {
          hit = { x, y, z: 0.95, type: 'suspect' }; break;
        }
        for (const c of city.cars) {
          if (!c.route) continue;
          if (Math.hypot(c.x - x, c.y - y) < 1.6) { hit = { x, y, z: 0.8, type: 'ambcar', ref: c }; found = true; break; }
        }
        if (found) break;
      }
      if (!hit) hit = { x: ox + dx * w.range, y: oy + dy * w.range, z: 0.05, type: 'none' };
      addTracer(ox, oy, hit.x, hit.y, '#ffe6a0', 0.095, 0.07);
      applyShotHit(hit, ang, w);
    }

    function applyShotHit(hit, ang, w) {
      if (hit.type === 'building') {
        addImpact(hit.x, hit.y, hit.z, 'bullet');
        spawnSparks(hit.x, hit.y, 5, '#d8c8aa', 5);
        puff(hit.x, hit.y, '#c9b89a', 4, 3);
        city.panic(hit.x, hit.y, 24);
        animals.panicNear(hit.x, hit.y, 26);
      } else if (hit.type === 'ground' || hit.type === 'none') {
        addImpact(hit.x, hit.y, 0.02, 'ground');
        puff(hit.x, hit.y, '#b7a37d', 4, 3);
      } else if (hit.type === 'ped' && hit.ref) {
        const p = hit.ref;
        p.state = 'down'; p.downT = 0; p.panicT = 0; p.speed = 0; p.tx = null;
        puff(hit.x, hit.y, '#a83228', 7, 3.4);
        puff(hit.x, hit.y, '#d8c8aa', 4, 2.6);
        city.panic(hit.x, hit.y, 30);
        animals.panicNear(hit.x, hit.y, 32);
      } else if (hit.type === 'animal' && hit.ref) {
        const a = hit.ref;
        a.hitDown = game.time + 9;
        a.scared = 0; a.speed = 0;
        const col = a.species === 'pigeon' ? '#ece8e0' : a.species === 'butterfly' ? '#e8c15a' : '#b07a48';
        puff(hit.x, hit.y, col, 7, 3.2);
        animals.panicNear(hit.x, hit.y, 28);
        city.panic(hit.x, hit.y, 20);
      } else if (hit.type === 'ambcar') {
        spawnSparks(hit.x, hit.y, 7, '#ffd27a', 8);
        puff(hit.x, hit.y, '#c8ced0', 3, 2.4);
        city.panic(hit.x, hit.y, 16);
      } else if (hit.type === 'suspect' && game.suspect) {
        const su = game.suspect;
        su.health = Math.max(0, su.health - w.dmg * 0.45);
        su.stagger = 0.6; su.speed *= 0.4;
        spawnSparks(hit.x, hit.y, 7, '#ffd27a', 8);
        if (su.health <= 0) { endPolice(true); return; }
        if (game.mode === 'police') el.pursuitFill.style.width = `${(su.health / su.maxHealth * 100).toFixed(1)}%`;
      }
      // Near-miss panic for peds around the line of fire.
      if (hit.type === 'building' || hit.type === 'ground' || hit.type === 'none') {
        // already panicked above for building
      }
    }

    function fireRPG(ox, oy, ang, w) {
      const dx = Math.cos(ang), dy = Math.sin(ang);
      let hx = ox + dx * w.range, hy = oy + dy * w.range, hz = 0.2;
      for (let t = 1.4; t < w.range; t += 1.1) {
        const x = ox + dx * t, y = oy + dy * t;
        if (x < W.bounds.minX + 12 || x > W.bounds.maxX - 12 || y < W.bounds.minY + 12 || y > W.bounds.maxY - 12) { hx = x; hy = y; hz = 0.15; break; }
        if (W.hitsBuildingCircle(x, y, 0.12)) { hx = x; hy = y; hz = 1.15 + Math.random() * 0.5; break; }
        let found = false;
        for (const p of city.peds) { if (p.state !== 'down' && Math.hypot(p.x - x, p.y - y) < 0.8) { hx = x; hy = y; hz = 1.0; found = true; break; } }
        if (!found) for (const a of animals.list) { if (!a.hitDown && (a.alt || 0) < 1.6 && Math.hypot(a.x - x, a.y - y) < 0.6) { hx = x; hy = y; hz = 0.4; found = true; break; } }
        if (!found && game.suspect && Math.hypot(game.suspect.x - x, game.suspect.y - y) < 2.2) { hx = x; hy = y; hz = 1.0; found = true; }
        if (found) break;
      }
      addTracer(ox, oy, hx, hy, '#ffb347', 0.3, 0.12);
      explodeAt(hx, hy, hz, w);
    }

    function explodeAt(x, y, z, w) {
      addImpact(x, y, z, 'rpg');
      game.shake = Math.max(game.shake, 14);
      game.bursts.push({ x, y, t: game.time, color: '#ffb347' });
      sound.explosion();
      spawnSparks(x, y, 30, '#ffb347', 18);
      puff(x, y, '#ffe08a', 14, 9);
      puff(x, y, '#5c6462', 18, 5);
      puff(x, y, '#b7a37d', 12, 6);
      const R = w.splash || 8.5;
      for (const p of city.peds) {
        if (p.state === 'down') continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < R) { p.state = 'down'; p.downT = 0; p.panicT = 0; p.speed = 0; p.tx = null; puff(p.x, p.y, '#a83228', 4, 2.4); }
      }
      for (const a of animals.list) {
        if (a.hitDown) continue;
        if (Math.hypot(a.x - x, a.y - y) < R) { a.hitDown = game.time + 9; a.speed = 0; }
      }
      city.panic(x, y, 42);
      animals.panicNear(x, y, 44);
      if (game.suspect) {
        const d = Math.hypot(game.suspect.x - x, game.suspect.y - y);
        if (d < R + 1.5) {
          game.suspect.health = Math.max(0, game.suspect.health - 70);
          game.suspect.stagger = 1.0;
          if (game.suspect.health <= 0) { endPolice(true); return; }
          if (game.mode === 'police') el.pursuitFill.style.width = `${(game.suspect.health / game.suspect.maxHealth * 100).toFixed(1)}%`;
        }
      }
    }

    // ── pickup / delivery ──────────────────────────────────────────────────    // ── pickup / delivery ──────────────────────────────────────────────────
    function checkTarget() {
      if (game.mode !== 'shift' || !game.targetPlace) return;
      const p = game.targetPlace;
      const actor = activeActor();
      if (Math.hypot(actor.x - p.x, actor.y - p.y) > C.PICKUP_RADIUS) return;

      if (game.phase === 'pickup') {
        const picked = p;
        if (!chooseDropoff()) return;
        refreshMission();
        recalcRoute();
        game._routeTimer = 0.4;
        game.bursts.push({ x: picked.x, y: picked.y, t: game.time, color: '#ffc857' });
        sound.pickup();
        showToast(t('toastParcel', { name: escapeHtml(game.targetPlace.name) }), 'cyan', 2600);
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
      showToast(t('toastDelivered', { pts: fmtInt(earned), time: bonusTime, name: escapeHtml(dropped.name) }), 'good', 2800);

      if (!choosePickup(game.lastDropIndex)) {
        refreshMission();
        return;
      }
      refreshMission();
      recalcRoute();
      game._routeTimer = 0.4;
    }

    // ── police pursuit ─────────────────────────────────────────────────────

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
        const cop = activeActor();
        const awayFromCop = Math.hypot(p.x - cop.x, p.y - cop.y);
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
      const s = game.suspect, car = activeActor();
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
      const s = game.suspect, car = activeActor();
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
            showToast(t('toastRam', { hp: s.health }), 'warn', 1300);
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
      game._overState = { mode: 'police', caught, timeLeft };
      game._newBest = isNew;
      updateOverText();
      app.dataset.state = 'gameover';
      el.over.classList.remove('hidden');
      el.pause.classList.add('hidden');
      hideBadge();
      el.offroad.classList.remove('show');
      el.speedCard.classList.remove('warn');
      updateBestUi();
    }

    // ── respawn at the player's chosen home ────────────────────────────────
    function respawnHome() {
      if (game.state !== 'playing') return;
      const home = game.home || DEFAULT_HOME;
      if (!home) return;
      if (game.actor === 'dog') {
        const d = game.dog;
        d.x = home.x; d.y = home.y; d.h = home.h;
        if (W.hitsBuildingCircle(d.x, d.y, 0.6)) {
          const sp = findDogSpot(home.x, home.y, home.h);
          d.x = sp.x; d.y = sp.y;
        }
        d.vx = 0; d.vy = 0; d.speed = 0; d.sit = 0; d.distract = null; d.bubble = '';
        d.nextDistractAt = game.time + 6 + Math.random() * 6;
        game._lastX = d.x; game._lastY = d.y;
        game.cam.x = d.x; game.cam.y = d.y;
        sound.click();
        showToast(`<strong>${t('toastHomeTitle')}</strong><span>${escapeHtml(t('toastHomeDog', { label: home.label }))}</span>`, '', 1600);
        return;
      }
      if (game.actor === 'human') {
        const h = game.human;
        h.x = home.x; h.y = home.y; h.h = home.h; h.aimH = home.h;
        if (W.hitsBuildingCircle(h.x, h.y, 0.45)) {
          const sp = findDogSpot(home.x, home.y, home.h);
          h.x = sp.x; h.y = sp.y;
        }
        h.vx = 0; h.vy = 0; h.speed = 0; h.cooldown = 0; h.muzzle = 0;
        game._lastX = h.x; game._lastY = h.y;
        game.cam.x = h.x; game.cam.y = h.y;
        sound.click();
        showToast(`<strong>${t('toastHomeTitle')}</strong><span>${escapeHtml(t('toastHomeCar', { label: home.label }))}</span>`, '', 1600);
        return;
      }
      const car = game.car;
      car.x = home.x; car.y = home.y; car.h = home.h;
      car.vx = 0; car.vy = 0; car.steer = 0; car.speed = 0; car.vf = 0;
      car.offroad = false; car.near = W.nearestRoad(car.x, car.y, 16);
      game.shake = 0; game._skidPrev = null;
      game.cam.x = car.x; game.cam.y = car.y;
      sound.click();
      showToast(`<strong>${t('toastHomeTitle')}</strong><span>${escapeHtml(t('toastHomeCar', { label: home.label }))}</span>`, '', 1600);
    }

    // ── reset car to nearest road ──────────────────────────────────────────
    function resetCar() {
      if (game.state !== 'playing') return;
      if (game.actor === 'dog') {
        const d = game.dog, car = game.car;
        const spot = findDogSpot(car.x, car.y, car.h);
        d.x = spot.x; d.y = spot.y; d.h = car.h;
        d.vx = 0; d.vy = 0; d.speed = 0; d.sit = 0; d.distract = null; d.bubble = '';
        d.nextDistractAt = game.time + 6 + Math.random() * 6;
        game._lastX = d.x; game._lastY = d.y;
        game.cam.x = d.x; game.cam.y = d.y;
        sound.click();
        showToast(`<strong>${t('toastBackBumperTitle')}</strong><span>${t('toastBackBumperSub')}</span>`, '', 1500);
        return;
      }
      if (game.actor === 'human') {
        const h = game.human, car = game.car;
        const spot = findDogSpot(car.x, car.y, car.h);
        h.x = spot.x; h.y = spot.y; h.h = car.h; h.aimH = car.h;
        h.vx = 0; h.vy = 0; h.speed = 0; h.cooldown = 0;
        game._lastX = h.x; game._lastY = h.y;
        game.cam.x = h.x; game.cam.y = h.y;
        sound.click();
        showToast(`<strong>${t('toastBackBumperTitle')}</strong><span>${t('toastBackBumperSub')}</span>`, '', 1500);
        return;
      }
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
      showToast(`<strong>${t('toastResetRoadTitle')}</strong><span>${escapeHtml(roadDisplayName(near.name))}</span>`, '', 1500);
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
      const actor = activeActor();
      const dogOn = game.actor === 'dog';
      const humanOn = game.actor === 'human';
      const kmh = Math.round((actor.speed || 0) * 3.6);
      setText(el.speed, String(kmh));
      let gear = 'N';
      if (humanOn) gear = HD.i18n.lang === 'pl' ? 'PIESZO' : 'FOOT';
      else if (dogOn) gear = HD.i18n.lang === 'pl' ? 'PIES' : 'DOG';
      else if (actor.vf < -0.4) gear = 'R';
      else if (kmh > 2) gear = String(Math.min(5, Math.floor(kmh / 24) + 1));
      setText(el.gear, gear);
      el.gear.classList.toggle('dog', dogOn);
      el.gear.classList.toggle('human', humanOn);
      el.speedFill.style.width = `${(clamp((actor.speed || 0) / activeMax(), 0, 1) * 100).toFixed(0)}%`;

      let street;
      if (humanOn) {
        const near = W.nearestRoad(actor.x, actor.y, 1);
        street = near && near.d <= 16 ? roadDisplayName(near.name) : t('onFoot');
      } else if (dogOn) {
        const near = W.nearestRoad(actor.x, actor.y, 1);
        const onStreet = near && near.d <= C.ROAD_WIDTHS[near.cls] / 2 + 1.2;
        street = actor.distract
          ? t('onMission')
          : onStreet ? roadDisplayName(near.name) : t('grassGardens');
      } else {
        const info = actor.near;
        street = info && info.d <= 16 ? roadDisplayName(info.name) : t('offRoad');
      }
      setText(el.street, street);
      setText(el.odo, t('odoFmt', { km: (game.stats.distance / 1000).toFixed(1) }));

      const warn = game.actor === 'car' && !!actor.offroad;
      if (warn !== game._offroadShown) {
        game._offroadShown = warn;
        el.offroad.classList.toggle('show', warn);
        el.speedCard.classList.toggle('warn', warn);
      }

      if (game.mode === 'free') {
        setText(el.score, `${(game.stats.distance / 1000).toFixed(2)} km`);
        setText(el.deliveries, `${Math.round(game.stats.topSpeed)} km/h`);
      } else if (game.targetPlace) {
        const d = Math.hypot(game.targetPlace.x - actor.x, game.targetPlace.y - actor.y);
        const ds = fmtDist(d);
        setText(el.missionDist, ds);
        setText(el.tbDist, ds);
      }
    }

    function showPassing(text) {
      const pass = game._pass || (game._pass = { road: '', building: '', until: 0 });
      pass.until = game.time + 2.8;
      if (!el.passing) return;
      el.passing.textContent = text;
      el.passing.classList.remove('show');
      void el.passing.offsetWidth;
      el.passing.classList.add('show');
    }

    function updatePassing() {
      const actor = activeActor();
      if (!actor) return;
      const pass = game._pass || (game._pass = { road: '', building: '', until: 0 });
      const near = W.nearestRoad(actor.x, actor.y, 1);
      const onRoad = near && near.d <= Math.max(12, C.ROAD_WIDTHS[near.cls] / 2 + 6);
      const roadName = onRoad && near.name ? near.name : '';
      if (roadName && roadName !== pass.road) {
        pass.road = roadName;
        showPassing(t('nowOn', { name: roadDisplayName(roadName) }));
        el.street.classList.remove('pulse');
        void el.street.offsetWidth;
        el.street.classList.add('pulse');
        if (sound.passTone) sound.passTone();
      } else if (!roadName) {
        pass.road = '';
      }
      let best = null, bd = 1e9;
      for (const l of gfx.buildingLabels) {
        const rad = l.rank === 2 ? 36 : l.rank === 1 ? 30 : 24;
        const d = Math.hypot(l.x - actor.x, l.y - actor.y);
        if (d < rad && d < bd) { bd = d; best = l; }
      }
      if (best) {
        const key = `${best.name}|${best.x.toFixed(1)}`;
        if (key !== pass.building) {
          pass.building = key;
          showPassing(t('passingLandmark', { name: best.name.toUpperCase() }));
          if (sound.passTone) sound.passTone();
        }
      } else if (pass.building) {
        pass.building = '';
      }
      if (pass.until && game.time >= pass.until) {
        pass.until = 0;
        if (el.passing) el.passing.classList.remove('show');
      }
    }

    function updateAmbientSound(dt) {
      const amb = game.amb || (game.amb = { barkAt: 2.5, carAt: 4, chatAt: 4, hornAt: 12 });
      const actor = activeActor();
      if (!actor) return;
      amb.barkAt -= dt;
      if (amb.barkAt <= 0) {
        amb.barkAt = 4 + Math.random() * 8;
        let best = null, bd = 1e9;
        for (const a of animals.list) {
          if (a.species !== 'dog') continue;
          const d = Math.hypot(a.x - actor.x, a.y - actor.y);
          if (d < bd) { bd = d; best = a; }
        }
        if (best && bd < 90) {
          const vol = clamp(1 - bd / 95, 0.16, 1) * 0.6;
          const pitch = best.variant === 'corgi' ? 1.35 : best.variant === 'chocolate' ? 0.85 : 1.05;
          sound.ambientBark(vol, pitch);
        } else if (Math.random() < 0.55) {
          sound.ambientBark(0.12 + Math.random() * 0.1, 0.9 + Math.random() * 0.45);
        }
      }
      amb.carAt -= dt;
      if (amb.carAt <= 0) {
        amb.carAt = 6 + Math.random() * 9;
        sound.passingCar(0.3 + Math.random() * 0.28);
      }
      amb.chatAt -= dt;
      if (amb.chatAt <= 0) {
        amb.chatAt = 4.5 + Math.random() * 7;
        const nearP = city.nearestPed(actor.x, actor.y);
        if (nearP && nearP.d < 34) {
          sound.chatter(clamp(1 - nearP.d / 40, 0.2, 1) * 0.62);
        }
      }
      amb.hornAt -= dt;
      if (amb.hornAt <= 0) {
        amb.hornAt = 18 + Math.random() * 26;
        if (Math.random() < 0.6) sound.horn(0.24 + Math.random() * 0.2);
      }
    }

    function weatherSubtitle() {
      return game.weatherMode === 1 ? t('weatherRain') : game.weatherMode === 2 ? t('weatherSnow') : t('weatherClear');
    }

    function applyWeatherMode(mode) {
      game.weatherMode = ((Math.round(mode) % 3) + 3) % 3;
      game.rainTarget = game.weatherMode === 1 ? 1 : 0;
      game.snowTarget = game.weatherMode === 2 ? 1 : 0;
      game.weatherTimer = game.weatherMode === 0 ? 36 + Math.random() * 20 : 27 + Math.random() * 14;
    }

    function updateEnvironment(dt) {
      game.tod = (game.tod + dt / 300) % 1;
      game.weatherTimer -= dt;
      if (game.weatherTimer <= 0) {
        applyWeatherMode(game.weatherMode + 1);
        if (game.state === 'playing') {
          showToast(`<strong>${t('weatherTitle')}</strong><span>${weatherSubtitle()}</span>`, '', 1800);
        }
      }
      game.rain = damp(game.rain, game.rainTarget, 0.55, dt);
      game.snow = damp(game.snow, game.snowTarget, 0.55, dt);
    }

    function toggleWeather() {
      applyWeatherMode(game.weatherMode + 1);
      sound.click();
      if (game.state === 'playing') {
        showToast(`<strong>${t('weatherTitle')}</strong><span>${weatherSubtitle()}</span>`, '', 1800);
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

    function applyModeHud() {
      if (game.mode === 'police') {
        el.modeLabel.textContent = t('modePolice');
        el.scoreLabel.textContent = t('labelScore');
        el.deliveriesLabel.textContent = t('labelRamHits');
        el.timerLabel.textContent = t('labelPursuitLeft');
      } else if (game.mode === 'shift') {
        el.modeLabel.textContent = t('modeShift');
        el.scoreLabel.textContent = t('labelScore');
        el.deliveriesLabel.textContent = t('labelDeliveries');
        el.timerLabel.textContent = t('labelShiftLeft');
      } else {
        el.modeLabel.textContent = t('modeFree');
        el.scoreLabel.textContent = t('labelDistance');
        el.deliveriesLabel.textContent = t('labelTopSpeed');
        el.timerLabel.textContent = t('labelShiftLeft');
      }
    }

    function updatePauseText() {
      if (game.mode === 'police') {
        el.pauseKicker.textContent = t('kickerPursuitHold');
        el.pauseCopy.textContent = t('copyPursuitHold');
        el.btnPauseRestart.querySelector('span').textContent = t('btnRestartPursuit');
      } else if (game.mode === 'shift') {
        el.pauseKicker.textContent = t('kickerBreath');
        el.pauseCopy.textContent = t('copyShiftPaused');
        el.btnPauseRestart.querySelector('span').textContent = t('btnRestartShift');
      } else {
        el.pauseKicker.textContent = t('kickerBreath');
        el.pauseCopy.textContent = t('copyFreePaused');
        el.btnPauseRestart.querySelector('span').textContent = t('btnRestart');
      }
    }

    function updateOverText() {
      const os = game._overState || { mode: game.mode };
      if (os.mode === 'police') {
        const caught = !!os.caught;
        el.overKicker.textContent = caught ? t('overPursuitComplete') : t('overTimeUp');
        el.overTitle.textContent = caught ? t('overSuspectCaught') : t('overSuspectEscaped');
        el.overScoreLabel.textContent = t('overFinalScore');
        el.newBest.textContent = t('overNewBestPursuit');
        el.overStat1Label.textContent = caught ? t('overTimeLeft') : t('labelRamHits');
        el.overDeliveries.textContent = caught ? fmtTime(os.timeLeft || 0) : String(game.ramHits);
        el.overStat4Label.textContent = t('overBestPursuit');
        el.overBest.textContent = fmtInt(bestPolice.score);
        el.btnAgain.querySelector('span').textContent = t('btnPursuitAgain');
      } else {
        el.overKicker.textContent = t('overTimeUp');
        el.overTitle.textContent = t('overShiftOver');
        el.overScoreLabel.textContent = t('overFinalScore');
        el.newBest.textContent = t('overNewBestShift');
        el.overStat1Label.textContent = t('labelDeliveries');
        el.overDeliveries.textContent = String(game.deliveries);
        el.overStat4Label.textContent = t('overBestShift');
        el.overBest.textContent = fmtInt(best.score);
        el.btnAgain.querySelector('span').textContent = t('btnAgain');
      }
      el.overScore.textContent = fmtInt(game.score);
      el.newBest.classList.toggle('hidden', !game._newBest);
      el.overDistance.textContent = `${(game.stats.distance / 1000).toFixed(1)} km`;
      el.overTop.textContent = `${Math.round(game.stats.topSpeed)} km/h`;
    }

    function showMenu() {
      game.state = 'menu'; game.mode = 'menu'; game.phase = null; game.target = null; game.targetPlace = null; game.route = null;
      game.suspect = null; game.ramHits = 0;
      game.actor = 'car';
      game.dog.distract = null; game.dog.bubble = '';
      game.mouse.down = false;
      updateDogButton();
      updateHumanButton();
      updateCamButton();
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
      if (el.passing) el.passing.classList.remove('show');
      game._pass = { road: '', building: '', until: 0 };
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
      game.actor = 'car';
      const dog = game.dog;
      const dspot = findDogSpot(sp.x, sp.y, sp.heading);
      dog.x = dspot.x; dog.y = dspot.y; dog.h = sp.heading; dog.vx = 0; dog.vy = 0; dog.speed = 0;
      dog.sit = 0; dog.excited = 0; dog.distract = null; dog.bubble = ''; dog._dustAcc = 0;
      dog.nextDistractAt = game.time + 6 + Math.random() * 6;
      const hum = game.human;
      hum.x = dspot.x; hum.y = dspot.y; hum.h = sp.heading; hum.aimH = sp.heading;
      hum.vx = 0; hum.vy = 0; hum.speed = 0; hum.anim = 0; hum.cooldown = 0; hum.muzzle = 0; hum.kick = 0;
      game.impacts = []; game.tracers = []; game.mouse.down = false;
      updateDogButton();
      updateHumanButton();
      updateCamButton();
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
      game._pass = { road: '', building: '', until: 0 };
      if (el.passing) el.passing.classList.remove('show');
      game.amb = { barkAt: 2 + Math.random() * 2, carAt: 3 + Math.random() * 4, chatAt: 3 + Math.random() * 3, hornAt: 12 + Math.random() * 12 };
      game.tod = 0.58; game.rain = 0; game.rainTarget = 0; game.snow = 0; game.snowTarget = 0; game.weatherMode = 0; game.weatherTimer = 22;
      game.mouse.has = false; game.mouse.movedAt = -10;
      city.time = game.time;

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
      setText(el.odo, t('odoFmt', { km: '0.0' }));
      applyModeHud();

      if (mode === 'shift') {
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
        showToast(t('toastShiftStarted'), '', 2800);
      } else if (mode === 'police') {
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
        showToast(t('toastPursuitStarted'), 'warn', 3200);
      } else {
        setText(el.score, '0.00 km');
        setText(el.deliveries, '0 km/h');
        refreshMission();
        setText(el.missionDist, '');
        showToast(t('toastFreeRoam'), '', 3000);
      }
      lastFrame = performance.now();
    }

    function pauseGame() {
      if (game.state !== 'playing') return;
      game.state = 'paused';
      app.dataset.state = 'paused';
      resetKeys();
      sound.silence();
      updatePauseText();
      updateHomeUi();
      populateMusicSelects();
      populateModeSelect();
      updateLangButtons();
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
      game._overState = { mode: 'shift' };
      game._newBest = isNew;
      updateOverText();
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
      if (game.actor === 'dog') updateDogPhysics(dt);
      else if (game.actor === 'human') updateHumanPhysics(dt);
      else updateCarPhysics(dt);
      if (game.tracers.length) game.tracers = game.tracers.filter((tr) => game.time - tr.t < tr.life);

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
      updateEnvironment(dt);
      if (game.skids.length > 900) game.skids.splice(0, game.skids.length - 900);
      updateCamera(dt);
      updateHudLive();
      updatePassing();
      updateAmbientSound(dt);
      updateBadge();

      if (game.actor !== 'car') {
        sound.silence();
      } else {
        const car = game.car;
        sound.update({
          speedKmh: Math.round(car.speed * 3.6),
          throttle: keys.gas,
          offroad: car.offroad,
          drifting: car.drifting,
          braking: car.braking,
          siren: game.mode === 'police' && !!game.suspect,
        });
      }
    }

    function frame(now) {
      const dt = clamp((now - lastFrame) / 1000, 0, 0.033);
      lastFrame = now;
      game.time += dt;
      if (game.state === 'menu') {
        attractT += dt;
        updateAttractCamera(dt);
        animals.update(dt, game);
      } else if (game.state === 'playing') {
        updatePlaying(dt);
        animals.update(dt, game);
        city.update(dt, game);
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
    const isTyping = (target) => target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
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
          if (k === 'hand') {
            if (game.actor === 'human') {
              if (game.human.cooldown <= 0) fireWeapon();
            } else if (game.actor === 'car' && game.car.speed < 1.5 && game.time - (game._footHintAt || -99) > 8) {
              game._footHintAt = game.time;
              showToast(`<strong>${t('toastFootHintTitle')}</strong><span>${t('toastFootHintSub')}</span>`, '', 2800);
            }
          }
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
      if (e.code === 'KeyE') { if (game.state === 'playing') toggleDog(); return; }
      if (e.code === 'KeyB') { if (game.state === 'playing' || game.state === 'paused') setHomeHere(); return; }
      if (e.code === 'KeyT') { if (game.state === 'playing' || game.state === 'paused') cycleMusic(); return; }
      if (e.code === 'KeyY') { if (game.state === 'playing') toggleWeather(); return; }
      if (e.code === 'KeyF') { if (game.state === 'playing') toggleHuman(); return; }
      if (/^(Digit|Numpad)[1-4]$/.test(e.code)) {
        if (game.state === 'playing') selectWeapon(Number(e.code.slice(-1)) - 1);
        return;
      }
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

    // Mouse aim + fire while on foot.
    const gameCanvas = gfx.canvas;
    const mousePos = (e) => {
      const r = gameCanvas.getBoundingClientRect();
      game.mouse.x = e.clientX - r.left;
      game.mouse.y = e.clientY - r.top;
      game.mouse.has = true;
      game.mouse.movedAt = game.time;
    };
    gameCanvas.addEventListener('mousemove', mousePos);
    gameCanvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (game.state === 'playing' && game.actor === 'human') {
        e.preventDefault();
        mousePos(e);
        game.mouse.down = true;
        if (game.human.cooldown <= 0) fireWeapon();
      } else if (game.state === 'playing' && game.time - (game._footHintAt || -99) > 8) {
        game._footHintAt = game.time;
        showToast(`<strong>${t('toastFootHintTitle')}</strong><span>${t('toastFootHintSub')}</span>`, '', 2800);
      }
    });
    window.addEventListener('mouseup', () => { game.mouse.down = false; });
    gameCanvas.addEventListener('wheel', (e) => {
      if (game.state === 'playing' && game.actor === 'human') {
        e.preventDefault();
        cycleWeapon(e.deltaY > 0 ? 1 : -1);
      }
    }, { passive: false });
    gameCanvas.addEventListener('contextmenu', (e) => { if (game.state === 'playing' && game.actor === 'human') e.preventDefault(); });

    window.addEventListener('blur', () => {
      game.mouse.down = false;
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
    if (el.btnShoot) bindClick(el.btnShoot, () => { startRun('free'); toggleHuman(); });
    if (el.modeSelect) el.modeSelect.addEventListener('change', () => { setActorMode(el.modeSelect.value); el.modeSelect.blur(); });
    bindClick(el.btnSound, () => { toggleSound(); el.btnSound.blur(); });
    bindClick(el.btnCam, () => { toggleCamera(); el.btnCam.blur(); });
    if (el.btnView) bindClick(el.btnView, () => { toggleView(); el.btnView.blur(); });
    if (el.btnDog) bindClick(el.btnDog, () => { toggleDog(); el.btnDog.blur(); });
    if (el.btnHuman) bindClick(el.btnHuman, () => { toggleHuman(); el.btnHuman.blur(); });
    document.querySelectorAll('.weapon-slot').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        btn.blur();
        if (game.state === 'playing') selectWeapon(Number(btn.dataset.w));
      });
    });
    bindClick(el.btnPause, () => { togglePause(); el.btnPause.blur(); });
    bindClick(el.btnResume, () => resumeGame());
    bindClick(el.btnPauseRestart, () => startRun(game.mode === 'free' ? 'free' : game.mode === 'police' ? 'police' : 'shift'));
    bindClick(el.btnPauseMenu, () => showMenu());
    bindClick(el.btnAgain, () => startRun(game.mode === 'police' ? 'police' : 'shift'));
    bindClick(el.btnOverFree, () => startRun('free'));
    bindClick(el.btnOverMenu, () => showMenu());
    [el.btnLangMenu, el.btnLangPause].forEach((b) => { if (b) bindClick(b, () => { toggleLanguage(); b.blur(); }); });
    if (el.btnSetHome) bindClick(el.btnSetHome, () => { setHomeHere(); el.btnSetHome.blur(); });
    document.querySelectorAll('.music-select').forEach((sel) => {
      sel.addEventListener('change', () => { setMusicTrack(Number(sel.value)); sel.blur(); });
    });

    // ── go ─────────────────────────────────────────────────────────────────
    HD.debug = { game, keys, startRun, showMenu, toggleCamera, toggleView, toggleDog, toggleHuman, setActorMode, selectWeapon, cycleWeapon, fireWeapon, respawnHome, setHomeHere, setMusicTrack, cycleMusic, toggleWeather, zoom: () => zoomMult, view: () => viewMode, lang: () => HD.i18n.lang, animals, city, gfx, WEAPONS };
    HD.i18n.onChange = applyLanguage;
    populateMusicSelects();
    populateModeSelect();
    updateLangButtons();
    updateHomeUi();
    updateSoundButton();
    updateCamButton();
    updateViewButton();
    updateDogButton();
    updateHumanButton();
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
      box.textContent = HD.i18n ? HD.i18n.t('bootError', { err: err && err.message ? err.message : err }) : `Could not start Hrubieszów Drive: ${err && err.message ? err.message : err}`;
      box.classList.remove('hidden');
    }
  }
})();
