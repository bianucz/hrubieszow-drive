/* Hrubieszów Drive — animals: ambient cats, dogs, squirrels, pigeons, butterflies, hedgehogs
   plus Biscuit the Cavalier King Charles Spaniel (player-controlled). */
(() => {
  'use strict';
  const HD = (window.HD = window.HD || {});
  const { clamp, damp, TAU } = HD.util;
  const W = HD.world;

  const CAV = {
    chestnut: '#a84b2a', chestnutDark: '#7b3220', chestnutLight: '#c76a41',
    white: '#f2ecdf', cream: '#d9cebb', nose: '#211917', eye: '#17110f',
    tongue: '#e98997', collar: '#c63b35', tag: '#ffd166',
  };
  const CAT_COLORS = {
    ginger: { base: '#c6783b', dark: '#96521f', light: '#e8d8bf' },
    tabby: { base: '#8b8272', dark: '#5f584b', light: '#d9cfbd' },
    grey: { base: '#727c84', dark: '#4c555c', light: '#e6e4dd' },
    black: { base: '#2e3136', dark: '#17191c', light: '#e7e1d5' },
    calico: { base: '#efe7d8', dark: '#3a332c', light: '#c9793f' },
  };
  const DOG_COLORS = {
    corgi: { base: '#c88a4a', dark: '#8f5a2a', light: '#f0e8da' },
    beagle: { base: '#a9703d', dark: '#2d2a26', light: '#f1ebe0' },
    mutt: { base: '#8b928f', dark: '#5d6462', light: '#e5e1d7' },
    chocolate: { base: '#6d4934', dark: '#4c3122', light: '#cbb59d' },
    lab: { base: '#d2b072', dark: '#a5844b', light: '#f0e4c9' },
  };
  const PIGEON_COLORS = {
    grey: { body: '#77848e', wing: '#5a656f', head: '#62707b', neck: '#3f8b7d' },
    white: { body: '#e6e2d8', wing: '#cbc6ba', head: '#dcd7cb', neck: '#c5bfb2' },
    charcoal: { body: '#454c54', wing: '#30363c', head: '#3a4047', neck: '#4f8f86' },
    blue: { body: '#77889c', wing: '#56677b', head: '#66788c', neck: '#4f8f86' },
  };
  const BUTTERFLY_COLORS = {
    orange: ['#e8892e', '#ffcf66', '#3b2a1c'],
    blue: ['#4f8fd6', '#9fd0ff', '#1c2c44'],
    yellow: ['#f1cf52', '#fff2a8', '#4a3a18'],
    white: ['#efe9dc', '#ffffff', '#5d574c'],
  };
  const SPECIES_SPEED = { cat: 7.8, dog: 7.2, squirrel: 8.9, pigeon: 9.5, hedgehog: 0.6 };

  const hexCache = new Map();
  function hexRgb(hex) {
    let c = hexCache.get(hex);
    if (!c) {
      const n = parseInt(hex.slice(1), 16);
      c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      hexCache.set(hex, c);
    }
    return c;
  }
  const ell = (ctx, x, y, rx, ry, rot = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // ── top-down player dog: Biscuit, a Blenheim Cavalier King Charles Spaniel ─
  function drawCavalierTop(ctx, d, time, zoom, rot) {
    const speed = d.speed || 0;
    const sp = clamp(speed / 4, 0, 1);
    const sit = clamp(d.sit || 0, 0, 1);
    const excited = clamp(d.excited || 0, 0, 1);
    const ph = time * (8 + speed * 1.4) + (d.anim || 0);
    const sniff = !!(d.distract && d.distract.phase === 'sniff');
    const wag = Math.sin(time * (7 + speed * 1.6) + 0.4) * (0.16 + excited * 0.34 + sit * 0.12);
    const bob = Math.sin(ph * 1.8) * 0.022 * sp;

    // Soft amber ring so you can always spot which dog is Biscuit.
    ctx.save();
    ctx.strokeStyle = `rgba(255, 208, 118, ${0.22 + 0.1 * Math.sin(time * 3.2)})`;
    ctx.lineWidth = 0.15;
    ctx.setLineDash([0.55, 0.45]);
    ctx.lineDashOffset = -time * 1.6;
    ctx.beginPath();
    ctx.ellipse(d.x, d.y, 1.58, 1.22, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();

    const SC = 1.95;
    // Ground shadow.
    ctx.save();
    ctx.translate(d.x + 0.4, d.y + 0.5);
    ctx.rotate(d.h);
    ctx.fillStyle = 'rgba(2, 6, 8, 0.42)';
    ell(ctx, 0, 0, 0.74 * SC, 0.33 * SC);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(d.x, d.y + bob);
    ctx.rotate(d.h);
    ctx.scale(SC, SC);

    // Feathered tail — wags fast when excited or sitting.
    ctx.lineCap = 'round';
    ctx.strokeStyle = CAV.chestnut;
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.moveTo(-0.4, 0);
    ctx.quadraticCurveTo(-0.68, wag * 0.45, -0.93, wag);
    ctx.stroke();
    ctx.strokeStyle = CAV.white;
    ctx.lineWidth = 0.11;
    ctx.beginPath();
    ctx.moveTo(-0.77, wag * 0.72);
    ctx.quadraticCurveTo(-0.86, wag * 0.88, -0.95, wag);
    ctx.stroke();

    // Legs — four little white paws in a run cycle.
    if (sit < 0.65) {
      ctx.globalAlpha = 1 - sit * 0.7;
      const legs = [[0.27, -0.205, 0], [0.27, 0.205, Math.PI], [-0.3, -0.205, Math.PI], [-0.3, 0.205, 0]];
      for (const [lx, ly, off] of legs) {
        const step = Math.sin(ph + off) * 0.17 * sp;
        ctx.fillStyle = CAV.white;
        ell(ctx, lx + step, ly, 0.105, 0.06);
        ctx.fill();
        ctx.strokeStyle = 'rgba(90, 72, 54, 0.45)';
        ctx.lineWidth = 0.018;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Body — white Blenheim base with chestnut saddle patches.
    ctx.fillStyle = CAV.white;
    ell(ctx, 0, 0, 0.46, 0.215);
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 34, 22, 0.34)';
    ctx.lineWidth = 0.028;
    ctx.stroke();
    ctx.fillStyle = CAV.cream;
    ell(ctx, -0.29, 0, 0.15, 0.15, 0);
    ctx.fill();
    ctx.fillStyle = CAV.chestnut;
    ell(ctx, -0.07, 0.02, 0.27, 0.148, 0.06);
    ctx.fill();
    ell(ctx, 0.15, -0.075, 0.16, 0.105, -0.2);
    ctx.fill();
    ctx.fillStyle = CAV.chestnutLight;
    ell(ctx, -0.14, -0.07, 0.12, 0.048, 0.1);
    ctx.fill();
    ell(ctx, 0.05, 0.095, 0.14, 0.04, 0.06);
    ctx.fill();

    // Collar and tag.
    ctx.strokeStyle = CAV.collar;
    ctx.lineWidth = 0.075;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(0.33, -0.165);
    ctx.lineTo(0.33, 0.165);
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.fillStyle = CAV.tag;
    ell(ctx, 0.345, 0.02, 0.042, 0.042);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 28, 8, 0.5)';
    ctx.lineWidth = 0.014;
    ctx.stroke();

    // Head.
    ctx.save();
    ctx.translate(0.48 + sit * 0.015, sniff ? 0.025 : 0);
    if (sit > 0.4) ctx.rotate(Math.sin(time * 1.1 + 0.5) * 0.09 * sit);
    ctx.fillStyle = CAV.white;
    ell(ctx, 0, 0, 0.24, 0.215);
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 34, 22, 0.32)';
    ctx.lineWidth = 0.028;
    ctx.stroke();
    // Chestnut eye patches leave a white blaze down the middle.
    ctx.fillStyle = CAV.chestnut;
    ell(ctx, -0.02, -0.135, 0.13, 0.082, -0.35);
    ctx.fill();
    ell(ctx, -0.02, 0.135, 0.13, 0.082, 0.35);
    ctx.fill();
    // Long feathered spaniel ears.
    const earSway = Math.sin(ph * 0.9 + 0.6) * 0.07 * sp + Math.sin(time * 2.1) * 0.035 * (1 - sp);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(-0.02, side * 0.12);
      ctx.rotate(-side * 0.92 + side * earSway);
      ctx.fillStyle = CAV.chestnut;
      ell(ctx, -0.1, 0, 0.32, 0.115);
      ctx.fill();
      ctx.strokeStyle = CAV.chestnutDark;
      ctx.lineWidth = 0.026;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(225, 152, 108, 0.5)';
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      ctx.moveTo(-0.08, -0.03);
      ctx.quadraticCurveTo(-0.24, -0.025, -0.38, 0.01);
      ctx.moveTo(-0.1, 0.035);
      ctx.quadraticCurveTo(-0.24, 0.045, -0.35, 0.05);
      ctx.stroke();
      ctx.restore();
    }
    // Muzzle, blaze, nose, tongue, eyes.
    ctx.fillStyle = CAV.white;
    ell(ctx, 0.16, 0, 0.14, 0.1);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ell(ctx, 0.06, 0, 0.095, 0.048);
    ctx.fill();
    ctx.fillStyle = CAV.nose;
    ell(ctx, 0.29, 0, 0.056, 0.045);
    ctx.fill();
    if (sp > 0.25 || excited > 0.2) {
      const pant = Math.sin(time * 12) * 0.012;
      ctx.fillStyle = CAV.tongue;
      ell(ctx, 0.285, 0.055, 0.036, 0.055 + pant);
      ctx.fill();
    }
    ctx.fillStyle = CAV.eye;
    ell(ctx, 0.075, -0.105, 0.032, 0.038);
    ctx.fill();
    ell(ctx, 0.075, 0.105, 0.032, 0.038);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 245, 232, 0.8)';
    ell(ctx, 0.085, -0.115, 0.011, 0.012);
    ctx.fill();
    ell(ctx, 0.085, 0.095, 0.011, 0.012);
    ctx.fill();
    ctx.restore();

    // Sniffing puffs in front of the nose.
    if (sniff) {
      ctx.strokeStyle = 'rgba(180, 235, 190, 0.8)';
      ctx.lineWidth = 0.035;
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const ph2 = ((time * 3 + k * 0.33) % 1);
        const r0 = 0.78 + ph2 * 0.35;
        ctx.globalAlpha = (1 - ph2) * 0.85;
        ctx.beginPath();
        ctx.arc(0.3, (k - 1) * 0.16, r0, -0.6, 0.6);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Speech bubble (screen-space text, counter-rotated).
    if (d.bubble) drawBubble(ctx, d.x, d.y - 2.45, d.bubble, zoom, rot);
  }

  function drawBubble(ctx, x, y, text, zoom, rot) {
    const s = 1 / Math.max(0.5, zoom) * 1.15;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-(rot || 0));
    ctx.scale(s, s);
    ctx.font = '800 11px Manrope, "Avenir Next", sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = tw + 18, bh = 19;
    ctx.fillStyle = 'rgba(255, 200, 87, 0.95)';
    ctx.strokeStyle = 'rgba(7, 15, 17, 0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    const r = 6;
    const x0 = -bw / 2, y0 = -bh;
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + bw, y0, x0 + bw, y0 + bh, r);
    ctx.arcTo(x0 + bw, y0 + bh, x0, y0 + bh, r);
    ctx.lineTo(4, y0 + bh);
    ctx.lineTo(0, y0 + bh + 5);
    ctx.lineTo(-4, y0 + bh);
    ctx.arcTo(x0, y0 + bh, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + bw, y0, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1a1305';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, y0 + bh / 2 + 0.5);
    ctx.restore();
  }

  // ── ambient top-down sprites ─────────────────────────────────────────────
  function drawCatTop(ctx, a, time) {
    const c = CAT_COLORS[a.variant] || CAT_COLORS.ginger;
    const moving = clamp(a.speed / 1.5, 0, 1);
    const sitting = a.state === 'sit';
    const ph = a.phase * 9;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.h);
    ctx.scale(1.7, 1.7);
    // shadow
    ctx.fillStyle = 'rgba(2, 6, 8, 0.36)';
    ell(ctx, 0.16, 0, 0.5, 0.17);
    ctx.fill();
    // tail
    const sway = Math.sin(time * 2.4 + a.seed * 9) * 0.22;
    ctx.strokeStyle = c.base;
    ctx.lineWidth = 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.34, 0);
    ctx.quadraticCurveTo(-0.6, sway * 0.7, -0.72, sway + (sitting ? 0.22 : 0.02));
    ctx.stroke();
    if (c.light !== c.base) {
      ctx.strokeStyle = c.dark;
      ctx.lineWidth = 0.085;
      ctx.beginPath();
      ctx.moveTo(-0.62, sway * 0.76);
      ctx.lineTo(-0.74, sway + (sitting ? 0.22 : 0.02));
      ctx.stroke();
    }
    // body
    ctx.fillStyle = c.base;
    ell(ctx, sitting ? -0.05 : -0.02, 0, sitting ? 0.27 : 0.36, sitting ? 0.21 : 0.155);
    ctx.fill();
    ctx.fillStyle = c.light;
    ell(ctx, sitting ? 0.02 : 0.05, 0, sitting ? 0.14 : 0.2, 0.1);
    ctx.fill();
    if (a.variant === 'calico') {
      ctx.fillStyle = CAT_COLORS.ginger.base;
      ell(ctx, -0.14, 0.06, 0.14, 0.1, 0.2);
      ctx.fill();
      ctx.fillStyle = CAT_COLORS.black.base;
      ell(ctx, 0.06, -0.07, 0.12, 0.08, -0.2);
      ctx.fill();
    } else if (a.variant === 'tabby' || a.variant === 'ginger') {
      ctx.strokeStyle = c.dark;
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const bx = -0.2 + k * 0.15;
        ctx.moveTo(bx, -0.12);
        ctx.quadraticCurveTo(bx + 0.05, 0, bx, 0.12);
      }
      ctx.stroke();
    }
    // legs
    if (!sitting) {
      ctx.fillStyle = c.light;
      for (const [lx, ly, off] of [[0.2, -0.12, 0], [0.2, 0.12, Math.PI], [-0.2, -0.12, Math.PI], [-0.2, 0.12, 0]]) {
        const st = Math.sin(ph + off) * 0.09 * moving;
        ell(ctx, lx + st, ly, 0.065, 0.042);
        ctx.fill();
      }
    }
    // head
    ctx.fillStyle = c.base;
    ell(ctx, 0.36, 0, 0.15, 0.145);
    ctx.fill();
    ctx.fillStyle = c.light;
    ell(ctx, 0.43, 0, 0.075, 0.075);
    ctx.fill();
    // ears
    ctx.fillStyle = c.base;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0.3, side * 0.1);
      ctx.lineTo(0.34, side * 0.22);
      ctx.lineTo(0.42, side * 0.09);
      ctx.closePath();
      ctx.fill();
    }
    // eyes + nose
    ctx.fillStyle = '#152018';
    ell(ctx, 0.42, -0.06, 0.022, 0.026);
    ctx.fill();
    ell(ctx, 0.42, 0.06, 0.022, 0.026);
    ctx.fill();
    ctx.fillStyle = '#e9a0a5';
    ell(ctx, 0.49, 0, 0.02, 0.018);
    ctx.fill();
    ctx.restore();
  }

  function drawDogTop(ctx, a, time) {
    const c = DOG_COLORS[a.variant] || DOG_COLORS.mutt;
    const corgi = a.variant === 'corgi';
    const moving = clamp(a.speed / 1.8, 0, 1);
    const bounce = a.friend > 0 && a.speed < 1 ? Math.abs(Math.sin(time * 8 + a.seed * 5)) * 0.06 : 0;
    const ph = a.phase * (8 + a.speed * 1.4);
    const wag = Math.sin(time * (a.friend > 0 ? 13 : 6) + a.seed * 8) * (a.friend > 0 ? 0.38 : 0.2);
    ctx.save();
    ctx.translate(a.x, a.y - bounce);
    ctx.rotate(a.h);
    ctx.scale(1.65, 1.65);
    ctx.fillStyle = 'rgba(2, 6, 8, 0.38)';
    ell(ctx, 0.2, 0, 0.72, 0.26);
    ctx.fill();
    // tail
    if (!corgi) {
      ctx.strokeStyle = c.base;
      ctx.lineWidth = 0.13;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.45, 0);
      ctx.quadraticCurveTo(-0.68, wag * 0.4, -0.8, wag);
      ctx.stroke();
      ctx.strokeStyle = c.light;
      ctx.lineWidth = 0.065;
      ctx.beginPath();
      ctx.moveTo(-0.72, wag * 0.75);
      ctx.lineTo(-0.82, wag);
      ctx.stroke();
    }
    // legs
    ctx.fillStyle = c.light;
    for (const [lx, ly, off] of [[corgi ? 0.26 : 0.28, -0.16, 0], [corgi ? 0.26 : 0.28, 0.16, Math.PI], [corgi ? -0.28 : -0.3, -0.16, Math.PI], [corgi ? -0.28 : -0.3, 0.16, 0]]) {
      const st = Math.sin(ph + off) * 0.14 * moving;
      ell(ctx, lx + st, ly + Math.sign(ly) * 0.03, corgi ? 0.085 : 0.1, 0.055);
      ctx.fill();
    }
    // body
    ctx.fillStyle = c.base;
    ell(ctx, 0, 0, corgi ? 0.52 : 0.46, corgi ? 0.25 : 0.2);
    ctx.fill();
    ctx.fillStyle = c.light;
    ell(ctx, 0.05, 0, 0.27, 0.145);
    ctx.fill();
    if (a.variant === 'beagle' || a.variant === 'mutt' || a.variant === 'chocolate') {
      ctx.fillStyle = c.dark;
      ell(ctx, -0.16, 0.02, 0.28, 0.145, 0.05);
      ctx.fill();
    }
    if (corgi) {
      ctx.fillStyle = c.light;
      ell(ctx, 0.2, 0, 0.22, 0.16);
      ctx.fill();
    }
    // collar
    ctx.strokeStyle = a.friend > 0 ? '#4f8fd6' : '#c63b35';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(0.32, -0.15);
    ctx.lineTo(0.32, 0.15);
    ctx.stroke();
    // head
    ctx.fillStyle = c.base;
    ell(ctx, 0.48, 0, 0.2, 0.18);
    ctx.fill();
    ctx.fillStyle = c.light;
    ell(ctx, 0.6, 0, 0.1, 0.085);
    ctx.fill();
    // ears
    if (corgi) {
      ctx.fillStyle = c.base;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0.4, side * 0.12);
        ctx.lineTo(0.45, side * 0.3);
        ctx.lineTo(0.57, side * 0.12);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = a.variant === 'beagle' ? c.dark : c.base;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(0.45, side * 0.15);
        ctx.rotate(side * 0.5 + side * Math.sin(ph * 0.8) * 0.06 * moving);
        ell(ctx, -0.1, 0, 0.2, 0.085);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.fillStyle = '#1a1512';
    ell(ctx, 0.61, 0, 0.045, 0.036);
    ctx.fill();
    ell(ctx, 0.5, -0.09, 0.025, 0.03);
    ctx.fill();
    ell(ctx, 0.5, 0.09, 0.025, 0.03);
    ctx.fill();
    ctx.restore();
  }

  function drawSquirrelTop(ctx, a, time) {
    const hop = a.state === 'flee' || a.speed > 1 ? Math.abs(Math.sin(a.phase * 11)) * 0.09 : 0;
    const ph = a.phase;
    ctx.save();
    ctx.translate(a.x, a.y - hop);
    ctx.rotate(a.h);
    ctx.scale(1.7, 1.7);
    ctx.fillStyle = 'rgba(2, 6, 8, 0.32)';
    ell(ctx, 0.1, 0, 0.36, 0.13);
    ctx.fill();
    // big feathery tail curling over the back
    ctx.strokeStyle = '#9b5a2c';
    ctx.lineWidth = 0.19;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.2, 0);
    ctx.quadraticCurveTo(-0.5, Math.sin(ph * 3.5) * 0.08, -0.44, -0.22);
    ctx.stroke();
    ctx.strokeStyle = '#c08350';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(-0.32, -0.04);
    ctx.quadraticCurveTo(-0.46, -0.1, -0.44, -0.22);
    ctx.stroke();
    // body + head
    ctx.fillStyle = '#9b5a2c';
    ell(ctx, 0, 0, 0.2, 0.115);
    ctx.fill();
    ctx.fillStyle = '#d9b98c';
    ell(ctx, 0.06, 0, 0.11, 0.07);
    ctx.fill();
    ctx.fillStyle = '#9b5a2c';
    ell(ctx, 0.22, 0, 0.1, 0.085);
    ctx.fill();
    ctx.fillStyle = '#e3c69c';
    ell(ctx, 0.28, 0, 0.045, 0.04);
    ctx.fill();
    ctx.fillStyle = '#1b1410';
    ell(ctx, 0.24, -0.055, 0.025, 0.03);
    ctx.fill();
    ell(ctx, 0.24, 0.055, 0.025, 0.03);
    ctx.fill();
    ell(ctx, 0.32, 0, 0.022, 0.02);
    ctx.fill();
    ctx.restore();
  }

  function drawPigeonTop(ctx, a, time) {
    const c = PIGEON_COLORS[a.variant] || PIGEON_COLORS.grey;
    const flying = a.state === 'fly' || a.alt > 0.5;
    const peck = a.state === 'peck' ? Math.max(0, Math.sin(a.phase * 9)) : 0;
    const z = a.alt || 0;
    // shadow on the ground
    ctx.save();
    ctx.translate(a.x + 0.1 * (1 + z * 0.1), a.y + 0.12 * (1 + z * 0.1));
    ctx.fillStyle = `rgba(2, 6, 8, ${0.3 - Math.min(0.18, z * 0.025)})`;
    ell(ctx, 0, 0, (flying ? 0.3 : 0.2) * 1.75, (flying ? 0.12 : 0.1) * 1.75);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(a.x - z * 0.22, a.y - z * 0.28);
    ctx.rotate(a.h);
    const sc = (1 + Math.min(0.7, z * 0.06)) * 1.75;
    ctx.scale(sc, sc);
    if (flying) {
      const flap = Math.sin(time * 24 + a.seed * 9);
      ctx.fillStyle = c.wing;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(side * (0.5 + flap * 0.55));
        ell(ctx, 0, side * 0.26, 0.15, 0.28, side * 0.2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.fillStyle = c.body;
    ell(ctx, 0, 0, flying ? 0.16 : 0.19, 0.105);
    ctx.fill();
    ctx.fillStyle = c.wing;
    ell(ctx, -0.05, -0.045, 0.14, 0.06, 0.1);
    ctx.fill();
    ell(ctx, -0.05, 0.045, 0.14, 0.06, -0.1);
    ctx.fill();
    // tail
    ctx.fillStyle = c.head;
    ctx.beginPath();
    ctx.moveTo(-0.15, -0.06);
    ctx.lineTo(-0.31, 0);
    ctx.lineTo(-0.15, 0.06);
    ctx.closePath();
    ctx.fill();
    // head bobbing / pecking
    const hx = 0.16 + peck * 0.09;
    ctx.fillStyle = c.head;
    ell(ctx, hx, 0, 0.075, 0.065);
    ctx.fill();
    ctx.fillStyle = c.neck;
    ell(ctx, 0.11, 0, 0.045, 0.05);
    ctx.fill();
    ctx.fillStyle = '#e0a04a';
    ctx.beginPath();
    ctx.moveTo(hx + 0.06, -0.02);
    ctx.lineTo(hx + 0.125, 0);
    ctx.lineTo(hx + 0.06, 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0d270';
    ell(ctx, hx + 0.02, -0.03, 0.015, 0.015);
    ctx.fill();
    ctx.restore();
  }

  function drawButterflyTop(ctx, a, time) {
    const cols = BUTTERFLY_COLORS[a.variant] || BUTTERFLY_COLORS.orange;
    const flap = 0.25 + Math.abs(Math.sin(time * 16 + a.seed * 7)) * 0.75;
    const z = a.alt || 0.6;
    ctx.save();
    ctx.translate(a.x - z * 0.4, a.y - z * 0.55);
    ctx.fillStyle = 'rgba(2, 6, 8, 0.22)';
    ell(ctx, 0, 0, 0.12 * 1.9, 0.08 * 1.9);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(a.x - z * 0.15, a.y - z * 0.2);
    ctx.rotate(a.h);
    const sc = (1 + z * 0.12) * 1.9;
    ctx.scale(sc, sc);
    ctx.fillStyle = cols[0];
    for (const side of [-1, 1]) {
      ell(ctx, 0.02, side * 0.11 * flap, 0.055, 0.14 * flap + 0.02, side * 0.4);
      ctx.fill();
      ell(ctx, -0.055, side * 0.085 * flap, 0.042, 0.11 * flap + 0.015, -side * 0.45);
      ctx.fill();
    }
    ctx.fillStyle = cols[1];
    for (const side of [-1, 1]) {
      ell(ctx, 0.03, side * 0.12 * flap, 0.025, 0.07 * flap + 0.01, side * 0.4);
      ctx.fill();
    }
    ctx.strokeStyle = cols[2];
    ctx.lineWidth = 0.035;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.09, 0);
    ctx.lineTo(0.09, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawHedgehogTop(ctx, a, time) {
    const curled = a.state === 'curl';
    const waddle = a.speed > 0.2 ? Math.sin(a.phase * 14) * 0.02 : 0;
    ctx.save();
    ctx.translate(a.x, a.y + waddle);
    ctx.rotate(a.h);
    ctx.scale(1.7, 1.7);
    ctx.fillStyle = 'rgba(2, 6, 8, 0.32)';
    ell(ctx, 0.05, 0, 0.29, 0.21);
    ctx.fill();
    ctx.fillStyle = '#5a4636';
    ell(ctx, 0, 0, 0.24, 0.19);
    ctx.fill();
    if (!curled) {
      ctx.fillStyle = '#c9ae8c';
      ctx.beginPath();
      ctx.moveTo(0.12, -0.1);
      ctx.quadraticCurveTo(0.34, -0.05, 0.35, 0);
      ctx.quadraticCurveTo(0.34, 0.05, 0.12, 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1b1410';
      ell(ctx, 0.35, 0, 0.032, 0.028);
      ctx.fill();
      ell(ctx, 0.25, -0.055, 0.018, 0.02);
      ctx.fill();
      ell(ctx, 0.25, 0.055, 0.018, 0.02);
      ctx.fill();
    }
    // spikes
    ctx.strokeStyle = '#3a2c20';
    ctx.lineWidth = 0.028;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const ang = -1.25 + (k / 9) * 2.5;
      const bx = -0.02 + Math.cos(ang) * 0.15, by = Math.sin(ang) * 0.13;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - Math.cos(ang) * 0.1, by - Math.sin(ang) * 0.11);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160, 132, 100, 0.45)';
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ang = -1.0 + (k / 5) * 2.0;
      ctx.moveTo(Math.cos(ang) * 0.06, Math.sin(ang) * 0.05);
      ctx.lineTo(Math.cos(ang) * 0.14, Math.sin(ang) * 0.11);
    }
    ctx.stroke();
    ctx.restore();
  }

  // FPV silhouette helper: paints a small vertical sprite in screen space.
  function fpvAnimal(ctx, a, r, fwd, proj, time) {
    const x = proj.sxs(r, fwd);
    if (x < -140 || x > proj.w + 140) return;
    const pxm = proj.focal / fwd;
    const z = a.alt || 0;
    const baseY = proj.sys(z, fwd);
    const fogK = clamp((fwd - 24) / 170, 0, 0.62);
    const blend = (hex, shade = 1) => {
      const [cr, cg, cb] = hexRgb(hex);
      const R = clamp(Math.round(cr * shade), 0, 255), G = clamp(Math.round(cg * shade), 0, 255), B = clamp(Math.round(cb * shade), 0, 255);
      return proj.fogCss(R, G, B, fogK);
    };
    // Ground shadow.
    if (z > 0.4) {
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 8, 0.28)';
      ctx.beginPath();
      ctx.ellipse(proj.sxs(r, fwd), proj.sys(0, fwd), Math.max(2, 0.28 * pxm), Math.max(1.2, 0.12 * pxm), 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x, baseY);
    const u = pxm;
    const bob = Math.sin(time * 9 + a.seed * 9) * 0.02 * u;
    if (a.species === 'cat') {
      const c = CAT_COLORS[a.variant] || CAT_COLORS.ginger;
      const sit = a.state === 'sit';
      const bodyH = sit ? 0.46 : 0.36;
      ctx.fillStyle = blend(c.base, 0.85);
      // legs
      if (!sit) {
        for (const lx of [-0.15, 0.15]) ctx.fillRect(lx * u - 0.025 * u, -0.18 * u, 0.05 * u, 0.18 * u);
      }
      // body
      ctx.beginPath();
      ctx.ellipse(0, -(sit ? 0.24 : 0.26) * u + bob, (sit ? 0.22 : 0.27) * u, bodyH * 0.5 * u, 0, 0, TAU);
      ctx.fill();
      // tail up
      ctx.strokeStyle = blend(c.base, 0.8);
      ctx.lineWidth = Math.max(1.2, 0.055 * u);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0.22 * u, -0.22 * u + bob);
      ctx.quadraticCurveTo((0.42 + Math.sin(time * 2.3 + a.seed) * 0.08) * u, -0.35 * u, (0.34 + Math.sin(time * 2.3 + a.seed) * 0.1) * u, -0.62 * u);
      ctx.stroke();
      // head
      ctx.fillStyle = blend(c.base);
      ctx.beginPath();
      ctx.ellipse(0, -(sit ? 0.5 : 0.56) * u + bob, 0.14 * u, 0.13 * u, 0, 0, TAU);
      ctx.fill();
      // ears
      ctx.beginPath();
      ctx.moveTo(-0.12 * u, -(sit ? 0.6 : 0.66) * u + bob);
      ctx.lineTo(-0.09 * u, -(sit ? 0.78 : 0.86) * u + bob);
      ctx.lineTo(-0.01 * u, -(sit ? 0.66 : 0.7) * u + bob);
      ctx.moveTo(0.12 * u, -(sit ? 0.6 : 0.66) * u + bob);
      ctx.lineTo(0.09 * u, -(sit ? 0.78 : 0.86) * u + bob);
      ctx.lineTo(0.01 * u, -(sit ? 0.66 : 0.7) * u + bob);
      ctx.fill();
      ctx.fillStyle = blend(c.light);
      ctx.beginPath();
      ctx.ellipse(0, -(sit ? 0.48 : 0.53) * u + bob, 0.06 * u, 0.055 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend('#1a1512');
      ctx.beginPath();
      ctx.arc(0, -(sit ? 0.51 : 0.57) * u + bob, Math.max(0.8, 0.018 * u), 0, TAU);
      ctx.fill();
    } else if (a.species === 'dog') {
      const c = DOG_COLORS[a.variant] || DOG_COLORS.mutt;
      const corgi = a.variant === 'corgi';
      const bounce = a.friend > 0 ? Math.abs(Math.sin(time * 8 + a.seed * 5)) * 0.06 * u : 0;
      ctx.fillStyle = blend(c.base, 0.85);
      for (const lx of [-0.18, 0.18]) ctx.fillRect(lx * u - 0.03 * u, -0.22 * u, 0.06 * u, 0.22 * u);
      ctx.beginPath();
      ctx.ellipse(0, -(corgi ? 0.3 : 0.36) * u + bob + bounce, (corgi ? 0.3 : 0.27) * u, (corgi ? 0.2 : 0.24) * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend(c.light);
      ctx.beginPath();
      ctx.ellipse(0, -(corgi ? 0.28 : 0.32) * u + bob + bounce, 0.13 * u, 0.15 * u, 0, 0, TAU);
      ctx.fill();
      // head
      ctx.fillStyle = blend(c.base);
      ctx.beginPath();
      ctx.ellipse(0, -(corgi ? 0.6 : 0.7) * u + bob + bounce, 0.16 * u, 0.15 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = corgi ? blend(c.base) : blend(a.variant === 'beagle' ? c.dark : c.dark);
      if (corgi) {
        ctx.beginPath();
        ctx.moveTo(-0.14 * u, -(corgi ? 0.66 : 0.76) * u + bob + bounce);
        ctx.lineTo(-0.12 * u, -(corgi ? 0.9 : 1.0) * u + bob + bounce);
        ctx.lineTo(-0.02 * u, -(corgi ? 0.7 : 0.8) * u + bob + bounce);
        ctx.moveTo(0.14 * u, -(corgi ? 0.66 : 0.76) * u + bob + bounce);
        ctx.lineTo(0.12 * u, -(corgi ? 0.9 : 1.0) * u + bob + bounce);
        ctx.lineTo(0.02 * u, -(corgi ? 0.7 : 0.8) * u + bob + bounce);
        ctx.fill();
      } else {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(side * 0.16 * u, -(corgi ? 0.6 : 0.68) * u + bob + bounce, 0.06 * u, 0.14 * u, side * 0.25, 0, TAU);
          ctx.fill();
        }
      }
      ctx.fillStyle = blend(c.light);
      ctx.beginPath();
      ctx.ellipse(0, -(corgi ? 0.55 : 0.64) * u + bob + bounce, 0.075 * u, 0.065 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend('#1a1512');
      ctx.beginPath();
      ctx.arc(0, -(corgi ? 0.57 : 0.66) * u + bob + bounce, Math.max(0.9, 0.022 * u), 0, TAU);
      ctx.fill();
    } else if (a.species === 'squirrel') {
      const hop = a.state === 'flee' || a.speed > 1 ? Math.abs(Math.sin(a.phase * 11)) * 0.07 * u : 0;
      // tail: big bushy vertical S behind
      ctx.strokeStyle = blend('#9b5a2c');
      ctx.lineWidth = Math.max(2, 0.15 * u);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0.1 * u, -0.16 * u - hop);
      ctx.bezierCurveTo(0.42 * u, -0.3 * u - hop, 0.4 * u, -0.68 * u - hop, 0.16 * u, -0.62 * u - hop);
      ctx.stroke();
      ctx.strokeStyle = blend('#c08350');
      ctx.lineWidth = Math.max(1, 0.07 * u);
      ctx.beginPath();
      ctx.moveTo(0.27 * u, -0.4 * u - hop);
      ctx.quadraticCurveTo(0.34 * u, -0.54 * u - hop, 0.2 * u, -0.6 * u - hop);
      ctx.stroke();
      ctx.fillStyle = blend('#9b5a2c');
      ctx.beginPath();
      ctx.ellipse(0, -0.17 * u - hop, 0.15 * u, 0.17 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend('#d9b98c');
      ctx.beginPath();
      ctx.ellipse(0, -0.13 * u - hop, 0.085 * u, 0.12 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend('#9b5a2c');
      ctx.beginPath();
      ctx.ellipse(0, -0.36 * u - hop, 0.1 * u, 0.09 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend('#1b1410');
      ctx.beginPath();
      ctx.arc(-0.035 * u, -0.38 * u - hop, Math.max(0.7, 0.016 * u), 0, TAU);
      ctx.arc(0.035 * u, -0.38 * u - hop, Math.max(0.7, 0.016 * u), 0, TAU);
      ctx.fill();
    } else if (a.species === 'pigeon') {
      const c = PIGEON_COLORS[a.variant] || PIGEON_COLORS.grey;
      const flying = a.state === 'fly' || a.alt > 0.5;
      if (flying) {
        const flap = Math.sin(time * 24 + a.seed * 9);
        ctx.fillStyle = blend(c.wing);
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(0, -0.2 * u);
          ctx.rotate(side * (0.55 + flap * 0.75));
          ctx.beginPath();
          ctx.ellipse(side * 0.16 * u, 0, 0.2 * u, 0.07 * u, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.fillStyle = blend(c.body, 0.85);
      ctx.beginPath();
      ctx.ellipse(0, (flying ? -0.2 : -0.11) * u, 0.12 * u, (flying ? 0.09 : 0.12) * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend(c.head);
      ctx.beginPath();
      ctx.ellipse(0, (flying ? -0.33 : -0.29) * u, 0.07 * u, 0.065 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend(c.neck);
      ctx.beginPath();
      ctx.ellipse(0, (flying ? -0.28 : -0.23) * u, 0.04 * u, 0.04 * u, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = blend('#e0a04a');
      ctx.beginPath();
      ctx.moveTo(0.03 * u, (flying ? -0.33 : -0.29) * u);
      ctx.lineTo(0.1 * u, (flying ? -0.31 : -0.27) * u);
      ctx.lineTo(0.03 * u, (flying ? -0.29 : -0.25) * u);
      ctx.closePath();
      ctx.fill();
    } else if (a.species === 'butterfly') {
      const cols = BUTTERFLY_COLORS[a.variant] || BUTTERFLY_COLORS.orange;
      const flap = 0.3 + Math.abs(Math.sin(time * 18 + a.seed * 7)) * 0.7;
      ctx.fillStyle = blend(cols[0]);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 0.08 * u * flap, -0.06 * u, 0.09 * u * flap + 0.02 * u, 0.075 * u, side * 0.2, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(side * 0.06 * u * flap, 0.02 * u, 0.065 * u * flap + 0.015 * u, 0.055 * u, 0, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = blend(cols[2]);
      ctx.lineWidth = Math.max(1, 0.025 * u);
      ctx.beginPath();
      ctx.moveTo(0, -0.09 * u);
      ctx.lineTo(0, 0.05 * u);
      ctx.stroke();
    } else {
      // hedgehog
      const curled = a.state === 'curl';
      ctx.fillStyle = blend('#5a4636');
      ctx.beginPath();
      ctx.ellipse(0, -0.14 * u, 0.21 * u, 0.15 * u, 0, 0, TAU);
      ctx.fill();
      if (!curled) {
        ctx.fillStyle = blend('#c9ae8c');
        ctx.beginPath();
        ctx.ellipse(0, -0.06 * u, 0.12 * u, 0.07 * u, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = blend('#1b1410');
        ctx.beginPath();
        ctx.arc(0, -0.08 * u, Math.max(0.9, 0.022 * u), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  class Animals {
    constructor() {
      this.list = [];
      this.time = 0;
      this.started = false;
      this._init();
    }

    _valid(x, y, r = 0.5) {
      if (x < W.bounds.minX + 18 || x > W.bounds.maxX - 18 || y < W.bounds.minY + 18 || y > W.bounds.maxY - 18) return false;
      return !W.hitsBuildingCircle(x, y, r);
    }

    _spot(cx, cy, minR, maxR, r = 0.5) {
      for (let k = 0; k < 30; k++) {
        const ang = Math.random() * TAU, d = minR + Math.random() * (maxR - minR);
        const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d;
        if (this._valid(x, y, r)) return { x, y };
      }
      return null;
    }

    _make(species, variant, x, y, opts = {}) {
      const a = {
        id: this.list.length,
        species, variant,
        x, y, h: Math.random() * TAU,
        homeX: x, homeY: y,
        anchor: !!opts.anchor,
        state: opts.state || 'idle', stateT: Math.random() * 2,
        speed: 0, tx: null, ty: null,
        alt: 0, phase: Math.random() * 10, seed: Math.random(),
        scared: 0, friend: 0, chasedUntil: 0, flyDir: 0, flySpeed: 8, flyAlt: 5,
        bubble: '', hitDown: 0,
      };
      if (species === 'butterfly') { a.alt = 0.6; a.state = 'flutter'; }
      this.list.push(a);
      return a;
    }

    _init() {
      const home = W.home || { x: 314.6, y: 801.5 };
      const start = W.startPoint;
      // Home garden crew (anchored — always there when you visit Różana 5).
      this._make('cat', 'ginger', 324.7, 804.6, { anchor: true, state: 'sit', stateT: 5 });
      this._make('cat', 'calico', 303.6, 805.3, { anchor: true, state: 'sit', stateT: 3 });
      this._make('squirrel', 'red', 334.3, 799.5, { anchor: true });
      this._make('dog', 'corgi', 289.2, 806.2, { anchor: true });
      this._make('pigeon', 'grey', 307.5, 805.4, { anchor: true });
      this._make('pigeon', 'white', 321.6, 806.0, { anchor: true });
      this._make('hedgehog', 'brown', 331.6, 805.1, { anchor: true });
      for (const [bx, by, v] of [[323.6, 803.2, 'orange'], [307.6, 790.6, 'blue'], [331.4, 799.4, 'yellow'], [313.4, 807.9, 'white']]) {
        const b = this._make('butterfly', v, bx, by, { anchor: true });
        b.homeX = bx; b.homeY = by;
      }
      // Town crew — these roam and relocate near the player as you travel.
      const plan = [
        ['cat', 10, ['tabby', 'grey', 'black', 'ginger']],
        ['dog', 6, ['beagle', 'mutt', 'chocolate']],
        ['squirrel', 8, ['red']],
        ['pigeon', 16, ['grey', 'white', 'charcoal', 'blue']],
        ['butterfly', 12, ['orange', 'blue', 'yellow', 'white']],
        ['hedgehog', 4, ['brown']],
      ];
      let k = 0;
      for (const [species, n, variants] of plan) {
        for (let i = 0; i < n; i++) {
          k++;
          let c = start;
          if (i % 3 === 1 && W.places.length) c = W.places[(k * 5) % W.places.length];
          else if (i % 3 === 2) c = home;
          const sp = this._spot(c.x, c.y, 16, 70, species === 'butterfly' ? 0.2 : 0.5) || { x: start.x + 6 + i * 3, y: start.y + 5 + i * 2 };
          const a = this._make(species, variants[i % variants.length], sp.x, sp.y, {});
          if (species === 'butterfly') { a.homeX = sp.x; a.homeY = sp.y; }
        }
      }
    }

    _respawn(a, rx, ry) {
      const sp = this._spot(rx, ry, 26, 92, a.species === 'butterfly' ? 0.2 : 0.5);
      if (!sp) return;
      a.x = sp.x; a.y = sp.y;
      a.homeX = sp.x; a.homeY = sp.y;
      a.state = a.species === 'butterfly' ? 'flutter' : 'idle';
      a.stateT = 0.6 + Math.random() * 2;
      a.speed = 0; a.alt = a.species === 'butterfly' ? 0.6 : 0;
      a.scared = 0; a.friend = 0; a.tx = null; a.ty = null; a.chasedUntil = 0;
    }

    _setWander(a, radius) {
      const sp = this._spot(a.homeX, a.homeY, 1.2, radius, 0.45);
      if (sp) { a.tx = sp.x; a.ty = sp.y; } else { a.tx = null; }
    }

    _move(a, dt, speed) {
      const vx = Math.cos(a.h) * speed, vy = Math.sin(a.h) * speed;
      const nx = a.x + vx * dt, ny = a.y + vy * dt;
      if (this._valid(nx, ny, 0.38)) { a.x = nx; a.y = ny; return true; }
      if (this._valid(nx, a.y, 0.38)) { a.x = nx; a.h = wrap(a.h + 0.9); return true; }
      if (this._valid(a.x, ny, 0.38)) { a.y = ny; a.h = wrap(a.h - 0.9); return true; }
      a.tx = null; a.stateT = 0.2; a.h = wrap(a.h + 2.2);
      return false;
    }

    _face(a, tx, ty, dt, rate = 7) {
      const want = Math.atan2(ty - a.y, tx - a.x);
      a.h = wrap(a.h + wrap(want - a.h) * (1 - Math.exp(-rate * dt)));
    }

    panicNear(x, y, radius) {
      for (const a of this.list) {
        if (a.hitDown) continue;
        if (Math.hypot(a.x - x, a.y - y) < radius) {
          a.scared = Math.max(a.scared || 0, 2.4 + Math.random() * 2);
        }
      }
    }

    startle(a, time) {
      if (!a) return;
      a.chasedUntil = time + 5.5;
      if (a.species === 'dog') { a.friend = Math.max(a.friend, 7); return; }
      a.scared = 3.2;
    }

    update(dt, game) {
      this.time = game.time;
      const menu = game.state === 'menu';
      const dogActive = game.actor === 'dog' && !!game.dog;
      const actor = dogActive ? game.dog : game.car;
      const rx = menu ? game.cam.x : (actor ? actor.x : 0);
      const ry = menu ? game.cam.y : (actor ? actor.y : 0);
      const actorSpeed = menu || !actor ? 0 : (actor.speed || 0);
      const dog = dogActive ? game.dog : null;
      const time = this.time;

      for (const a of this.list) {
        if (a.hitDown) {
          if (time >= a.hitDown) {
            a.hitDown = 0;
            if (a.anchor) {
              a.x = a.homeX; a.y = a.homeY; a.alt = 0; a.state = 'idle'; a.stateT = 1; a.speed = 0; a.scared = 0; a.friend = 0; a.tx = null;
            } else {
              this._respawn(a, rx, ry);
            }
          }
          continue;
        }
        a.phase += dt * (a.species === 'butterfly' ? 1 : 1);
        const dRef = Math.hypot(a.x - rx, a.y - ry);
        if (!a.anchor && dRef > 175) { this._respawn(a, rx, ry); continue; }
        if (a.scared > 0) a.scared = Math.max(0, a.scared - dt);
        if (a.friend > 0) a.friend = Math.max(0, a.friend - dt);
        if (a.chasedUntil && a.chasedUntil < time) { a.chasedUntil = 0; a.bubble = ''; }
        const carThreat = !dogActive && actorSpeed > 5.2 && dRef < 9.5;

        if (a.species === 'butterfly') {
          const t = time + a.seed * 7.1;
          const mul = (dog && Math.hypot(a.x - dog.x, a.y - dog.y) < 3.6) ? 2.1 : 1;
          a.x = a.homeX + Math.sin(t * 0.55 * mul + a.seed * 4) * 2.3 + Math.sin(t * 1.7 + a.seed * 3) * 0.7;
          a.y = a.homeY + Math.cos(t * 0.47 * mul + a.seed * 2) * 1.9 + Math.sin(t * 1.3 + a.seed * 5) * 0.6;
          a.alt = 0.55 + 0.3 * Math.sin(t * 1.9 + a.seed) + 0.2;
          const nx = a.x + Math.cos(t * 0.55 * mul + a.seed * 4) * 0.2;
          const ny = a.y - Math.sin(t * 0.47 * mul + a.seed * 2) * 0.2;
          a.h = Math.atan2(ny - a.y, nx - a.x);
          a.speed = 1.2;
          continue;
        }

        if (a.species === 'pigeon') {
          if (a.state === 'fly') {
            a.stateT += dt;
            a.alt = Math.min(a.flyAlt, a.alt + dt * 9);
            const sp = a.flySpeed;
            a.x += Math.cos(a.flyDir) * sp * dt;
            a.y += Math.sin(a.flyDir) * sp * dt;
            a.h = a.flyDir;
            a.speed = sp;
            const b = W.bounds;
            if (a.x < b.minX + 22 || a.x > b.maxX - 22) a.flyDir = Math.PI - a.flyDir;
            if (a.y < b.minY + 22 || a.y > b.maxY - 22) a.flyDir = -a.flyDir;
            if (a.stateT > 2.8 + a.seed * 1.4) {
              const land = this._spot(a.homeX, a.homeY, 3, 26, 0.4) || { x: a.x, y: a.y };
              if (!this._valid(a.x, a.y, 0.4)) { a.x = land.x; a.y = land.y; }
              a.alt = 0; a.state = 'idle'; a.stateT = 0.8 + Math.random() * 1.8; a.speed = 0; a.scared = 0;
            }
            continue;
          }
          const threat = (dog && dRef < 8.5) || carThreat || a.scared > 0;
          if (threat) {
            const away = Math.atan2(a.y - ry, a.x - rx) || Math.random() * TAU;
            a.state = 'fly'; a.stateT = 0; a.alt = 0.25;
            a.flyDir = away + (Math.random() - 0.5) * 0.7;
            a.flySpeed = 7.5 + Math.random() * 3; a.flyAlt = 4 + Math.random() * 4;
            continue;
          }
          a.stateT -= dt;
          if (a.state === 'walk' && a.tx !== null) {
            if (Math.hypot(a.tx - a.x, a.ty - a.y) < 0.55) { a.tx = null; a.state = 'peck'; a.stateT = 0.7 + Math.random() * 2; a.speed = 0; }
            else { this._face(a, a.tx, a.ty, dt, 6); a.speed = damp(a.speed, 0.8, 7, dt); this._move(a, dt, a.speed); }
          } else {
            a.speed = damp(a.speed, 0, 12, dt);
            if (a.stateT <= 0) {
              if (Math.random() < 0.55) { a.state = 'peck'; a.stateT = 0.5 + Math.random() * 1.9; a.speed = 0; }
              else { a.state = 'walk'; this._setWander(a, 12); a.stateT = 1.8 + Math.random() * 3.5; }
            }
          }
          continue;
        }

        if (a.species === 'squirrel') {
          const threat = (dog && dRef < 10.5) || carThreat || a.scared > 0;
          if (threat) {
            const away = Math.atan2(a.y - (dog ? dog.y : ry), a.x - (dog ? dog.x : rx));
            let tgt = away;
            if (Math.hypot(a.x - a.homeX, a.y - a.homeY) > 22) tgt = Math.atan2(a.homeY - a.y, a.homeX - a.x);
            a.h = wrap(a.h + wrap(tgt - a.h) * (1 - Math.exp(-11 * dt)));
            a.speed = damp(a.speed, 8.6, 12, dt);
            this._move(a, dt, a.speed);
            a.state = 'flee';
          } else {
            if (a.state === 'flee') { a.state = 'idle'; a.stateT = 0.5 + Math.random(); }
            a.stateT -= dt;
            if (a.state === 'walk' && a.tx !== null) {
              if (Math.hypot(a.tx - a.x, a.ty - a.y) < 0.7) { a.tx = null; a.state = 'idle'; a.stateT = 0.5 + Math.random() * 1.6; a.speed = 0; }
              else { this._face(a, a.tx, a.ty, dt, 8); a.speed = damp(a.speed, 3.2, 7, dt); this._move(a, dt, a.speed); }
            } else {
              a.speed = damp(a.speed, 0, 14, dt);
              if (a.stateT <= 0) {
                a.state = 'walk'; this._setWander(a, 17); a.stateT = 0.8 + Math.random() * 2.4;
              }
            }
          }
          continue;
        }

        if (a.species === 'hedgehog') {
          if (a.state === 'curl') {
            a.stateT -= dt; a.speed = 0;
            if (a.stateT <= 0) a.state = 'idle';
            continue;
          }
          const threat = (dog && dRef < 5.2) || carThreat || a.scared > 0;
          if (threat) { a.state = 'curl'; a.stateT = 2 + Math.random() * 1.6; a.speed = 0; continue; }
          a.stateT -= dt;
          if (a.state === 'walk' && a.tx !== null) {
            if (Math.hypot(a.tx - a.x, a.ty - a.y) < 0.5) { a.tx = null; a.state = 'idle'; a.stateT = 1 + Math.random() * 3; a.speed = 0; }
            else { this._face(a, a.tx, a.ty, dt, 4); a.speed = damp(a.speed, 0.6, 5, dt); this._move(a, dt, a.speed); }
          } else {
            a.speed = damp(a.speed, 0, 10, dt);
            if (a.stateT <= 0) { a.state = 'walk'; this._setWander(a, 7); a.stateT = 2.5 + Math.random() * 3; }
          }
          continue;
        }

        if (a.species === 'cat') {
          const threat = (dog && dRef < 8.5) || carThreat || a.scared > 0;
          if (threat) {
            const away = Math.atan2(a.y - (dog ? dog.y : ry), a.x - (dog ? dog.x : rx));
            let tgt = away;
            if (Math.hypot(a.x - a.homeX, a.y - a.homeY) > 20) tgt = Math.atan2(a.homeY - a.y, a.homeX - a.x);
            a.h = wrap(a.h + wrap(tgt - a.h) * (1 - Math.exp(-10 * dt)));
            a.speed = damp(a.speed, 7.6, 10, dt);
            this._move(a, dt, a.speed);
            a.state = 'flee';
          } else {
            if (a.state === 'flee') { a.state = 'idle'; a.stateT = 0.8 + Math.random() * 2; a.tx = null; }
            a.stateT -= dt;
            if (a.state === 'walk' && a.tx !== null) {
              if (Math.hypot(a.tx - a.x, a.ty - a.y) < 0.7) { a.tx = null; a.state = Math.random() < 0.5 ? 'sit' : 'idle'; a.stateT = 1.5 + Math.random() * 3; a.speed = 0; }
              else { this._face(a, a.tx, a.ty, dt, 6); a.speed = damp(a.speed, 1.4, 6, dt); this._move(a, dt, a.speed); }
            } else {
              a.speed = damp(a.speed, 0, 12, dt);
              if (a.stateT <= 0) {
                if (Math.random() < 0.5) { a.state = 'sit'; a.stateT = 2.5 + Math.random() * 5; }
                else { a.state = 'walk'; this._setWander(a, 15); a.stateT = 3 + Math.random() * 4; }
              }
            }
          }
          continue;
        }

        // ambient dog
        const carNear = !dogActive && actorSpeed > 4.5 && dRef < 7.5;
        if (carNear) {
          const away = Math.atan2(a.y - ry, a.x - rx);
          a.h = wrap(a.h + wrap(away - a.h) * (1 - Math.exp(-9 * dt)));
          a.speed = damp(a.speed, 6.2, 10, dt);
          this._move(a, dt, a.speed);
          a.state = 'flee';
          continue;
        }
        if (dog && dRef < 11.5) a.friend = Math.max(a.friend, 4.5);
        if (a.friend > 0 && dog) {
          const side = (a.id % 2 ? 1 : -1) * 1.9;
          const tx = dog.x - Math.cos(dog.h) * 1.9 + Math.cos(dog.h + Math.PI / 2) * side;
          const ty = dog.y - Math.sin(dog.h) * 1.9 + Math.sin(dog.h + Math.PI / 2) * side;
          const dd = Math.hypot(tx - a.x, ty - a.y);
          if (dd > 1.8) {
            this._face(a, tx, ty, dt, 7);
            a.speed = damp(a.speed, clamp(dd * 1.9, 2.4, 7.4), 6, dt);
            this._move(a, dt, a.speed);
            a.state = 'walk';
          } else {
            a.speed = damp(a.speed, 0, 10, dt);
            this._face(a, dog.x, dog.y, dt, 8);
            a.state = 'play';
          }
        } else {
          if (a.state === 'play' || a.state === 'flee') { a.state = 'idle'; a.stateT = 0.6 + Math.random(); a.tx = null; }
          a.stateT -= dt;
          if (a.state === 'walk' && a.tx !== null) {
            if (Math.hypot(a.tx - a.x, a.ty - a.y) < 0.8) { a.tx = null; a.state = 'idle'; a.stateT = 0.8 + Math.random() * 2; a.speed = 0; }
            else { this._face(a, a.tx, a.ty, dt, 5); a.speed = damp(a.speed, 1.7, 5, dt); this._move(a, dt, a.speed); }
          } else {
            a.speed = damp(a.speed, 0, 10, dt);
            if (a.stateT <= 0) { a.state = 'walk'; this._setWander(a, 22); a.stateT = 3 + Math.random() * 4; }
          }
        }
      }
    }

    // Top-down ambient pass (called inside the world transform).
    drawTop(ctx, game, time, zoom, rot, view) {
      for (const a of this.list) {
        if (a.hitDown) continue;
        if (view && (a.x < view.x1 - 6 || a.x > view.x2 + 6 || a.y < view.y1 - 6 || a.y > view.y2 + 6)) continue;
        if (a.chasedUntil) {
          const pulse = 0.5 + 0.5 * Math.sin(time * 8);
          ctx.save();
          ctx.strokeStyle = `rgba(255, 200, 87, ${0.5 + 0.3 * pulse})`;
          ctx.lineWidth = 0.08;
          ctx.setLineDash([0.28, 0.22]);
          ctx.beginPath();
          ctx.ellipse(a.x, a.y, 1.0 + pulse * 0.14, 0.78 + pulse * 0.12, 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
        switch (a.species) {
          case 'cat': drawCatTop(ctx, a, time); break;
          case 'dog': drawDogTop(ctx, a, time); break;
          case 'squirrel': drawSquirrelTop(ctx, a, time); break;
          case 'pigeon': drawPigeonTop(ctx, a, time); break;
          case 'butterfly': drawButterflyTop(ctx, a, time); break;
          case 'hedgehog': drawHedgehogTop(ctx, a, time); break;
        }
      }
    }

    drawPlayer(ctx, game, time, zoom, rot) {
      if (game.actor !== 'dog' || !game.dog) return;
      drawCavalierTop(ctx, game.dog, time, zoom, rot);
    }

    // FPV pass — one ambient animal as a camera-facing sprite.
    drawFPVOne(ctx, a, r, fwd, proj) {
      fpvAnimal(ctx, a, r, fwd, proj, this.time);
    }
  }

  HD.Animals = Animals;
})();
