// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027) — fork updates by YRGX-pq
// Original author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Original repo: https://github.com/cccwinp/flight-to-2027
// Non-commercial use only. Keep author attribution & LICENSE notice intact.

// A lightweight screen-space meteor shower drawn on a 2D canvas above the WebGL stage.
// - Additive ("lighter") glow trails so meteors feel luminous against the night sky and fireworks.
// - Pooled objects (no per-frame allocations except gradients); capped DPR; hidden during the photo montage.
// - Respects prefers-reduced-motion: much lower density, no bursts, no big fireballs.
const PALETTE = [
  [255, 246, 216], // warm ivory
  [255, 228, 178], // champagne gold
  [255, 238, 210], // soft white-gold
  [255, 214, 156], // amber
  [196, 232, 255], // icy blue (occasional)
  [255, 208, 232], // rose (occasional)
];

const DEFAULTS = {
  enabled: true,
  ratePerSecond: 2.4,
  maxCount: 42,
  burstEveryMin: 6,
  burstEveryMax: 11,
  burstCountMin: 6,
  burstCountMax: 10,
};

export class MeteorShower {
  constructor(canvas, config = {}, reduceMotion = false, mobile = false) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
    this.cfg = { ...DEFAULTS, ...(config || {}) };
    this.reduceMotion = !!reduceMotion;
    this.mobile = !!mobile;
    this.enabled = this.cfg.enabled !== false && !!this.ctx;
    this.meteors = [];
    this.spawnAcc = 0;
    this.burstTimer = 3.5 + Math.random() * 4;
    this.burstWindow = 0;
    this.burstRate = 0;
    this.hidden = false;
    this._clearedWhileHidden = false;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.resize();
  }

  setReduceMotion(value) {
    this.reduceMotion = !!value;
    if (this.reduceMotion) {
      this.burstWindow = 0;
      this.burstRate = 0;
    }
  }

  setEnabled(value) {
    this.enabled = !!value && !!this.ctx && this.cfg.enabled !== false;
    if (!this.enabled) {
      this.meteors.length = 0;
      this.spawnAcc = 0;
      this.burstWindow = 0;
      this.burstRate = 0;
      this.clear();
    }
    if (this.canvas) this.canvas.classList.toggle('meteor-off', !this.enabled);
    return this.enabled;
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.25 : 1.5);
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.clear();
  }

  clear() {
    if (this.ctx) this.ctx.clearRect(0, 0, this.w, this.h);
  }

  _pickColor() {
    // Mostly warm gold/ivory; ~20% cool accents to echo the fireworks palette.
    const idx = Math.random() < 0.2 ? 4 + Math.floor(Math.random() * 2) : Math.floor(Math.random() * 4);
    return PALETTE[idx];
  }

  spawn(opts = {}) {
    if (!this.enabled) return null;
    const w = this.w || window.innerWidth || 1280;
    const h = this.h || window.innerHeight || 800;
    const big = opts.big !== undefined ? !!opts.big : !this.reduceMotion && Math.random() < 0.1;
    // 76% fall down-left, 24% down-right for a lively shower without becoming chaotic.
    const leftward = opts.leftward !== undefined ? !!opts.leftward : Math.random() < 0.76;
    const angle = (leftward ? 134 : 46) + (Math.random() - 0.5) * 24;
    const rad = (angle * Math.PI) / 180;
    const speed = (big ? 650 : 500) + Math.random() * 330;
    const vx = Math.cos(rad) * speed;
    const vy = Math.sin(rad) * speed;

    let x;
    let y;
    if (Math.random() < 0.72) {
      // Enter from the top edge.
      x = (leftward ? 0.08 + Math.random() * 0.98 : -0.06 + Math.random() * 0.98) * w;
      y = -24 - Math.random() * 36;
    } else if (leftward) {
      // Enter from the right edge.
      x = w + 24 + Math.random() * 40;
      y = Math.random() * h * 0.36 - 12;
    } else {
      // Enter from the left edge.
      x = -24 - Math.random() * 40;
      y = Math.random() * h * 0.36 - 12;
    }

    const color = opts.color || this._pickColor();
    const m = {
      x,
      y,
      vx,
      vy,
      age: 0,
      life: 1.5 + Math.random() * 1.0,
      trailTime: (big ? 0.34 : 0.25) + Math.random() * 0.1,
      width: big ? 2.2 + Math.random() * 1.2 : 0.9 + Math.random() * 0.7,
      glow: big ? 18 + Math.random() * 10 : 8 + Math.random() * 5,
      big,
      color,
    };
    this.meteors.push(m);
    if (this.meteors.length > this.cfg.maxCount) this.meteors.shift();
    return m;
  }

  update(dt, montageActive = false) {
    if (!this.enabled) return;
    const hidden = !!montageActive;
    if (hidden !== this.hidden) {
      this.hidden = hidden;
      if (this.canvas) this.canvas.classList.toggle('montage-hidden', hidden);
    }
    if (hidden) {
      if (!this._clearedWhileHidden) {
        this.clear();
        this.meteors.length = 0;
        this._clearedWhileHidden = true;
      }
      return;
    }
    this._clearedWhileHidden = false;
    if (!this.ctx || !(dt > 0) || !(this.w > 0)) return;
    dt = Math.min(0.1, dt);

    // ----- spawning -----
    let rate = this.cfg.ratePerSecond;
    if (this.mobile) rate *= 0.78;
    if (this.reduceMotion) rate *= 0.32;
    if (!this.reduceMotion) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0 && this.burstWindow <= 0) {
        this.burstTimer = this.cfg.burstEveryMin + Math.random() * (this.cfg.burstEveryMax - this.cfg.burstEveryMin);
        const n = this.cfg.burstCountMin + Math.floor(Math.random() * (this.cfg.burstCountMax - this.cfg.burstCountMin + 1));
        this.burstWindow = 0.6 + Math.random() * 0.4;
        this.burstRate = n / this.burstWindow;
      }
      if (this.burstWindow > 0) {
        this.burstWindow -= dt;
        rate += this.burstRate;
        if (this.burstWindow <= 0) {
          this.burstWindow = 0;
          this.burstRate = 0;
        }
      }
    }
    this.spawnAcc += rate * dt;
    let guard = 0;
    while (this.spawnAcc >= 1 && this.meteors.length < this.cfg.maxCount && guard++ < 8) {
      this.spawnAcc -= 1;
      this.spawn();
    }
    if (this.spawnAcc > 4) this.spawnAcc = 0;

    // ----- integrate -----
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.age >= m.life || m.y > this.h + 90 || m.x < -140 || m.x > this.w + 140) {
        this.meteors.splice(i, 1);
      }
    }

    this._draw();
  }

  _draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.meteors) {
      const fadeIn = Math.min(1, m.age / 0.12);
      const fadeOut = Math.min(1, Math.max(0, (m.life - m.age) / 0.35));
      const alpha = fadeIn * fadeOut;
      if (alpha <= 0.01) continue;

      const [r, g, b] = m.color;
      const tx = m.x - m.vx * m.trailTime;
      const ty = m.y - m.vy * m.trailTime;

      ctx.globalAlpha = alpha;
      // Tail: transparent at the far end, luminous toward the head.
      const grad = ctx.createLinearGradient(tx, ty, m.x, m.y);
      grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
      grad.addColorStop(0.5, `rgba(${r},${g},${b},${m.big ? 0.34 : 0.24})`);
      grad.addColorStop(0.88, `rgba(${r},${g},${b},0.9)`);
      grad.addColorStop(1, 'rgba(255,252,240,0.98)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = m.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();

      // Head glow (soft radial halo).
      const gr = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.glow);
      gr.addColorStop(0, 'rgba(255,255,248,0.95)');
      gr.addColorStop(0.22, `rgba(${r},${g},${b},0.62)`);
      gr.addColorStop(0.55, `rgba(${r},${g},${b},0.16)`);
      gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.glow, 0, Math.PI * 2);
      ctx.fill();

      // Short white-hot core near the head.
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = 'rgba(255,255,245,0.95)';
      ctx.lineWidth = Math.max(0.8, m.width * 0.45);
      ctx.beginPath();
      ctx.moveTo(m.x - m.vx * 0.04, m.y - m.vy * 0.04);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  stats() {
    return {
      enabled: this.enabled,
      count: this.meteors.length,
      hidden: this.hidden,
      reduceMotion: this.reduceMotion,
      burstWindow: this.burstWindow,
    };
  }
}
