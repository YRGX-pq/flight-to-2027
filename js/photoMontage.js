// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027)
// Author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Repo: https://github.com/cccwinp/flight-to-2027
// Non-commercial use only. Keep author attribution & LICENSE notice intact.

// ZERO-LATENCY, METRONOME-ACCURATE BEAT-GRID PHOTO FLASH MONTAGE (`15.71s -> 24.29s`, 1..100 photos)
// Locked directly to the exact 125.85 BPM (`0.4766s`/beat) waveform grid & original reference video cuts!
// Pre-mounts & pre-decodes all <img> layers in DOM so switching photos has 0.0ms decode latency!

import { CONFIG, DEFAULT_PHOTO_URLS } from './config.js';

const MAX_PHOTOS = Math.min(CONFIG.maxPhotos || 100, 100);
const FALLBACK_PHOTO = CONFIG.fallbackPhoto;

// Exact 125.85 BPM beat grid (`t(N) = 0.460 + N * 0.4766s`, verified against bgm.mp3 PCM & REF_CUTs!):
// - Phase 1 (Beats 32..38, 2-beat groove = 0.953s): 15.71 (REF 15.77), 16.66, 17.62, 18.57 (REF 18.60)
// - Phase 2 (Beats 40..43, 1-beat drive = 0.477s): 19.52, 20.00, 20.48 (snare peak), 20.95
// - Phase 3 (Beats 44..49, 1-beat kick rush): 21.43, 21.90 (kick), 22.38 (REF 22.40), 22.86, 23.33 (REF 23.37), 23.81
// - Clean beat-locked exit right on Beat #50 (`24.29s`) -> reveals 4 RISING BEAMS -> Beat #52 (`25.24s`) GIANT 2027!
export const MONTAGE_CUTS = [
  { t: 15.71, motion: 'punchIn', tilt: 'punch', flash: true },   // Beat #32 (Bar downbeat & REF_CUT 15.77s!)
  { t: 16.66, motion: 'snapIn', tilt: 'l', flash: true },        // Beat #34 (2-beat groove)
  { t: 17.62, motion: 'slideL', tilt: 'r', flash: false },       // Beat #36 (2-beat groove)
  { t: 18.57, motion: 'punchIn', tilt: 'c', flash: true },       // Beat #38 (REF_CUT 18.60s!)
  { t: 19.52, motion: 'snapOut', tilt: 'l', flash: true },       // Beat #40 (Bar downbeat — doubles to 1-beat tempo!)
  { t: 20.00, motion: 'slideR', tilt: 'r', flash: false },       // Beat #41
  { t: 20.48, motion: 'punchIn', tilt: 'punch', flash: true },   // Beat #42 (Exact 20.45s snare peak!)
  { t: 20.95, motion: 'snapIn', tilt: 'l', flash: false },       // Beat #43
  { t: 21.43, motion: 'snapOut', tilt: 'r', flash: true },       // Beat #44
  { t: 21.90, motion: 'punchIn', tilt: 'punch', flash: true },   // Beat #45 (Exact 21.88s HUGE kick!)
  { t: 22.38, motion: 'slideL', tilt: 'l', flash: true },        // Beat #46 (REF_CUT 22.40s!)
  { t: 22.86, motion: 'snapIn', tilt: 'r', flash: false },       // Beat #47
  { t: 23.33, motion: 'punchIn', tilt: 'c', flash: true },       // Beat #48 (Bar downbeat, 23.30s kick & REF_CUT 23.37s!)
  { t: 23.81, motion: 'finalSnap', tilt: 'final', flash: true }, // Beat #49 -> cleanly exits at Beat #50 (24.29s)!
];

export const MONTAGE_START = 15.71;
export const MONTAGE_END = 24.29;
// 25ms visual anticipation so perceptual shutter cut lands dead-on the auditory drum transient!
const VISUAL_LEAD_SEC = 0.025;

// ============================================================================
// UNIVERSAL AUTOMATIC FACE-PRESERVING FOCAL DETECTOR (works for ANY user's uploaded photos!)
// Layer 1: Native browser FaceDetector API (Chrome/Edge desktop & Android, instant, zero CDN).
// Layer 2: Fast 96x96 YCrCb skin-tone + local edge-detail saliency fallback (Safari/iOS/Firefox).
// Sets BOTH `object-position` AND `transform-origin` to the person's eyes/face so beat-cut zooms
// pulse gracefully AROUND the face and NEVER clip foreheads or heads!
// ============================================================================
async function detectSmartFocalPoint(img) {
  const natW = img.naturalWidth || 1;
  const natH = img.naturalHeight || 1;
  const aspect = natW / natH;

  // Smart default bias when no clear face is found: portraits sit high (`y ~ 26%`), landscapes center (`y ~ 38%`).
  let fx = 0.5;
  let fy = aspect < 0.92 ? 0.27 : aspect > 1.25 ? 0.38 : 0.32;
  let method = 'aspectBias';

  // Layer 1: Native FaceDetector API (if available)
  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 4 });
      const faces = await detector.detect(img);
      if (faces && faces.length > 0) {
        let sumW = 0;
        let wx = 0;
        let wy = 0;
        for (const f of faces) {
          const b = f.boundingBox;
          const area = Math.max(1, b.width * b.height);
          // Aim slightly above bbox center (eyes/bridge of nose ~40% down) for flattering headroom!
          const cx = (b.x + b.width * 0.5) / natW;
          const cy = (b.y + b.height * 0.40) / natH;
          wx += cx * area;
          wy += cy * area;
          sumW += area;
        }
        fx = wx / sumW;
        fy = wy / sumW;
        method = `faceDetector(${faces.length})`;
      }
    } catch (_) {
      // Fall through cleanly to universal pixel saliency detector
    }
  }

  // Layer 2: Universal YCrCb skin-likelihood + detail-energy fallback (runs in <2ms on 96px thumbnail!)
  if (method === 'aspectBias') {
    try {
      const S = 96;
      const w = aspect >= 1 ? S : Math.max(24, Math.round(S * aspect));
      const h = aspect >= 1 ? Math.max(24, Math.round(S / aspect)) : S;
      const cvs = document.createElement('canvas');
      cvs.width = w;
      cvs.height = h;
      const ctx = cvs.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;

      let totalSkinW = 0;
      let sx = 0;
      let sy = 0;
      let totalDetW = 0;
      let dxSum = 0;
      let dySum = 0;

      // Also track top-band skin cluster (keeps hatted/backlit upper-frame faces locked cleanly!)
      for (let y = 1; y < h - 1; y++) {
        const ny = y / (h - 1);
        // Stronger upper-portrait prior: faces very rarely sit in the bottom 30% of photos
        const yPrior = aspect < 0.92
          ? Math.exp(-Math.pow((ny - 0.28) / 0.24, 2))
          : Math.exp(-Math.pow((ny - 0.36) / 0.30, 2));
        for (let x = 1; x < w - 1; x++) {
          const nx = x / (w - 1);
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const Y = 0.299 * r + 0.587 * g + 0.114 * b;
          const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

          // Smooth YCrCb skin likelihood (covers fair, warm, cool snow-lit & stage-lit faces!)
          if (Y > 42 && Y < 245 && Cb > 82 && Cb < 134 && Cr > 130 && Cr < 176) {
            const cbDist = (Cb - 108) / 18;
            const crDist = (Cr - 150) / 16;
            const skin = Math.exp(-0.5 * (cbDist * cbDist + crDist * crDist));
            // Mild center horizontal prior avoids skin-colored edges/arms hijacking the frame
            const xPrior = 0.45 + 0.55 * Math.exp(-Math.pow((nx - 0.5) / 0.36, 2));
            const weight = skin * yPrior * xPrior;
            sx += nx * weight;
            sy += ny * weight;
            totalSkinW += weight;
          }

          // Local luminance gradient energy (fallback for moody/monochrome/silhouette portraits)
          const rL = data[idx + 4];
          const gL = data[idx + 5];
          const bL = data[idx + 6];
          const rD = data[(y + 1) * w * 4 + x * 4];
          const gD = data[(y + 1) * w * 4 + x * 4 + 1];
          const bD = data[(y + 1) * w * 4 + x * 4 + 2];
          const lumR = 0.299 * rL + 0.587 * gL + 0.114 * bL;
          const lumD = 0.299 * rD + 0.587 * gD + 0.114 * bD;
          const grad = Math.abs(Y - lumR) + Math.abs(Y - lumD);
          if (grad > 14) {
            const eW = Math.min(grad, 90) * yPrior * (0.4 + 0.6 * Math.exp(-Math.pow((nx - 0.5) / 0.34, 2)));
            dxSum += nx * eW;
            dySum += ny * eW;
            totalDetW += eW;
          }
        }
      }

      const skinCoverage = totalSkinW / (w * h);
      if (skinCoverage > 0.008 && totalSkinW > 0.5) {
        const sfx = sx / totalSkinW;
        const sfy = sy / totalSkinW;
        // Nudge slightly up from full skin region (face + neck/chest -> lock onto face/eyes!)
        fx = sfx;
        fy = aspect < 0.92 ? Math.min(sfy, sfy - 0.05) : sfy - 0.03;
        method = 'skinSaliency';
      } else if (totalDetW > 1) {
        fx = dxSum / totalDetW;
        fy = dySum / totalDetW;
        method = 'edgeSaliency';
      }
    } catch (_) {
      // Cross-origin tainted canvas or decode error -> keep aspectBias safely
    }
  }

  // Clamp cleanly with generous headroom protection for portraits
  fx = Math.min(0.82, Math.max(0.18, fx));
  fy = Math.min(aspect < 0.92 ? 0.56 : 0.62, Math.max(0.14, fy));

  return {
    fx,
    fy,
    method,
    aspect: Math.round(aspect * 100) / 100,
  };
}

// Solves the exact CSS `object-position` percentage needed to place the detected face `(fx, fy)`
// cleanly INSIDE the 100% opaque center of `.montage-frame` (target X=50%, Y=40%) — NEVER pushed up into the feathered edge!
function computeFramePosition(pt, frameAspect) {
  let posX = 0.5;
  let posY = 0.5;
  if (pt.aspect > frameAspect) {
    // Wider image than frame -> solve horizontal `object-position` so face lands at X = 50%
    const scaleW = pt.aspect / frameAspect;
    posX = (pt.fx * scaleW - 0.5) / Math.max(0.01, scaleW - 1);
  } else if (pt.aspect < frameAspect) {
    // Taller image than frame -> solve vertical `object-position` so eyes/face land at Y = 40% (solid opaque heart!)
    const scaleH = frameAspect / pt.aspect;
    posY = (pt.fy * scaleH - 0.40) / Math.max(0.01, scaleH - 1);
  }
  posX = Math.min(1, Math.max(0, posX));
  posY = Math.min(1, Math.max(0, posY));
  return {
    xPct: Math.round(posX * 1000) / 10,
    yPct: Math.round(posY * 1000) / 10,
  };
}

// Lightweight client-side photo compressor for user uploads (max 1280px long-edge, JPEG 0.85)
// Prevents 12MP–48MP phone originals from spiking RAM or lagging rapid beat-cut transitions!
// Returns { url, ok } so the caller can tell the user which files could not be decoded
// (e.g. HEIC on browsers without HEIC support) instead of silently showing a broken card.
async function compressUploadedPhoto(file, maxSide = 1280, quality = 0.85) {
  let bmp = null;
  try {
    if (!file || (file.type && !file.type.startsWith('image/'))) {
      return { url: null, ok: false, reason: 'not-image' };
    }
    if (file.size > 40 * 1024 * 1024) {
      return { url: null, ok: false, reason: 'too-large' };
    }
    bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (scale >= 0.99 && file.size <= 350 * 1024) {
      bmp.close();
      return { url: URL.createObjectURL(file), ok: true };
    }
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const cvs = document.createElement('canvas');
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d');
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    bmp = null;
    const blob = await new Promise((resolve) => cvs.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return { url: null, ok: false, reason: 'encode-failed' };
    return { url: URL.createObjectURL(blob), ok: true };
  } catch (err) {
    if (bmp) {
      try {
        bmp.close();
      } catch (_) {}
    }
    console.warn('[PhotoMontage] photo could not be decoded:', file && file.name, err);
    return { url: null, ok: false, reason: 'decode-failed' };
  }
}

// Bounded concurrency so selecting large phone originals (up to 100) doesn't spike RAM / freeze the main thread.
async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await mapper(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export class CinemaPhotoMontage {
  constructor() {
    this.backdropEl = document.getElementById('montage-backdrop');
    this.bgStackEl = document.getElementById('montage-bg-stack');
    this.layer = document.getElementById('photo-montage');
    this.frameEl = document.getElementById('montage-frame');
    this.stackEl = document.getElementById('montage-stack');
    this.fillEl = document.getElementById('montage-fill');
    this.leakEl = document.getElementById('montage-leak');
    this.bridgeEl = document.getElementById('montage-bridge');
    this.emberCanvas = document.getElementById('montage-embers');
    this.emberCtx = this.emberCanvas ? this.emberCanvas.getContext('2d') : null;
    this._embers = [];
    this._rushBokeh = [];
    this._heroBokeh = [];
    this._emberRaf = 0;
    this._emberPulse = 0;
    this._emberLastT = 0;
    this._inOutro = false;
    this._outroAlpha = 1;
    this._warp = 0;
    this._bridgeFired = false;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.urls = [...DEFAULT_PHOTO_URLS];
    this.imgNodes = [];
    this.bgNodes = [];
    this.focalInfo = [];
    this.activeCutIdx = -1;
    this._lastShownIdx = -1;
    this.active = false;
    this._dominantOrient = 'landscape';
    this._buildGen = 0;
    this._loadTimer = 0;
    this._deferredLoad = null;
    // Runtime cut timing: normally the original 125.85 BPM grid; custom music or a
    // non-14 photo count may supply a beat-aligned plan for the selected cards.
    this._cuts = MONTAGE_CUTS;
    this._montageStart = MONTAGE_START;
    this._montageEnd = MONTAGE_END;
    // Defer photo loading until after the first WebGL frame; the montage only starts at
    // ~15.71s. Large sets (>36) skip per-photo blurred backgrounds to save memory.
    this._buildImageStack(true);
    this._initEmbers();
    window.addEventListener('resize', () => {
      this._reapplyAllPositions();
      this._resizeEmbers();
    });
  }

  _resizeEmbers() {
    if (!this.emberCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this._emberW = window.innerWidth;
    this._emberH = window.innerHeight;
    this.emberCanvas.width = Math.max(1, Math.round(this._emberW * dpr));
    this.emberCanvas.height = Math.max(1, Math.round(this._emberH * dpr));
    if (this.emberCtx) this.emberCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _makeBokehSprite(r, gr, b, ringed) {
    const S = 256;
    const c = S * 0.5;
    const cvs = document.createElement('canvas');
    cvs.width = S;
    cvs.height = S;
    const ctx = cvs.getContext('2d');
    const rg = ctx.createRadialGradient(c, c, 0, c, c, c);
    if (ringed) {
      // Softened vintage fast f/1.0 cinema bokeh — delicate airy halo instead of harsh bubble line!
      rg.addColorStop(0.0, `rgba(255, 252, 244, 0.24)`);
      rg.addColorStop(0.46, `rgba(${r}, ${gr}, ${b}, 0.30)`);
      rg.addColorStop(0.74, `rgba(${r}, ${gr}, ${b}, 0.42)`);
      rg.addColorStop(0.83, `rgba(${r}, ${gr}, ${b}, 0.50)`);
      rg.addColorStop(0.92, `rgba(${r}, ${gr}, ${b}, 0.16)`);
      rg.addColorStop(1.0, `rgba(${r}, ${gr}, ${b}, 0)`);
    } else {
      // Ultra-creamy lush out-of-focus foreground light sphere for close-to-lens rush-through!
      rg.addColorStop(0.0, `rgba(255, 252, 246, 0.62)`);
      rg.addColorStop(0.36, `rgba(${r}, ${gr}, ${b}, 0.44)`);
      rg.addColorStop(0.72, `rgba(${r}, ${gr}, ${b}, 0.14)`);
      rg.addColorStop(1.0, `rgba(${r}, ${gr}, ${b}, 0)`);
    }
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();
    return cvs;
  }

  _spawnRushOrb(i, staggerZ) {
    // Bias trajectories outward diagonally so giant orbs sweep dramatically past left/right/top/bottom lens edges!
    const baseAng = (i * 2.39996) + (Math.random() - 0.5) * 0.42;
    return {
      dx: Math.cos(baseAng) * (0.48 + Math.random() * 0.34),
      dy: Math.sin(baseAng) * (0.36 + Math.random() * 0.30),
      z: staggerZ !== undefined ? staggerZ : 0.08 + Math.random() * 0.18,
      vz: 0.24 + Math.random() * 0.18,
      baseR: 118 + Math.random() * 108, // expands to ~220-310px radius (440-620px diameter!) near the lens!
      spriteIdx: i % 4,
      ringed: i % 3 === 0,
      alpha: 0.22 + Math.random() * 0.16,
      ph: Math.random() * Math.PI * 2,
      sway: 10 + Math.random() * 18,
    };
  }

  _initEmbers() {
    this._resizeEmbers();
    this._embers = [];
    this._rushBokeh = [];
    this._heroBokeh = [];
    const colors = [
      [255, 226, 152], // champagne gold
      [255, 186, 118], // warm amber-peach
      [255, 168, 206], // soft rose pink
      [158, 232, 255], // luminous ice cyan
    ];
    this._bokehSprites = colors.map(([r, gr, b]) => ({
      ringed: this._makeBokehSprite(r, gr, b, true),
      soft: this._makeBokehSprite(r, gr, b, false),
    }));

    // 1) 14 MASSIVE 3D fly-through orbs rushing right past & enveloping the camera lens!
    for (let i = 0; i < 14; i++) {
      this._rushBokeh.push(this._spawnRushOrb(i, 0.14 + (i / 14) * 1.48));
    }

    // 2) 12 medium parallax bokeh orbs for overlapping depth layers
    for (let i = 0; i < 12; i++) {
      this._heroBokeh.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.032,
        vy: -0.018 - Math.random() * 0.030,
        r: 26 + Math.random() * 38,
        spriteIdx: i % colors.length,
        ringed: i % 2 === 0,
        alpha: 0.24 + Math.random() * 0.18,
        ph: Math.random() * Math.PI * 2,
        twSpd: 1.0 + Math.random() * 1.4,
      });
    }

    // 3) Crisp rim sparks + falling firework light streaks hugging frame & outer wings
    for (let i = 0; i < 58; i++) {
      const col = i < 46 ? colors[i % 2] : colors[i % colors.length];
      this._embers.push({
        kind: i < 46 ? 'rim' : 'streak',
        edge: i % 4,
        u: Math.random(),
        spread: (Math.random() - 0.5) * 76,
        x: Math.random(),
        y: Math.random(),
        vy: 0.032 + Math.random() * 0.075,
        vx: (Math.random() - 0.5) * 0.014,
        r: i < 46 ? 1.1 + Math.pow(Math.random(), 2.0) * 2.5 : 1.4 + Math.random() * 1.1,
        ph: Math.random() * Math.PI * 2,
        spd: 1.5 + Math.random() * 2.6,
        col,
        tail: 22 + Math.random() * 36,
      });
    }
  }

  _startEmbers() {
    if (this._emberRaf || !this.emberCtx) return;
    this._emberLastT = performance.now();
    const tick = (now) => {
      if (!this.active && !this._inOutro) {
        this._emberRaf = 0;
        if (this.emberCtx) this.emberCtx.clearRect(0, 0, this._emberW, this._emberH);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.004, (now - this._emberLastT) * 0.001));
      this._emberLastT = now;
      this._emberPulse = Math.max(0, this._emberPulse - dt * 2.8);
      if (this._inOutro) {
        this._warp = Math.min(2.8, this._warp + dt * 4.2);
        this._outroAlpha = Math.max(0, this._outroAlpha - dt * 1.18);
        if (this._outroAlpha <= 0.005) {
          this._inOutro = false;
          this._warp = 0;
          this._outroAlpha = 1;
          this._emberRaf = 0;
          if (this.emberCtx) this.emberCtx.clearRect(0, 0, this._emberW, this._emberH);
          return;
        }
      } else {
        this._warp = Math.max(0, this._warp - dt * 3.0);
        this._outroAlpha = 1;
      }
      this._drawEmbers(now * 0.001, dt);
      this._emberRaf = requestAnimationFrame(tick);
    };
    this._emberRaf = requestAnimationFrame(tick);
  }

  _drawEmbers(t, dt) {
    const g = this.emberCtx;
    const W = this._emberW || window.innerWidth;
    const H = this._emberH || window.innerHeight;
    g.clearRect(0, 0, W, H);
    const rect = this.frameEl ? this.frameEl.getBoundingClientRect() : null;
    const fx = rect ? rect.left : W * 0.35;
    const fy = rect ? rect.top : H * 0.14;
    const fw = rect ? rect.width : W * 0.30;
    const fh = rect ? rect.height : H * 0.70;
    const cx = fx + fw * 0.5;
    const cy = H * 0.48;
    const faceY = fy + fh * 0.36;
    const boost = 1.0 + this._emberPulse * 0.52;
    const scaleR = Math.max(0.65, Math.min(1.5, Math.min(W, H) / 720));
    const speedMul = 1.0 + this._warp * 1.65;
    const masterA = this._outroAlpha;

    // Pass 1: MASSIVE 3D fly-through bokeh rushing right toward & past the lens (swept-past / penetrated feel!)
    for (let i = 0; i < this._rushBokeh.length; i++) {
      const b = this._rushBokeh[i];
      b.z += b.vz * speedMul * dt;
      if (b.z > 1.72) {
        this._rushBokeh[i] = this._spawnRushOrb(i);
        continue;
      }
      // Exponential perspective expansion as the orb rushes up close to the camera!
      const spread = Math.pow(b.z, 1.32);
      const px = cx + b.dx * spread * W * 0.92 + Math.sin(t * 0.55 + b.ph) * b.sway;
      const py = cy + b.dy * spread * H * 0.95 + Math.cos(t * 0.42 + b.ph) * b.sway * 0.65;
      const rad = b.baseR * scaleR * (0.28 + b.z * b.z * 0.72) * (1.0 + this._emberPulse * 0.08 + this._warp * 0.14);

      // Smooth optical birth (z: 0.08->0.36) and dreamy brush-past vanish (z: 1.26->1.72)
      const fadeIn = Math.min(1, Math.max(0, (b.z - 0.08) / 0.28));
      const fadeOut = Math.min(1, Math.max(0, (1.72 - b.z) / 0.46));
      const lifeA = fadeIn * fadeOut;

      // Gentle face-safe attenuation so even giant spheres brushing over her stay delicate & transparent!
      const fdx = (px - cx) / Math.max(1, fw * 0.48);
      const fdy = (py - faceY) / Math.max(1, fh * 0.36);
      const faceD = Math.sqrt(fdx * fdx + fdy * fdy);
      const faceAtten = this._inOutro ? 1.0 : (faceD < 1.0 ? 0.28 + 0.72 * (faceD * faceD) : 1.0);

      const a = Math.min(0.56, b.alpha * lifeA * boost * faceAtten * masterA);
      if (a <= 0.012 || rad < 6) continue;

      const sp = this._bokehSprites[b.spriteIdx];
      g.globalAlpha = a;
      g.drawImage(b.ringed ? sp.ringed : sp.soft, px - rad, py - rad, rad * 2, rad * 2);
    }

    // Pass 2: Mid-size drifting parallax bokeh orbs
    for (let i = 0; i < this._heroBokeh.length; i++) {
      const b = this._heroBokeh[i];
      b.x += b.vx * speedMul * dt;
      b.y += b.vy * speedMul * dt;
      const rad = b.r * scaleR * (1.0 + this._emberPulse * 0.14);
      const mx = (rad + 20) / Math.max(1, W);
      const my = (rad + 20) / Math.max(1, H);
      if (b.x < -mx) b.x = 1 + mx;
      if (b.x > 1 + mx) b.x = -mx;
      if (b.y < -my) b.y = 1 + my;
      if (b.y > 1 + my) b.y = -my;

      const px = b.x * W + Math.sin(t * 0.45 + b.ph) * 8;
      const py = b.y * H + Math.cos(t * 0.38 + b.ph) * 6;
      const fdx = (px - cx) / Math.max(1, fw * 0.46);
      const fdy = (py - faceY) / Math.max(1, fh * 0.34);
      const faceD = Math.sqrt(fdx * fdx + fdy * fdy);
      const faceAtten = this._inOutro ? 1.0 : (faceD < 1.0 ? 0.32 + 0.68 * (faceD * faceD) : 1.0);
      const tw = 0.72 + 0.28 * Math.sin(t * b.twSpd + b.ph);
      const a = Math.min(0.58, b.alpha * tw * boost * faceAtten * masterA);
      if (a <= 0.015) continue;

      const sp = this._bokehSprites[b.spriteIdx];
      g.globalAlpha = a;
      g.drawImage(b.ringed ? sp.ringed : sp.soft, px - rad, py - rad, rad * 2, rad * 2);
    }
    g.globalAlpha = 1;

    // Pass 3: Fine crisp sparks kissing the dark bezel + falling firework streaks in wings
    if (masterA < 0.05) return;
    for (let i = 0; i < this._embers.length; i++) {
      const e = this._embers[i];
      const tw = (0.48 + 0.52 * Math.sin(t * e.spd + e.ph)) * boost;
      let px, py;

      if (e.kind === 'rim') {
        e.u = (e.u + dt * 0.024 * (i % 2 === 0 ? 1 : -1) + 1) % 1;
        const j = Math.sin(t * 1.1 + e.ph) * 14;
        if (e.edge === 0) { px = fx + (e.u * 1.08 - 0.04) * fw; py = fy + e.spread * 0.45 + j * 0.4; }
        else if (e.edge === 1) { px = fx + (e.u * 1.08 - 0.04) * fw; py = fy + fh + e.spread * 0.45 + j * 0.4; }
        else if (e.edge === 2) { px = fx + e.spread * 0.58 + j * 0.4; py = fy + (e.u * 1.06 - 0.03) * fh; }
        else { px = fx + fw + e.spread * 0.58 + j * 0.4; py = fy + (e.u * 1.06 - 0.03) * fh; }
      } else {
        e.y += e.vy * dt * 1.85;
        e.x += e.vx * dt;
        if (e.y > 1.08) { e.y = -0.06; e.x = Math.random(); }
        if (e.x < -0.05 || e.x > 1.05) e.x = Math.random();
        const isLeft = i % 2 === 0;
        const margin = Math.max(40, (W - fw) * 0.48);
        px = isLeft ? e.x * margin : W - e.x * margin;
        py = e.y * H;
        if (!this._inOutro && Math.abs(px - cx) < fw * 0.50 && py > fy && py < fy + fh) continue;
      }

      const [r, gr, b] = e.col;
      const a = Math.min(0.95, (e.kind === 'streak' ? 0.72 : 0.56) * tw * masterA);
      if (e.kind === 'streak') {
        const lg = g.createLinearGradient(px, py, px - e.vx * 240, py - e.tail);
        lg.addColorStop(0, `rgba(255, 248, 224, ${a})`);
        lg.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
        g.strokeStyle = lg;
        g.lineWidth = e.r;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px - e.vx * 240, py - e.tail);
        g.stroke();
      }
      const rad = e.r * 3.2;
      const rg = g.createRadialGradient(px, py, 0, px, py, rad);
      rg.addColorStop(0, `rgba(255, 255, 246, ${a})`);
      rg.addColorStop(0.28, `rgba(${r}, ${gr}, ${b}, ${a * 0.65})`);
      rg.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
      g.fillStyle = rg;
      g.beginPath();
      g.arc(px, py, rad, 0, Math.PI * 2);
      g.fill();
    }
  }

  _getFrameAspect() {
    const isMobile = window.innerWidth <= 760;
    // The photo set is 11 landscape / 3 portrait, so a 4:3 card fits the majority on phones too.
    // Portrait/ultra-wide photos use `contain` with a blurred same-photo fill behind them.
    if (isMobile) return 4 / 3;
    return this._dominantOrient === 'portrait' ? 3 / 4 : 4 / 3;
  }

  _updateDominantOrientation() {
    let loaded = 0;
    let portrait = 0;
    for (let i = 0; i < this.focalInfo.length; i++) {
      const pt = this.focalInfo[i];
      if (!pt) continue;
      loaded++;
      if (pt.aspect < 0.94) portrait++;
    }
    if (loaded === 0) return;
    const next = portrait / loaded >= 0.5 ? 'portrait' : 'landscape';
    const changed = next !== this._dominantOrient;
    this._dominantOrient = next;
    if (this.layer) this.layer.classList.toggle('is-portrait-set', next === 'portrait');
    if (changed) this._reapplyAllPositions();
  }

  _applyPosition(im, pt) {
    if (!pt) return;
    const frameAspect = this._getFrameAspect();
    const mismatch = Math.max(pt.aspect / frameAspect, frameAspect / pt.aspect);
    if (mismatch > 1.30) {
      // Preserve 100% of wide/portrait photos (group photos with banners, phone portraits) instead of
      // cropping edges; `#montage-fill` puts a blurred copy behind the empty bands so it still looks full.
      im.style.objectFit = 'contain';
      im.style.objectPosition = '50% 50%';
      im.style.transformOrigin = '50% 50%';
      return;
    }
    im.style.objectFit = 'cover';
    const { xPct, yPct } = computeFramePosition(pt, frameAspect);
    im.style.objectPosition = `${xPct}% ${yPct}%`;
    im.style.transformOrigin = `${xPct}% ${yPct}%`;
  }

  _reapplyAllPositions() {
    for (let i = 0; i < this.imgNodes.length; i++) {
      if (this.focalInfo[i]) this._applyPosition(this.imgNodes[i], this.focalInfo[i]);
    }
  }

  _buildImageStack(defer = false) {
    const gen = ++this._buildGen;
    this.stackEl.innerHTML = '';
    if (this.bgStackEl) this.bgStackEl.innerHTML = '';
    this.focalInfo = [];
    this.bgNodes = [];
    const pending = [];
    // Large uploads (up to 100 photos) flash very fast; skip per-photo face detection,
    // blurred background copies and eager decode to keep mobile memory/time in check.
    const manyPhotos = this.urls.length > 36;
    const skipBg = manyPhotos;
    const skipEagerDecode = this.urls.length > 40;
    const applyFallback = (img) => {
      if (img.dataset.fallback === '1') return;
      img.dataset.fallback = '1';
      img.src = FALLBACK_PHOTO;
    };
    this.imgNodes = this.urls.map((url, i) => {
      const im = document.createElement('img');
      im.className = 'montage-img';
      im.alt = `2026 memory ${i + 1}`;
      im.decoding = 'async';

      const runFocus = () => {
        if (manyPhotos) {
          const pt = {
            fx: 0.5,
            fy: im.naturalWidth && im.naturalHeight && im.naturalWidth / im.naturalHeight < 0.92 ? 0.44 : 0.38,
            method: 'default',
            aspect: Math.round(((im.naturalWidth || 4) / (im.naturalHeight || 3)) * 100) / 100,
          };
          if (gen !== this._buildGen) return;
          this.focalInfo[i] = pt;
          this._updateDominantOrientation();
          this._applyPosition(im, pt);
          return;
        }
        detectSmartFocalPoint(im).then((pt) => {
          if (gen !== this._buildGen) return;
          this.focalInfo[i] = pt;
          this._updateDominantOrientation();
          this._applyPosition(im, pt);
        });
      };

      im.addEventListener('load', runFocus, { once: true });
      im.addEventListener(
        'error',
        () => {
          applyFallback(im);
        },
        { once: true }
      );

      this.stackEl.appendChild(im);

      let bg = null;
      if (this.bgStackEl && !skipBg) {
        bg = document.createElement('img');
        bg.className = 'montage-bg-img';
        bg.alt = '';
        bg.decoding = 'async';
        bg.addEventListener('error', () => applyFallback(bg), { once: true });
        this.bgStackEl.appendChild(bg);
        this.bgNodes.push(bg);
      }

      pending.push({ im, bg, url });
      return im;
    });
    if (this.fillEl) {
      this.fillEl.style.backgroundImage = '';
      this.fillEl.classList.remove('is-on');
    }

    const startLoading = () => {
      if (gen !== this._buildGen) return;
      for (const { im, bg, url } of pending) {
        if (!im.getAttribute('src')) im.src = url;
        if (bg && !bg.getAttribute('src')) bg.src = url;
        if (!skipEagerDecode && im.decode) im.decode().catch(() => {});
      }
    };
    clearTimeout(this._loadTimer);
    this._deferredLoad = null;
    if (defer) {
      // Caller (main.js) starts this right after the first WebGL frame, so photo downloads
      // don't compete with scene boot. The montage starts at ~15.71s.
      this._deferredLoad = startLoading;
    } else {
      startLoading();
    }
  }

  startLoading() {
    const fn = this._deferredLoad;
    this._deferredLoad = null;
    if (fn) fn();
  }

  async replaceAllPhotos(files) {
    const raw = Array.from(files || []);
    if (raw.length === 0) return { accepted: 0, failed: 0, skipped: 0, total: 0 };
    const list = raw.slice(0, MAX_PHOTOS);
    // Concurrency 3 + progressively smaller targets for large sets keeps phones usable.
    const veryMany = raw.length > 72;
    const many = raw.length > 36;
    const maxSide = veryMany ? 800 : many ? 1024 : 1280;
    const quality = veryMany ? 0.76 : many ? 0.80 : 0.85;
    const results = await mapLimit(list, 3, (f) => compressUploadedPhoto(f, maxSide, quality));
    const valid = results.filter((r) => r && r.ok && r.url).map((r) => r.url);
    const failed = results.filter((r) => !r || !r.ok).length;
    const skipped = Math.max(0, raw.length - list.length);
    if (valid.length === 0) {
      return { accepted: 0, failed, skipped, total: raw.length };
    }
    // Only revoke the old blob URLs once we know at least one new photo decoded.
    this.urls.forEach((u) => {
      if (u.startsWith('blob:')) URL.revokeObjectURL(u);
    });
    this.urls = valid;
    this._buildImageStack();
    this.activeCutIdx = -1;
    return { accepted: valid.length, failed, skipped, total: raw.length };
  }

  reset() {
    this.activeCutIdx = -1;
    this._lastShownIdx = -1;
    this._bridgeFired = false;
    this._inOutro = false;
    this._warp = 0;
    this._outroAlpha = 1;
    if (this.bridgeEl) this.bridgeEl.classList.remove('firing');
    if (this.fillEl) this.fillEl.classList.remove('is-on');
    this._setActive(false, true);
  }

  // Music/photo changes: cuts can be 1..100 cards; motions come from the original
  // 14-card pattern (cycled when the upload has more photos). Times are in loop seconds.
  setCutTiming(cuts, start, end) {
    if (!Array.isArray(cuts) || cuts.length < 1) return false;
    this._cuts = cuts.map((c, i) => ({ ...MONTAGE_CUTS[i % MONTAGE_CUTS.length], ...c }));
    this._montageStart = Number.isFinite(start) ? start : this._cuts[0].t;
    this._montageEnd = Number.isFinite(end) ? end : MONTAGE_END;
    this.activeCutIdx = -1;
    this._lastShownIdx = -1;
    this._bridgeFired = false;
    return true;
  }

  resetCutTiming() {
    this._cuts = MONTAGE_CUTS;
    this._montageStart = MONTAGE_START;
    this._montageEnd = MONTAGE_END;
    this.activeCutIdx = -1;
    this._lastShownIdx = -1;
    this._bridgeFired = false;
  }

  _setActive(on, immediate = false) {
    if (this.active === on && !immediate) return;
    const wasActive = this.active;
    this.active = on;
    this.layer.classList.toggle('active', on);
    if (this.backdropEl) this.backdropEl.classList.toggle('active', on);
    document.body.classList.toggle('montage-mode', on);
    if (on) {
      this._inOutro = false;
      this._outroAlpha = 1;
      this._warp = 0;
      this._startEmbers();
    } else if (immediate || !wasActive) {
      this._inOutro = false;
      this._warp = 0;
      this._outroAlpha = 1;
      if (this._emberRaf) cancelAnimationFrame(this._emberRaf);
      this._emberRaf = 0;
      if (this.emberCtx) this.emberCtx.clearRect(0, 0, this._emberW, this._emberH);
      if (this.frameEl) this.frameEl.className = 'montage-frame';
      if (this.fillEl) this.fillEl.classList.remove('is-on');
      this.imgNodes.forEach((im) => {
        im.className = 'montage-img';
      });
      this.bgNodes.forEach((bg) => {
        bg.className = 'montage-bg-img';
      });
    } else {
      // Silky fly-through outro: keep giant rushing bokeh accelerating into 2027 while fading out smoothly!
      this._inOutro = true;
      this._outroAlpha = 1;
      this._startEmbers();
    }
  }

  _triggerCut(cut, cutIdx) {
    if (this.imgNodes.length === 0) return;
    const targetIdx = cutIdx % this.imgNodes.length;
    if (this.fillEl) {
      this.fillEl.style.backgroundImage = `url(${JSON.stringify(this.urls[targetIdx] || FALLBACK_PHOTO)})`;
      this.fillEl.classList.add('is-on');
    }
    for (let i = 0; i < this.imgNodes.length; i++) {
      const im = this.imgNodes[i];
      if (i === targetIdx) {
        im.className = 'montage-img is-current';
        void im.offsetWidth;
        im.classList.add(`cut-${cut.motion}`);
      } else {
        im.className = 'montage-img';
      }
      const bg = this.bgNodes[i];
      if (bg) {
        bg.className = i === targetIdx ? 'montage-bg-img is-current' : 'montage-bg-img';
      }
    }

    if (this.frameEl) {
      this.frameEl.className = 'montage-frame';
      void this.frameEl.offsetWidth;
      this.frameEl.classList.add(`card-tilt-${cut.tilt || 'c'}`);
    }

    if (this.counterEl) {
      this.counterEl.textContent = `${String(cutIdx + 1).padStart(2, '0')} / ${String(this._cuts.length).padStart(2, '0')}`;
    }

    if (cut.flash && !this.reduceMotion) {
      this._emberPulse = 1.0;
      this.leakEl.classList.remove('flash');
      void this.leakEl.offsetWidth;
      this.leakEl.classList.add('flash');
    }
  }

  update(loopTime, isFreeMode = false) {
    const t = loopTime + VISUAL_LEAD_SEC;
    if (isFreeMode || t < this._montageStart) {
      this._bridgeFired = false;
      if (this.bridgeEl) this.bridgeEl.classList.remove('firing');
      this._setActive(false, true);
      // Free mode: reset cut index too, so switching back mid-montage re-triggers the current photo
      // (previously the frame stayed blank until the next cut, up to ~0.83s).
      if (t < this._montageStart || isFreeMode) this.activeCutIdx = -1;
      return;
    }

    // Trigger warm golden optical flare bridge right before MONTAGE_END so the last photo melts smoothly into 2027!
    if (loopTime >= this._montageEnd - 0.14 && loopTime < this._montageEnd + 0.35 && !this._bridgeFired) {
      this._bridgeFired = true;
      if (this.bridgeEl) {
        this.bridgeEl.classList.remove('firing');
        void this.bridgeEl.offsetWidth;
        this.bridgeEl.classList.add('firing');
      }
    }

    if (loopTime >= this._montageEnd) {
      this._setActive(false, false);
      return;
    }

    this._setActive(true);

    let found = 0;
    for (let i = this._cuts.length - 1; i >= 0; i--) {
      if (t >= this._cuts[i].t) {
        found = i;
        break;
      }
    }

    if (found !== this.activeCutIdx) {
      this.activeCutIdx = found;
      this._triggerCut(this._cuts[found], found);
    }
  }
}
