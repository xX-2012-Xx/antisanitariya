'use strict';

(function () {
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d', { alpha: false });
  const TAU = Math.PI * 2;
  const FRAME = Art.FRAME;
  const COL = Art.COL;
  const PACK = Art.PACK;
  const CIG = Art.CIG;
  const REGION = Art.REGION;
  const IMPACT = 'Impact, "Arial Black", "Helvetica Neue", sans-serif';
  const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Вступление растянуто во столько раз (1.5 — в полтора раза медленнее).
  const INTRO_SLOW = 1.5;
  // Облегчённый режим для телефонов и слабых устройств.
  const LITE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    Math.min(window.innerWidth || 9999, window.innerHeight || 9999) < 640 ||
    (navigator.deviceMemory && navigator.deviceMemory <= 2);

  const state = {
    w: 0, h: 0, dpr: 1, s: 1, ox: 0, oy: 0,
    bounds: { xMin: 0, xMax: 576, yMin: 0, yMax: 1024 },
    reduced,
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- задник: чёрно-красные плакатные диски в кэше ----------
  const DISC = { size: 520, cx: 288, cy: 448 };
  const discCv = document.createElement('canvas');
  (function () {
    const res = LITE ? 1.5 : 2;
    const size = DISC.size;
    discCv.width = discCv.height = Math.ceil(size * res);
    const g = discCv.getContext('2d');
    g.scale(res, res);
    const c = size / 2;
    // красный диск чуть в стороне — получается красный серп
    g.fillStyle = COL.red;
    g.beginPath();
    g.arc(c + 14, c - 12, 246, 0, TAU);
    g.fill();
    g.fillStyle = COL.ink;
    g.beginPath();
    g.arc(c, c, 232, 0, TAU);
    g.fill();
    // растровая сетка на чёрном
    if (!LITE) {
      g.fillStyle = 'rgba(234,220,192,0.085)';
      for (let y = -232; y <= 232; y += 13) {
        const off = (Math.round(y / 13) & 1) ? 6.5 : 0;
        for (let x = -232; x <= 232; x += 13) {
          const dx = x + off;
          if (dx * dx + y * y < 222 * 222) {
            g.beginPath();
            g.arc(c + dx, c + y, 1.7, 0, TAU);
            g.fill();
          }
        }
      }
    }
    g.strokeStyle = COL.red;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(c, c, 226, 0, TAU);
    g.stroke();
  })();

  // ---------- пачка: гладкая картинка → проявление тайлами ----------
  const PRES = LITE ? 1.6 : 2;
  const packSrc = document.createElement('canvas');
  packSrc.width = Math.ceil(REGION.w * PRES);
  packSrc.height = Math.ceil(REGION.h * PRES);
  (function () {
    const g = packSrc.getContext('2d');
    g.scale(PRES, PRES);
    g.translate(-REGION.x, -REGION.y);
    Art.drawPackFront(g);
  })();

  const REV = { t0: 0.6, span: 1.05, fade: LITE ? 0.12 : 0.15, cx: 288, cy: 430, maxD: 250 };
  const revealCv = document.createElement('canvas');
  revealCv.width = packSrc.width;
  revealCv.height = packSrc.height;
  const rctx = revealCv.getContext('2d');
  const tiles = [];
  (function buildTiles() {
    const r = Art.rng(515);
    const tilePx = Math.max(8, Math.round((LITE ? 32 : 20) * PRES));
    for (let sy = 0; sy < packSrc.height; sy += tilePx) {
      for (let sx = 0; sx < packSrc.width; sx += tilePx) {
        const sw = Math.min(tilePx, packSrc.width - sx);
        const sh = Math.min(tilePx, packSrc.height - sy);
        const cx = REGION.x + (sx + sw / 2) / PRES;
        const cy = REGION.y + (sy + sh / 2) / PRES;
        const d = Math.hypot(cx - REV.cx, cy - REV.cy);
        const t = REV.t0 + clamp(d / REV.maxD, 0, 1) * REV.span + (r() - 0.5) * 0.1;
        tiles.push({
          t, started: -1, sx, sy, sw, sh,
          lx: sx / PRES, ly: sy / PRES, lw: sw / PRES, lh: sh / PRES,
        });
      }
    }
    tiles.sort((a, b) => a.t - b.t);
  })();
  let tileIdx = 0;
  const popping = [];

  // ---------- частицы, из которых «напечатывается» пачка ----------
  const FLY = { cx: 288, cy: 430 };
  const fly = [];
  (function buildFly() {
    const step = 5;
    const cols = Math.ceil(REGION.w / step);
    const rows = Math.ceil(REGION.h / step);
    const smp = document.createElement('canvas');
    smp.width = cols;
    smp.height = rows;
    const sg = smp.getContext('2d', { willReadFrequently: true });
    sg.imageSmoothingEnabled = true;
    sg.imageSmoothingQuality = 'high';
    sg.drawImage(packSrc, 0, 0, packSrc.width, packSrc.height, 0, 0, cols, rows);
    const data = sg.getImageData(0, 0, cols, rows).data;
    const r = Art.rng(303);
    const pts = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = (j * cols + i) * 4;
        if (data[k + 3] < 40) continue;
        if (r() > 0.075) continue;
        pts.push({
          x: REGION.x + (i + 0.5) * step,
          y: REGION.y + (j + 0.5) * step,
          col: 'rgb(' + data[k] + ',' + data[k + 1] + ',' + data[k + 2] + ')',
        });
      }
    }
    for (let i = pts.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      const tmp = pts[i]; pts[i] = pts[j]; pts[j] = tmp;
    }
    pts.length = Math.min(pts.length, LITE ? 70 : 190);
    const maxD = 250;
    for (const s of pts) {
      const d = Math.hypot(s.x - FLY.cx, s.y - FLY.cy);
      const dur = 0.5 + r() * 0.45;
      const land = 0.78 + clamp(d / maxD, 0, 1) * 0.9 + (r() - 0.5) * 0.14;
      const t0 = Math.max(0.22, land - dur);
      const side = (r() * 4) | 0;
      let sx, sy;
      if (side === 0) { sx = -20; sy = r() * FRAME.h; }
      else if (side === 1) { sx = FRAME.w + 20; sy = r() * FRAME.h; }
      else if (side === 2) { sx = r() * FRAME.w; sy = -20; }
      else { sx = r() * FRAME.w; sy = FRAME.h + 20; }
      fly.push({
        tx: s.x, ty: s.y, sx, sy, t0, dur,
        curl: (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.8) * 34,
        size: 1.3 + r() * 1.5,
        spin: (r() - 0.5) * 6,
        col: s.col,
      });
    }
  })();

  // ---------- сигареты: состояние вытягивания ----------
  const cigs = [];
  for (let i = 0; i < CIG.n; i++) {
    cigs.push({
      i,
      x: CIG.cx + (i - (CIG.n - 1) / 2) * CIG.gap,
      seed: 11 + i * 7,
      cur: 0,     // текущий сдвиг 0..1
      target: 0,  // куда стремимся (клик переключает)
    });
  }

  function cigTop(c, it) {
    const born = state.reduced ? 1 : easeOut(seg(it, 1.02 + c.i * 0.035, 1.62 + c.i * 0.035));
    return CIG.restTop - CIG.pull * easeOut(c.cur) + (1 - born) * 72;
  }

  function pulledCount() {
    let n = 0;
    for (const c of cigs) if (c.target) n++;
    return n;
  }

  function updateCigs(dt) {
    for (const c of cigs) {
      if (state.reduced) { c.cur = c.target; continue; }
      c.cur += (c.target - c.cur) * Math.min(1, dt * 11);
      if (Math.abs(c.target - c.cur) < 0.002) c.cur = c.target;
    }
  }

  // ---------- надпись ----------
  const CAPTION = 'ЭТА ПАЧКА';
  const TITLE_TOP = 'ДЛЯ';
  const TITLE = 'АНТИСАНИТАРИИ';
  const FOOTER = 'ВЫТЯНИ СИГАРЕТУ КЛИКОМ';

  function fitFont(text, maxW, base) {
    const c = document.createElement('canvas').getContext('2d');
    c.font = '700 ' + base + 'px ' + IMPACT;
    const w = c.measureText(text).width;
    const size = w <= maxW ? base : Math.floor((base * maxW) / w * 10) / 10;
    return '700 ' + size + 'px ' + IMPACT;
  }
  const CAP_FONT = '700 23px ' + IMPACT;
  const TOP_FONT = '700 36px ' + IMPACT;
  const TITLE_FONT = fitFont(TITLE, 524, 78);
  const FOOT_FONT = '700 19px ' + IMPACT;
  const COUNT_FONT = '700 14px ' + IMPACT;

  // Надпись один раз рисуется в слои-кэши, а каждый кадр только выводится.
  const TX = 2;
  function textLayer(y0, h, draw) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(FRAME.w * TX);
    c.height = Math.ceil(h * TX);
    const g = c.getContext('2d');
    g.scale(TX, TX);
    g.translate(0, -y0);
    draw(g);
    return c;
  }
  const CAP_L = { y: 716, h: 44 };
  const TOP_L = { y: 772, h: 46 };
  const TITLE_L = { y: 822, h: 104 };
  const RULE_L = { y: 900, h: 26 };
  const FOOT_L = { y: 926, h: 42 };
  const TITLE_BASE = 886;

  const capLayer = textLayer(CAP_L.y, CAP_L.h, (g) => {
    g.font = CAP_FONT;
    g.textBaseline = 'alphabetic';
    g.fillStyle = COL.ink;
    const w = Art.spaced(g, CAPTION, 288, 749, 8);
    g.fillStyle = COL.red;
    g.fillRect(288 - w / 2 - 34, 739, 12, 12);
    g.fillRect(288 + w / 2 + 22, 739, 12, 12);
  });
  const topLayer = textLayer(TOP_L.y, TOP_L.h, (g) => {
    g.font = TOP_FONT;
    g.textBaseline = 'alphabetic';
    g.fillStyle = COL.red;
    Art.spaced(g, TITLE_TOP, 288, 808, 26);
  });
  const titleLayer = textLayer(TITLE_L.y, TITLE_L.h, (g) => {
    g.font = TITLE_FONT;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    // красная подложка-сдвиг, затем чёрные буквы
    g.fillStyle = COL.red;
    g.fillText(TITLE, 288 + 5, TITLE_BASE + 5);
    g.fillStyle = COL.ink;
    g.fillText(TITLE, 288, TITLE_BASE);
  });
  const ruleLayer = textLayer(RULE_L.y, RULE_L.h, (g) => {
    g.fillStyle = COL.red;
    g.fillRect(236, 911, 104, 4);
    g.fillStyle = COL.ink;
    g.fillRect(222, 907, 10, 10);
    g.fillRect(344, 907, 10, 10);
  });
  const footLayer = textLayer(FOOT_L.y, FOOT_L.h, (g) => {
    g.font = FOOT_FONT;
    g.textBaseline = 'alphabetic';
    g.fillStyle = COL.ink;
    Art.spaced(g, FOOTER, 288, 953, 2.4);
  });

  function drawInscription(t) {
    const it = t / INTRO_SLOW;
    const P = state.reduced ? { cap: 1, top: 1, title: 1, rule: 1, foot: 1, count: 1 } : {
      cap: easeOut(seg(it, 2.2, 2.85)),
      top: easeOut(seg(it, 2.35, 3.0)),
      title: easeOut(seg(it, 2.5, 3.3)),
      rule: easeOut(seg(it, 2.9, 3.5)),
      foot: easeOut(seg(it, 3.05, 3.7)),
      count: easeOut(seg(it, 3.4, 3.9)),
    };

    if (P.cap > 0) {
      ctx.save();
      ctx.globalAlpha = P.cap;
      ctx.drawImage(capLayer, 0, CAP_L.y + (1 - P.cap) * 12, FRAME.w, CAP_L.h);
      ctx.restore();
    }
    if (P.top > 0) {
      ctx.save();
      ctx.globalAlpha = P.top;
      ctx.drawImage(topLayer, 0, TOP_L.y + (1 - P.top) * 12, FRAME.w, TOP_L.h);
      ctx.restore();
    }
    if (P.title > 0) {
      const rise = (1 - P.title) * 24;
      ctx.save();
      ctx.globalAlpha = P.title;
      ctx.drawImage(titleLayer, 0, TITLE_L.y + rise, FRAME.w, TITLE_L.h);
      ctx.restore();

      // типографский блик-полоса, пробегающий по заголовку
      if (!state.reduced && P.title > 0.85) {
        const period = 5.2;
        const pos = ((t + 0.4) % period) / period;
        const bx = lerp(288 - 360, 288 + 360, pos);
        const band = 62;
        const shine = ctx.createLinearGradient(bx - band, 0, bx + band, 0);
        shine.addColorStop(0, 'rgba(244,234,212,0)');
        shine.addColorStop(0.5, 'rgba(244,234,212,0.82)');
        shine.addColorStop(1, 'rgba(244,234,212,0)');
        ctx.save();
        ctx.font = TITLE_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = shine;
        ctx.fillText(TITLE, 288, TITLE_BASE + rise);
        ctx.restore();
      }
    }
    if (P.rule > 0) {
      ctx.save();
      ctx.globalAlpha = P.rule;
      ctx.drawImage(ruleLayer, 0, RULE_L.y, FRAME.w, RULE_L.h);
      ctx.restore();
    }
    if (P.foot > 0) {
      ctx.save();
      ctx.globalAlpha = P.foot;
      ctx.drawImage(footLayer, 0, FOOT_L.y + (1 - P.foot) * 10, FRAME.w, FOOT_L.h);
      ctx.restore();
    }
    if (P.count > 0) {
      const n = pulledCount();
      const text = n === 0 ? 'ВЫТЯНУТО 0 ИЗ ' + CIG.n
        : n === CIG.n ? 'ВСЕ ' + CIG.n + ' ВЫТЯНУТЫ' : 'ВЫТЯНУТО ' + n + ' ИЗ ' + CIG.n;
      ctx.save();
      ctx.globalAlpha = P.count;
      ctx.font = COUNT_FONT;
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = COL.red;
      Art.spaced(ctx, text, 288, 985, 2.2);
      ctx.restore();
    }
  }

  // ---------- фон: бумага и зерно в кэше ----------
  const bgCanvas = document.createElement('canvas');
  const vigCanvas = document.createElement('canvas');

  function buildBackdropCache() {
    const { w, h, dpr } = state;
    const W = Math.max(1, Math.round(w * dpr));
    const H = Math.max(1, Math.round(h * dpr));
    bgCanvas.width = W;
    bgCanvas.height = H;
    const g = bgCanvas.getContext('2d');
    g.scale(dpr, dpr);
    let gr = g.createLinearGradient(0, 0, w * 0.35, h);
    gr.addColorStop(0, '#efe2c9');
    gr.addColorStop(0.5, '#e8d8ba');
    gr.addColorStop(1, '#d6c29f');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);

    // тонкие линии типографской бумаги
    g.strokeStyle = 'rgba(110,86,56,0.055)';
    g.lineWidth = 1;
    for (let y = 0; y < h; y += 13) {
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(w, y + 0.5);
      g.stroke();
    }
    // зерно
    const r = Art.rng(4242);
    const count = clamp(Math.round((w * h) / 420), 500, LITE ? 2200 : 5200);
    for (let i = 0; i < count; i++) {
      g.fillStyle = i & 1 ? 'rgba(72,52,30,0.07)' : 'rgba(255,248,236,0.11)';
      g.fillRect(r() * w, r() * h, 1 + r() * 2.2, 1 + r() * 1.5);
    }
    // затёртости
    for (let i = 0; i < 14; i++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 30 + r() * 90;
      const pg = g.createRadialGradient(x, y, 0, x, y, rad);
      pg.addColorStop(0, i & 1 ? 'rgba(90,64,36,0.05)' : 'rgba(255,246,230,0.08)');
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = pg;
      g.beginPath();
      g.arc(x, y, rad, 0, TAU);
      g.fill();
    }

    vigCanvas.width = W;
    vigCanvas.height = H;
    const vg = vigCanvas.getContext('2d');
    vg.scale(dpr, dpr);
    const vgr = vg.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
    vgr.addColorStop(0, 'rgba(30,18,6,0)');
    vgr.addColorStop(1, 'rgba(30,18,6,0.42)');
    vg.fillStyle = vgr;
    vg.fillRect(0, 0, w, h);
  }

  function drawBackdrop() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCanvas, 0, 0);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  }

  function drawVignette() {
    ctx.drawImage(vigCanvas, 0, 0, state.w, state.h);
  }

  // ---------- плакатные фигуры, выезжающие на вступлении ----------
  function drawPosterShapes(t) {
    const it = state.reduced ? 99 : t / INTRO_SLOW;

    const pDisc = easeOut(seg(it, 0.05, 1.1));
    if (pDisc > 0) {
      ctx.save();
      ctx.translate(DISC.cx, DISC.cy);
      ctx.scale(pDisc, pDisc);
      ctx.drawImage(discCv, -DISC.size / 2, -DISC.size / 2, DISC.size, DISC.size);
      ctx.restore();
    }

    const pW = easeOut(seg(it, 0.15, 1.05));
    if (pW > 0) {
      ctx.save();
      ctx.translate(-(1 - pW) * 240, 0);
      ctx.fillStyle = COL.red;
      ctx.beginPath();
      ctx.moveTo(214, 0); ctx.lineTo(238, 0); ctx.lineTo(24, 372); ctx.lineTo(0, 372);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = COL.ink;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(214, 0); ctx.lineTo(0, 372);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const pW2 = easeOut(seg(it, 0.25, 1.15));
    if (pW2 > 0) {
      ctx.save();
      ctx.translate(-(1 - pW2) * 170, 0);
      ctx.fillStyle = COL.ink;
      ctx.beginPath();
      ctx.moveTo(0, FRAME.h); ctx.lineTo(0, 856); ctx.lineTo(158, FRAME.h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = COL.red;
      ctx.beginPath();
      ctx.moveTo(0, FRAME.h); ctx.lineTo(0, 900); ctx.lineTo(116, FRAME.h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const pBars = easeOut(seg(it, 0.35, 1.15));
    if (pBars > 0) {
      ctx.save();
      ctx.translate((1 - pBars) * 90, 0);
      ctx.fillStyle = COL.ink;
      ctx.fillRect(470, 66, 76, 14);
      ctx.fillStyle = COL.red;
      ctx.fillRect(486, 86, 60, 14);
      ctx.fillStyle = COL.ink;
      ctx.fillRect(456, 106, 90, 6);
      ctx.save();
      ctx.translate(506, 156);
      ctx.rotate(0.2);
      ctx.fillStyle = COL.red;
      ctx.fillRect(-13, -13, 26, 26);
      ctx.restore();
      Art.star5(ctx, 482, 190, 16, 6.5, -Math.PI / 2, COL.ink);
      ctx.restore();
    }

    const pBand = easeOut(seg(it, 0.5, 1.3));
    if (pBand > 0) {
      ctx.save();
      ctx.translate((1 - pBand) * 200, 0);
      ctx.fillStyle = COL.red;
      ctx.beginPath();
      ctx.moveTo(376, 770); ctx.lineTo(576, 712); ctx.lineTo(576, 728); ctx.lineTo(376, 786);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = COL.ink;
      ctx.beginPath();
      ctx.moveTo(392, 792); ctx.lineTo(576, 739); ctx.lineTo(576, 743); ctx.lineTo(392, 796);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // ---------- пепел и обрывки, летящие на фоне ----------
  const flakeSprites = [];
  for (let v = 0; v < 7; v++) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    Art.drawFlake(c.getContext('2d'), v);
    flakeSprites.push(c);
  }
  const farFlakes = [];
  const nearFlakes = [];

  function placeFlake(p, fromTop) {
    const b = state.bounds;
    p.x = rand(b.xMin, b.xMax);
    p.y = fromTop ? b.yMin - rand(10, 140) : rand(b.yMin, b.yMax);
    p.rot = rand(0, TAU);
    p.spin = rand(-0.9, 0.9);
    p.ph = rand(0, TAU);
    p.swayFreq = rand(0.35, 0.8);
    p.swayAmp = rand(14, 34);
    p.drift = rand(6, 16);
    p.k = rand(0.5, 1.2);
    p.flipSpeed = rand(0.8, 1.8);
    p.flipPh = rand(0, TAU);
  }

  function makeFlake(far) {
    const p = { far };
    p.vy = far ? rand(7, 11) : rand(12, 22);
    p.size = far ? rand(13, 22) : rand(20, 34);
    p.alpha = far ? rand(0.34, 0.55) : rand(0.72, 0.94);
    p.sprite = flakeSprites[(Math.random() * flakeSprites.length) | 0];
    p.depth = far ? 0.6 : 1;
    placeFlake(p, false);
    return p;
  }
  for (let i = 0; i < (LITE ? 4 : 7); i++) farFlakes.push(makeFlake(true));
  for (let i = 0; i < (LITE ? 8 : 14); i++) nearFlakes.push(makeFlake(false));

  function updateFlakes(list, dt, t) {
    const b = state.bounds;
    for (const p of list) {
      const phase = t * p.swayFreq + p.ph;
      const gust = 0.85 + 0.15 * Math.sin(t * 0.31 + p.ph * 0.5);
      p.y += p.vy * p.depth * p.k * gust * dt;
      p.x += (Math.sin(phase) * p.swayAmp * 0.5 + p.drift + Math.sin(t * 0.13 + p.ph * 0.7) * 7) * dt;
      p.rot += (p.spin + Math.sin(phase) * 0.25) * dt;
      if (p.y > b.yMax + 40) placeFlake(p, true);
      if (p.x < b.xMin - 50) p.x = b.xMax + 40;
      if (p.x > b.xMax + 50) p.x = b.xMin - 40;
    }
  }

  function drawFlakeList(list, t, intro) {
    if (intro <= 0) return;
    for (const p of list) {
      const size = p.size;
      ctx.save();
      ctx.globalAlpha = p.alpha * intro;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (!state.reduced) {
        const fl = 0.42 + 0.58 * Math.abs(Math.cos(t * p.flipSpeed + p.flipPh));
        ctx.scale(fl, 1);
      }
      ctx.drawImage(p.sprite, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  // ---------- пачка проявляется тайлами, сигареты выезжают из проёма ----------
  function drawCigs(t) {
    const it = state.reduced ? 99 : t / INTRO_SLOW;
    if (it < 0.9) return;
    for (const c of cigs) {
      Art.drawCigarette(ctx, c, cigTop(c, it));
    }
  }

  function drawPack(t) {
    const it = t / INTRO_SLOW;
    ctx.save();
    ctx.translate(REGION.x, REGION.y);
    if (state.reduced) {
      ctx.drawImage(packSrc, 0, 0, packSrc.width, packSrc.height, 0, 0, REGION.w, REGION.h);
      ctx.restore();
      return;
    }
    if (tileIdx < tiles.length || popping.length) {
      while (tileIdx < tiles.length && tiles[tileIdx].t <= it) {
        const p = tiles[tileIdx++];
        p.started = it;
        popping.push(p);
      }
      for (let i = popping.length - 1; i >= 0; i--) {
        const p = popping[i];
        const a = clamp((it - p.started) / REV.fade, 0, 1);
        if (a >= 1) {
          rctx.drawImage(packSrc, p.sx, p.sy, p.sw, p.sh, p.sx, p.sy, p.sw, p.sh);
          popping.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = a * a * (3 - 2 * a);
        ctx.drawImage(packSrc, p.sx, p.sy, p.sw, p.sh, p.lx, p.ly, p.lw, p.lh);
      }
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(revealCv, 0, 0, revealCv.width, revealCv.height, 0, 0, REGION.w, REGION.h);
    ctx.restore();
  }

  // ---------- частицы-«обрывки», слетающиеся к пачке ----------
  const tmpA = { x: 0, y: 0 };
  const tmpB = { x: 0, y: 0 };

  function flyPos(p, u, out) {
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    const dx = p.tx - p.sx;
    const dy = p.ty - p.sy;
    const L = Math.hypot(dx, dy) || 1;
    const arc = Math.sin(Math.PI * e) * p.curl;
    out.x = p.sx + dx * e + (-dy / L) * arc;
    out.y = p.sy + dy * e + (dx / L) * arc;
  }

  function drawSpark(g, x, y, s, alpha, color, rot) {
    if (alpha <= 0.01) return;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.translate(x, y);
    if (rot) g.rotate(rot);
    const L = s * 2;
    g.beginPath();
    g.moveTo(0, -L);
    g.quadraticCurveTo(s * 0.2, -s * 0.2, L, 0);
    g.quadraticCurveTo(s * 0.2, s * 0.2, 0, L);
    g.quadraticCurveTo(-s * 0.2, s * 0.2, -L, 0);
    g.quadraticCurveTo(-s * 0.2, -s * 0.2, 0, -L);
    g.fill();
    g.restore();
  }

  function drawFlight(t) {
    const it = t / INTRO_SLOW;
    if (state.reduced || it < 0.2 || it > 2.05) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < fly.length; i++) {
      const p = fly[i];
      const u = (it - p.t0) / p.dur;
      if (u <= 0) continue;
      if (u >= 1) {
        const k = ((u - 1) * p.dur) / 0.22;
        if (k < 1) drawSpark(ctx, p.tx, p.ty, p.size * 1.2, (1 - k) * 0.55, p.col, 0);
        continue;
      }
      flyPos(p, u, tmpA);
      const hx = tmpA.x;
      const hy = tmpA.y;
      let px = hx;
      let py = hy;
      const tail = 0.04;
      const segs = LITE ? 2 : 3;
      for (let sIdx = 0; sIdx < segs; sIdx++) {
        const uu = Math.max(0, u - tail * (sIdx + 1));
        flyPos(p, uu, tmpB);
        ctx.strokeStyle = p.col;
        ctx.globalAlpha = (1 - sIdx / segs) * 0.34;
        ctx.lineWidth = p.size * (0.85 - sIdx * 0.26);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(tmpB.x, tmpB.y);
        ctx.stroke();
        px = tmpB.x;
        py = tmpB.y;
      }
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(u * p.spin);
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = p.col;
      const d = p.size * 1.5;
      ctx.fillRect(-d / 2, -d / 2, d, d);
      ctx.restore();
    }
    ctx.restore();
  }

  // ---------- рисование мышкой: угольный штрих с искрами и пеплом ----------
  const INK_COL = ['23,20,18', '200,50,30', '74,65,56'];
  const INK_CORE = ['104,92,80', '242,134,108', '136,122,104'];
  const SPARK_COLORS = ['#c8321e', '#171412', '#f4ead4', '#9c2414'];
  const STROKE_LIFE = 2.2;
  const ink = [];
  const strokes = [];
  const pointer = { down: false, id: null, lx: 0, ly: 0, mx: 0, my: 0, step: 0, stroke: null };
  let strokeSeq = 0;
  let nowT = 0;

  function pushCrumb(x, y, dir) {
    const sp = flakeSprites[(Math.random() * flakeSprites.length) | 0];
    ink.push({
      type: 'crumb', x: x + rand(-5, 5), y: y + rand(-4, 4),
      vx: rand(-16, 16), vy: rand(-30, 6) * (dir < 0 ? 0.6 : 1), rot: rand(0, TAU),
      spin: rand(-2.4, 2.4), size: rand(9, 17), life: rand(2.6, 4.2), max: 4.2,
      ph: rand(0, TAU), sprite: sp,
    });
    if (ink.length > 700) ink.splice(0, ink.length - 700);
  }

  function dropInk(x, y, tap) {
    const step = pointer.step;
    if (tap || step % 2 === 0) {
      const n = tap ? 2 : 1;
      for (let i = 0; i < n; i++) pushCrumb(x, y, 1);
    }
    const n = tap ? 6 : (step % 2 === 0 ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const r0 = tap ? rand(0, 14) : rand(0, 6);
      const life = tap ? rand(1.1, 2.4) : rand(1.4, 2.8);
      ink.push({
        type: 'spark', x: x + Math.cos(a) * r0, y: y + Math.sin(a) * r0,
        vx: rand(-28, 28), vy: rand(-32, 10), size: rand(1.8, 3.6),
        life, max: 2.8, ph: rand(0, TAU), tw: rand(2, 4.4), rot: rand(0, TAU),
        col: SPARK_COLORS[(Math.random() * SPARK_COLORS.length) | 0],
      });
    }
    if (ink.length > 700) ink.splice(0, ink.length - 700);
  }

  function updateInk(dt, t) {
    for (let i = ink.length - 1; i >= 0; i--) {
      const p = ink[i];
      p.life -= dt;
      if (p.life <= 0) { ink.splice(i, 1); continue; }
      if (p.type === 'crumb') {
        p.vy += 46 * dt;
        p.vx *= 1 - 0.6 * dt;
        p.vy *= 1 - 0.35 * dt;
        p.x += (p.vx + Math.sin(t * 2.1 + p.ph) * 9) * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
      } else {
        p.vy += 14 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 2.2 * dt;
        p.vy *= 1 - 2.2 * dt;
      }
    }
    for (let i = strokes.length - 1; i >= 0; i--) {
      const st = strokes[i];
      if (st.endT != null && t - st.endT > STROKE_LIFE) strokes.splice(i, 1);
    }
  }

  function strokePath(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 2) {
      ctx.lineTo(pts[1].x, pts[1].y);
      return;
    }
    for (let j = 1; j < pts.length - 1; j++) {
      const xc = (pts[j].x + pts[j + 1].x) / 2;
      const yc = (pts[j].y + pts[j + 1].y) / 2;
      ctx.quadraticCurveTo(pts[j].x, pts[j].y, xc, yc);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  function drawInk(t) {
    if (strokes.length) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < strokes.length; i++) {
        const st = strokes[i];
        const pts = st.pts;
        const fade = st.endT == null ? 0 : clamp((t - st.endT) / STROKE_LIFE, 0, 1);
        const alpha = 1 - fade * fade * (3 - 2 * fade);
        if (alpha <= 0.01) continue;
        const c = INK_COL[st.c];
        if (pts.length === 1) {
          ctx.fillStyle = 'rgb(' + c + ')';
          ctx.globalAlpha = alpha * 0.1;
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, 8, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = alpha * 0.26;
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, 4.5, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgb(' + INK_CORE[st.c] + ')';
          ctx.globalAlpha = alpha * 0.7;
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, 2.2, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 1;
          continue;
        }
        strokePath(pts);
        ctx.strokeStyle = 'rgb(' + c + ')';
        ctx.globalAlpha = alpha * 0.08;
        ctx.lineWidth = 20;
        ctx.stroke();
        ctx.globalAlpha = alpha * 0.22;
        ctx.lineWidth = 11;
        ctx.stroke();
        ctx.strokeStyle = 'rgb(' + INK_CORE[st.c] + ')';
        ctx.globalAlpha = alpha * 0.72;
        ctx.lineWidth = 4.6;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    for (let i = 0; i < ink.length; i++) {
      const p = ink[i];
      const k = clamp(p.life / Math.min(1.0, p.max), 0, 1);
      if (p.type === 'crumb') {
        ctx.save();
        ctx.globalAlpha = 0.94 * k;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(p.sprite, -p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      } else {
        const tw = state.reduced ? 0.75 : 0.55 + 0.45 * Math.sin(t * p.tw + p.ph);
        drawSpark(ctx, p.x, p.y, p.size, Math.max(0, k * tw), p.col, p.rot);
      }
    }
  }

  // ---------- ввод: клик по сигарете вытягивает её, иначе — рисуем ----------
  const activePointers = new Set();

  function toggleCig(c, topY) {
    c.target = c.target ? 0 : 1;
    if (!state.reduced) {
      const n = c.target ? 5 : 3;
      for (let i = 0; i < n; i++) pushCrumb(c.x + rand(-7, 7), topY + rand(4, 16), c.target ? -1 : 1);
    }
    if (window.__melody && typeof window.__melody.blip === 'function') {
      window.__melody.blip(!!c.target);
    }
  }

  function hitCig(lx, ly, t) {
    const it = state.reduced ? 99 : t / INTRO_SLOW;
    if (it < 1.7) return null;
    for (const c of cigs) {
      const top = cigTop(c, it);
      if (Math.abs(lx - c.x) <= CIG.r + 5 && ly >= top - 10 && ly <= PACK.y + 8) return c;
    }
    return null;
  }

  function endStroke() {
    if (!pointer.down) return;
    pointer.down = false;
    pointer.id = null;
    if (pointer.stroke) {
      if (pointer.stroke.endT == null) pointer.stroke.endT = nowT;
      pointer.stroke = null;
    }
  }

  function onPointerMove(e) {
    if (!pointer.down || e.pointerId !== pointer.id) return;
    const tx = (e.clientX - state.ox) / state.s;
    const ty = (e.clientY - state.oy) / state.s;
    pointer.mx += (tx - pointer.mx) * 0.7;
    pointer.my += (ty - pointer.my) * 0.7;
    let dx = pointer.mx - pointer.lx;
    let dy = pointer.my - pointer.ly;
    let dist = Math.hypot(dx, dy);
    const STEP = 10;
    let guard = 0;
    while (dist > STEP && guard++ < 48) {
      const k = STEP / dist;
      pointer.lx += dx * k;
      pointer.ly += dy * k;
      pointer.step++;
      dropInk(pointer.lx, pointer.ly, false);
      const st = pointer.stroke;
      if (st) {
        const pts = st.pts;
        const last = pts[pts.length - 1];
        if (Math.hypot(pointer.lx - last.x, pointer.ly - last.y) >= 2) {
          pts.push({ x: pointer.lx, y: pointer.ly });
          if (pts.length > 360) pts.shift();
        }
      }
      dx = pointer.mx - pointer.lx;
      dy = pointer.my - pointer.ly;
      dist = Math.hypot(dx, dy);
    }
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button > 0) return;
    if (e.target && e.target.closest && e.target.closest('button')) return;
    activePointers.add(e.pointerId);
    if (activePointers.size > 1) {
      // начался щипок / второй палец — завершаем штрих без скачка линии
      endStroke();
      return;
    }
    if (pointer.down) return;
    const lx = (e.clientX - state.ox) / state.s;
    const ly = (e.clientY - state.oy) / state.s;

    const c = hitCig(lx, ly, nowT);
    if (c) {
      toggleCig(c, cigTop(c, state.reduced ? 99 : nowT / INTRO_SLOW));
      return;
    }

    pointer.down = true;
    pointer.id = e.pointerId;
    pointer.lx = lx;
    pointer.ly = ly;
    pointer.mx = lx;
    pointer.my = ly;
    pointer.step = 0;
    const st = { pts: [{ x: lx, y: ly }], c: strokeSeq++ % 3, endT: null };
    strokes.push(st);
    if (strokes.length > 14) strokes.shift();
    pointer.stroke = st;
    dropInk(lx, ly, true);
  }

  function onPointerUp(e) {
    if (e && e.pointerId != null) activePointers.delete(e.pointerId);
    if (pointer.down && (!e || e.pointerId == null || e.pointerId === pointer.id)) endStroke();
  }

  function onPointerLost() {
    activePointers.clear();
    endStroke();
  }

  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, LITE ? 1.5 : 2);
    const maxPx = LITE ? 1.4e6 : 4.2e6;
    if (w * h * dpr * dpr > maxPx) dpr = Math.sqrt(maxPx / (w * h));
    state.w = w;
    state.h = h;
    state.dpr = dpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    state.s = Math.min(w / FRAME.w, h / FRAME.h);
    state.ox = (w - FRAME.w * state.s) / 2;
    state.oy = (h - FRAME.h * state.s) / 2;
    const b = state.bounds;
    b.xMin = -state.ox / state.s - 40;
    b.xMax = FRAME.w + state.ox / state.s + 40;
    b.yMin = -state.oy / state.s - 40;
    b.yMax = FRAME.h + state.oy / state.s + 70;
    buildBackdropCache();
  }

  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });
  window.addEventListener('blur', onPointerLost);
  window.addEventListener('pointerleave', onPointerLost, { passive: true });

  // ---------- главный цикл ----------
  const startMs = performance.now();
  let last = startMs;

  function frame(now) {
    const t = (now - startMs) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    nowT = t;

    updateCigs(dt);
    if (!state.reduced) {
      updateFlakes(farFlakes, dt, t);
      updateFlakes(nearFlakes, dt, t);
    }
    updateInk(dt, t);

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    drawBackdrop();

    ctx.save();
    ctx.translate(state.ox, state.oy);
    ctx.scale(state.s, state.s);

    const it = state.reduced ? 99 : t / INTRO_SLOW;
    drawPosterShapes(t);
    drawFlakeList(farFlakes, t, state.reduced ? 1 : seg(it, 1.7, 2.9));
    drawCigs(t);
    drawPack(t);
    drawFlight(t);
    drawFlakeList(nearFlakes, t, state.reduced ? 1 : seg(it, 1.7, 2.9));
    drawInk(t);
    drawInscription(t);

    ctx.restore();
    drawVignette();

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  // для отладки/тестов
  window.__scene = {
    state, cigs, tiles, ink, strokes, pointer, fly, farFlakes, nearFlakes,
    LITE, activePointers, cigTop, hitCig, toggleCig,
    get nowT() { return nowT; },
  };
})();
