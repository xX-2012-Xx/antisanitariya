'use strict';

// Сухой строевой марш в ре миноре: бас-«туба», аккордовые «медные» толчки,
// барабанная дробь и короткая насмешливая мелодия. Всё синтезируется в Web Audio API.
window.Melody = (function () {
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const BPM = 100;
  const BEAT = 60 / BPM;

  // 8 тактов: [бас, аккорд]
  const BARS = [
    [50, [62, 65, 69]], // Dm
    [50, [62, 65, 69]], // Dm
    [46, [58, 62, 65]], // Bb
    [45, [57, 61, 64]], // A
    [50, [62, 65, 69]], // Dm
    [50, [62, 65, 69]], // Dm
    [43, [55, 58, 62]], // Gm
    [45, [57, 61, 64]], // A
  ];

  // Мелодия: для каждого такта — [доля (0..3), нота, длительность в долях].
  const TUNE = [
    [[0, 69, 1.5], [1.5, 69, 0.5], [2, 65, 1], [3, 67, 1]],
    [[0, 69, 1], [1, 72, 1], [2, 74, 1.5], [3.5, 72, 0.5]],
    [[0, 70, 1], [1, 74, 1], [2, 72, 1], [3, 70, 1]],
    [[0, 69, 1.5], [1.5, 67, 0.5], [2, 64, 1], [3, 69, 1]],
    [[0, 74, 1], [1, 72, 1], [2, 69, 1.5], [3.5, 67, 0.5]],
    [[0, 65, 1], [1, 69, 1], [2, 74, 2]],
    [[0, 70, 1.5], [1.5, 69, 0.5], [2, 67, 1], [3, 70, 1]],
    [[0, 69, 1], [1, 73, 1], [2, 72, 1], [3, 69, 1]],
  ];

  function Melody() {
    this.ctx = null;
    this.playing = false;
    this._timer = null;
    this._beat = 0;
    this._nextT = 0;
    this.onchange = null;
  }

  Melody.prototype._setup = function () {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = new AC();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    this.master = master;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.006;
    comp.release.value = 0.18;
    comp.connect(master);
    this.bus = comp;

    // белый шум для барабана, «тарелок» и шороха сигареты
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let s = 1234567;
    for (let i = 0; i < len; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (s / 0x3fffffff) - 1;
    }
    this.noiseBuf = buf;
    return true;
  };

  // Короткий «медный» толчок: пила + квадрат через низкочастотный фильтр.
  Melody.prototype._brass = function (m, time, vel, dur) {
    const ctx = this.ctx;
    const f = midi(m);
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1900, time);
    lp.frequency.exponentialRampToValueAtTime(650, time + Math.max(0.09, dur));
    lp.Q.value = 1.1;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.12 * vel, time + 0.018);
    g.gain.setTargetAtTime(0.065 * vel, time + 0.03, 0.08);
    g.gain.setValueAtTime(0.0001, time + dur + 0.09);
    g.connect(lp);
    lp.connect(this.bus);
    for (const [type, det, amp] of [['sawtooth', 0, 0.7], ['square', 7, 0.35]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og);
      og.connect(g);
      o.start(time);
      o.stop(time + dur + 0.14);
    }
  };

  // Бас-«туба».
  Melody.prototype._bass = function (m, time, vel, dur) {
    const ctx = this.ctx;
    const f = midi(m);
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.34 * vel, time + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0006, time + dur);
    g.connect(lp);
    lp.connect(this.bus);
    for (const [type, det, amp] of [['triangle', 0, 0.8], ['sawtooth', -6, 0.25]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og);
      og.connect(g);
      o.start(time);
      o.stop(time + dur + 0.05);
    }
  };

  Melody.prototype._snare = function (time, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.2 * vel, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0006, time + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bus);
    src.start(time, Math.random() * 0.5, 0.14);
  };

  Melody.prototype._hat = function (time, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.055 * vel, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0005, time + 0.035);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.bus);
    src.start(time, Math.random() * 0.5, 0.05);
  };

  Melody.prototype._tick = function () {
    if (!this.playing || !this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    let guard = 0;
    while (this._nextT < ctx.currentTime + 0.34 && guard++ < 8) {
      const b = this._beat % 32;
      const bar = b >> 2;
      const inBar = b & 3;
      const bt = this._nextT;
      const bass = BARS[bar][0];
      const chord = BARS[bar][1];

      if (inBar === 0 || inBar === 2) this._bass(bass, bt, 1, inBar === 0 ? 0.62 * BEAT : 0.5 * BEAT);
      if (inBar === 1 || inBar === 3) {
        for (const m of chord) this._brass(m, bt, 0.7, 0.11);
        this._snare(bt, 1);
        if (inBar === 3) {
          this._snare(bt + BEAT * 0.5, 0.45);
          this._snare(bt + BEAT * 0.75, 0.65);
        }
      }
      // «тарелки»: на каждой доле и чуть тише на «и»
      this._hat(bt, 0.8);
      this._hat(bt + BEAT * 0.5, 0.4);

      for (const [at, m, len] of TUNE[bar]) {
        if (at >= inBar && at < inBar + 1) {
          this._brass(m, bt + (at - inBar) * BEAT, 1.15, (len - 0.12) * BEAT);
        }
      }
      this._nextT += BEAT;
      this._beat++;
    }
  };

  // Шорох вытягиваемой сигареты (только если звук уже разрешён и играет).
  Melody.prototype.blip = function (pull) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(pull ? 900 : 1500, now);
    bp.frequency.exponentialRampToValueAtTime(pull ? 1900 : 800, now + 0.08);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.1);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bus);
    src.start(now, Math.random() * 0.4, 0.12);

    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(pull ? 210 : 170, now);
    o.frequency.exponentialRampToValueAtTime(pull ? 140 : 110, now + 0.07);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.07, now + 0.008);
    og.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);
    o.connect(og);
    og.connect(this.bus);
    o.start(now);
    o.stop(now + 0.12);
  };

  Melody.prototype.start = function () {
    if (!this.ctx && !this._setup()) return false;
    const ctx = this.ctx;
    const go = () => {
      if (this.playing) return;
      this.playing = true;
      if (this.onchange) this.onchange();
      const now = ctx.currentTime;
      const g = this.master.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.exponentialRampToValueAtTime(0.5, now + 1.0);
      this._beat = 0;
      this._nextT = now + 0.25;
      if (!this._timer) this._timer = setInterval(() => this._tick(), 90);
      this._tick();
    };
    if (ctx.state === 'suspended') ctx.resume().then(go).catch(() => {});
    else go();
    return true;
  };

  Melody.prototype.pause = function () {
    if (!this.ctx || !this.playing) return;
    this.playing = false;
    if (this.onchange) this.onchange();
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.exponentialRampToValueAtTime(0.0001, now + 0.35);
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    setTimeout(() => {
      if (!this.playing && ctx.state === 'running') ctx.suspend().catch(() => {});
    }, 500);
  };

  return Melody;
})();
