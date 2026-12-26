'use strict';

// Графика в духе конструктивистского плаката: бумага, чёрный и красный,
// пачка сигарет с выдвижными сигаретами и обрывки пепла для фона.
window.Art = (function () {
  const TAU = Math.PI * 2;

  const FRAME = { w: 576, h: 1024 };
  const COL = {
    paper: '#eadcc0',
    paperDark: '#d8c6a4',
    ink: '#171412',
    red: '#c8321e',
    redDark: '#9c2414',
    cream: '#f4ead4',
  };

  // Пачка и сигареты в логических координатах кадра.
  const PACK = { x: 168, y: 318, w: 240, h: 356, lip: 14 };
  const OPEN = { x: 178, y: 301, w: 220, h: 21 }; // тёмный проём, откуда торчат сигареты
  const CIG = { n: 9, gap: 24, r: 10.2, restTop: 250, pull: 48, filter: 27, cx: 288 };
  // Область prerender'а пачки (с тенью и проёмом).
  const REGION = { x: 150, y: 288, w: 276, h: 420 };

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  function star5(g, cx, cy, R, r, rot, color) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = rot + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? R : r;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }

  // Текст с разрядкой по центру cx; возвращает ширину строки.
  function spaced(g, text, cx, y, spacing) {
    const chars = Array.from(text);
    const widths = chars.map((ch) => g.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    let x = cx - total / 2;
    g.textAlign = 'left';
    for (let i = 0; i < chars.length; i++) {
      g.fillText(chars[i], x, y);
      x += widths[i] + spacing;
    }
    return total;
  }

  const PACK_FONT = '700 20px Impact, "Arial Black", "Helvetica Neue", sans-serif';
  const PACK_FONT_S = '700 22px Impact, "Arial Black", "Helvetica Neue", sans-serif';
  const PACK_FONT_XS = '700 14px Impact, "Arial Black", "Helvetica Neue", sans-serif';

  // Передняя сторона пачки: рисуется один раз в canvas и проявляется тайлами.
  function drawPackFront(g) {
    const P = PACK;

    // жёсткая тень-плашка (фирменный приём плаката)
    g.fillStyle = COL.ink;
    g.fillRect(P.x + 10, P.y + 12, P.w, P.h);
    // второй, чуть светлее, чтобы тень не сливалась с чёрным диском
    g.fillStyle = 'rgba(23,20,18,0.35)';
    g.fillRect(P.x + 5, P.y + 6, P.w, P.h);

    // тёмный проём и красная кромка внутри него
    g.fillStyle = COL.ink;
    g.fillRect(OPEN.x, OPEN.y, OPEN.w, OPEN.h + 8);
    g.fillStyle = COL.red;
    g.fillRect(OPEN.x + 5, OPEN.y + 3, OPEN.w - 10, 2.5);

    // корпус
    rr(g, P.x, P.y, P.w, P.h, 8);
    const body = g.createLinearGradient(P.x, P.y, P.x + P.w, P.y + P.h);
    body.addColorStop(0, '#f6ecd6');
    body.addColorStop(0.55, COL.paper);
    body.addColorStop(1, '#dccaa8');
    g.fillStyle = body;
    g.fill();
    g.lineWidth = 4.5;
    g.strokeStyle = COL.ink;
    g.stroke();

    // верхний сгиб
    g.fillStyle = COL.paperDark;
    g.fillRect(P.x + 2.5, P.y + 2.5, P.w - 5, P.lip);
    g.fillStyle = COL.ink;
    g.fillRect(P.x + 2.5, P.y + P.lip + 2, P.w - 5, 2.5);

    // чёрная шапка с названием
    g.fillStyle = COL.ink;
    g.fillRect(P.x + 4, P.y + 36, P.w - 8, 32);
    g.fillStyle = COL.cream;
    g.font = PACK_FONT;
    g.textBaseline = 'alphabetic';
    spaced(g, 'АНТИСАНИТАРИЯ', 288, P.y + 59.5, 1.1);

    // красная полоса под шапкой
    g.fillStyle = COL.red;
    g.fillRect(P.x + 4, P.y + 68, P.w - 8, 5);

    // эмблема: чёрный диск и красная звезда
    g.fillStyle = COL.ink;
    g.beginPath();
    g.arc(288, 452, 58, 0, TAU);
    g.fill();
    star5(g, 288, 454, 50, 20, -Math.PI / 2, COL.red);
    g.lineWidth = 2.5;
    g.strokeStyle = COL.cream;
    g.beginPath();
    g.arc(288, 452, 62.5, 0, TAU);
    g.stroke();

    // «СИГАРЕТЫ» с красными квадратами по бокам
    g.fillStyle = COL.ink;
    g.font = PACK_FONT_S;
    const sw = spaced(g, 'СИГАРЕТЫ', 288, 548, 5);
    g.fillStyle = COL.red;
    g.fillRect(288 - sw / 2 - 22, 535, 9, 9);
    g.fillRect(288 + sw / 2 + 13, 535, 9, 9);

    // наклонные полосы
    g.fillStyle = COL.red;
    g.beginPath();
    g.moveTo(P.x + 4, 576);
    g.lineTo(P.x + P.w - 4, 556);
    g.lineTo(P.x + P.w - 4, 568);
    g.lineTo(P.x + 4, 588);
    g.closePath();
    g.fill();
    g.fillStyle = COL.ink;
    g.beginPath();
    g.moveTo(P.x + 4, 594);
    g.lineTo(P.x + P.w - 4, 574);
    g.lineTo(P.x + P.w - 4, 579);
    g.lineTo(P.x + 4, 599);
    g.closePath();
    g.fill();

    // нижняя предупреждающая плашка
    g.fillStyle = COL.ink;
    g.fillRect(P.x + 4, 610, P.w - 8, 44);
    g.fillStyle = COL.cream;
    g.font = PACK_FONT_XS;
    spaced(g, 'КУРЕНИЕ — АНТИСАНИТАРИЯ', 288, 637, 0.7);

    // лёгкая потёртость бумаги
    const r = rng(909);
    g.fillStyle = 'rgba(23,20,18,0.07)';
    for (let i = 0; i < 70; i++) {
      const x = P.x + 8 + r() * (P.w - 16);
      const y = P.y + 40 + r() * (P.h - 52);
      g.fillRect(x, y, 1 + r() * 5, 1);
    }
  }

  // Сигарета: topY — верхний торец (фильтр), низ прячется за пачкой.
  function drawCigarette(g, c, topY) {
    const r = CIG.r;
    const w = r * 2;
    const x = c.x;
    const bot = PACK.y + 20;
    const fh = CIG.filter;
    const fy = topY + fh;

    // бумажная часть
    const paper = g.createLinearGradient(x - r, 0, x + r, 0);
    paper.addColorStop(0, '#fffdf3');
    paper.addColorStop(0.28, '#f5edda');
    paper.addColorStop(0.68, '#d9ccb2');
    paper.addColorStop(1, '#a4977e');
    g.fillStyle = paper;
    g.fillRect(x - r, fy - 1, w, bot - fy + 1);

    // фильтр
    const filt = g.createLinearGradient(x - r, 0, x + r, 0);
    filt.addColorStop(0, '#eab673');
    filt.addColorStop(0.35, '#d3914e');
    filt.addColorStop(0.72, '#b0713a');
    filt.addColorStop(1, '#84502a');
    g.fillStyle = filt;
    g.fillRect(x - r, topY, w, fh + 1);

    // крапинки на фильтре
    const rr0 = rng(c.seed * 131 + 7);
    g.fillStyle = 'rgba(104,62,28,0.36)';
    for (let i = 0; i < 12; i++) {
      const px = x - r + 2.5 + rr0() * (w - 5);
      const py = topY + 3 + rr0() * (fh - 6);
      g.beginPath();
      g.arc(px, py, 0.4 + rr0() * 0.9, 0, TAU);
      g.fill();
    }

    // красное колечко на стыке фильтра и бумаги
    g.fillStyle = COL.red;
    g.fillRect(x - r, fy - 3.5, w, 3.5);
    g.fillStyle = COL.ink;
    g.fillRect(x - r, fy, w, 1.4);

    // контур
    g.lineWidth = 1.3;
    g.strokeStyle = COL.ink;
    g.strokeRect(x - r, topY, w, bot - topY);

    // верхний торец
    g.beginPath();
    g.ellipse(x, topY, r, 3.4, 0, 0, TAU);
    g.fillStyle = '#edc28b';
    g.fill();
    g.stroke();
    g.beginPath();
    g.ellipse(x, topY + 0.2, r * 0.55, 1.7, 0, 0, TAU);
    g.fillStyle = 'rgba(120,74,36,0.55)';
    g.fill();
  }

  // Спрайт летящего обрывка пепла / бумаги / красной конфетти (64×64).
  const FLAKE_PAL = [
    ['#efe3ca', '#cdbb9b'],
    ['#c6b9a2', '#978b78'],
    ['#3a332d', '#171412'],
    ['#c8321e', '#9c2414'],
    ['#e7d9bd', '#b7a586'],
  ];
  function drawFlake(g, variant) {
    const pal = FLAKE_PAL[variant % FLAKE_PAL.length];
    const r = rng(4100 + variant * 17);
    g.save();
    g.translate(32, 32);
    g.rotate(r() * TAU);
    if (variant % 5 === 3) {
      // красная конфетти-плашка
      g.fillStyle = pal[0];
      g.fillRect(-11, -4.5, 22, 9);
      g.fillStyle = pal[1];
      g.fillRect(-11, 1.5, 22, 3);
    } else if (variant % 5 === 2) {
      // тёмный угольный осколок
      g.fillStyle = pal[0];
      g.beginPath();
      g.moveTo(-13, -2);
      g.lineTo(-2, -10);
      g.lineTo(13, -4);
      g.lineTo(8, 9);
      g.lineTo(-7, 7);
      g.closePath();
      g.fill();
      g.fillStyle = pal[1];
      g.beginPath();
      g.moveTo(2, -5);
      g.lineTo(13, -4);
      g.lineTo(8, 9);
      g.closePath();
      g.fill();
    } else {
      // рваный клочок бумаги
      const w = 13 + r() * 7;
      const h = 8 + r() * 6;
      g.fillStyle = pal[0];
      g.beginPath();
      g.moveTo(-w, -h * 0.5);
      g.lineTo(w * 0.7, -h);
      g.lineTo(w, -h * 0.1);
      g.lineTo(w * 0.2, h);
      g.lineTo(-w * 0.8, h * 0.6);
      g.closePath();
      g.fill();
      g.fillStyle = pal[1];
      g.beginPath();
      g.moveTo(w * 0.2, h);
      g.lineTo(w, -h * 0.1);
      g.lineTo(w * 0.7, -h);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  return { FRAME, COL, PACK, OPEN, CIG, REGION, rng, rr, star5, spaced, drawPackFront, drawCigarette, drawFlake };
})();
