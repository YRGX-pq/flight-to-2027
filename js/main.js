// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027)
// Author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Repo: https://github.com/cccwinp/flight-to-2027
// Non-commercial use only. Keep author attribution & LICENSE notice intact.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { PhotorealPyroEngine } from './pyroEngine.js';
import { NightSkyHorizon } from './skyHorizon.js';
import { FPVDroneDirector } from './fpvFlight.js';
import { CinemaPhotoMontage, MONTAGE_CUTS, MONTAGE_END } from './photoMontage.js';
import { MusicBeatEngine } from './audio.js';
import { HandGestureController } from './gestures.js';
import { CONFIG } from './config.js';
import { MeteorShower } from './meteorShower.js';
import { analyzeBeatGrid, buildPhotoCutPlan } from './beatSync.js';

function isInteractiveTarget(target) {
  return !!(target && target.closest && target.closest('button, a, input, textarea, select, [contenteditable], [role="button"]'));
}

function showBootOverlay({ text, detail = '', failed = false, showReload = false }) {
  const el = document.getElementById('boot-overlay');
  if (!el) return;
  el.hidden = false;
  el.classList.remove('boot-hide');
  el.classList.toggle('boot-failed', failed);
  const t = document.getElementById('boot-text');
  const d = document.getElementById('boot-detail');
  const r = document.getElementById('boot-reload');
  if (t) t.textContent = text;
  if (d) d.textContent = detail;
  if (r) r.hidden = !showReload;
}

function hideBootOverlay() {
  window.__FPV_READY__ = true;
  clearTimeout(window.__FPV_BOOT_TIMER__);
  const el = document.getElementById('boot-overlay');
  if (!el) return;
  el.classList.add('boot-hide');
  setTimeout(() => {
    el.hidden = true;
  }, 650);
}

function showFatalError(text, detail = '') {
  window.__FPV_READY__ = true;
  clearTimeout(window.__FPV_BOOT_TIMER__);
  document.body.classList.add('boot-failed');
  showBootOverlay({ text, detail, failed: true, showReload: true });
}

function hasWebGL2() {
  try {
    return !!(window.WebGL2RenderingContext && document.createElement('canvas').getContext('webgl2'));
  } catch (_) {
    return false;
  }
}

const SUBTITLES = [
  { t: 0.0, cn: '跨年的烟火', en: "New Year's fireworks" },
  { t: 4.2, cn: '绽放天空', en: 'Blooming in the sky' },
  { t: 8.0, cn: '我想起我们 最快乐时的笑容', en: 'I think of us, the smile of the happiest moment' },
  { t: 15.7, cn: '我曾经走过多遥远的路', en: 'What a long way to go' },
  { t: 19.5, cn: '跨越过多少海洋去看你', en: 'How many oceans have I crossed to see you?' },
  { t: 22.3, cn: '孤单的黑夜途中', en: 'On the way to the lonely night' },
  { t: 25.2, cn: '2027 · 只要想着你 我就不会惶恐', en: "2027 · Just think of you, I won't panic" },
];

class FPVFireworksApp {
  constructor() {
    this.stage = document.getElementById('stage');
    this.isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
    this.elapsed = 0;
    this.spaceHeld = false;
    this.shiftHeld = false;
    this.lastSubIdx = -1;
    this.particleScale = 1.0;
    this._wandRay = new THREE.Raycaster();
    this._wandNdc = new THREE.Vector2();
    this._wandPos = new THREE.Vector3();
    this._wandVel = new THREE.Vector3();
    this._wandSpPos = new THREE.Vector3();
    this._wandInward = new THREE.Vector3();
    this._wandPrev = null;
    this._wasPointing = false;
    this._avgFrameMs = 16.7;
    this._reflectInterval = this.isMobile ? 3 : 2;
    this._perfTier = 1; // 1 = FULL CINEMA | 2 = Balanced (auto on <34fps) | 3 = Smooth Rescue (auto on <22fps / software GPU)
    this._lowFpsSec = 0;
    this._highFpsSec = 0;
    this._reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this._booted = false;
    this._blessingModalOpen = false;
    this._recording = false;
    this._recordTimer = 0;
    this._recordLeft = 0;
    this._blessingText = '';
    this._meteorOn = true;
    this._musicModalOpen = false;
    this._musicBusy = false;
    this._musicRequestSeq = 0;
    this._tracks = (CONFIG.music && Array.isArray(CONFIG.music.tracks)) ? CONFIG.music.tracks.slice() : [];
    this._currentTrack = this._loadTrackPref();
    this._currentTrackId = this._currentTrack ? this._currentTrack.id : '';
    this._customTrackUrl = null;
    this._customTrackName = '';
    this._customPlan = null;
    this._customAnalysis = null;
    this._photoPlan = null;
    this._musicErrorShown = false;
    this._dragging = false;
    this._dragMoved = 0;
    this._lastX = 0;
    this._lastY = 0;
    document.body.classList.toggle('reduce-motion', this._reduceMotion);
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mqReduce.addEventListener) {
      mqReduce.addEventListener('change', (e) => {
        this._reduceMotion = e.matches;
        document.body.classList.toggle('reduce-motion', e.matches);
        if (this.director) this.director.reduceMotion = e.matches;
        if (this.montage) this.montage.reduceMotion = e.matches;
        if (this.meteors) this.meteors.setReduceMotion(e.matches);
      });
    }

    this._initRenderer();
    this._initScene();
    this._initUI();
    this._initInputs();
    this._exposeDebug();

    this.director.seedOpeningVolley();

    this._clock = new THREE.Clock();
    this._animate();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // EffectComposer renders offscreen; disabling default MSAA saves VRAM & boosts FPS!
      powerPreference: 'high-performance',
    });
    const maxDpr = this._computeSafeDpr();
    this._curDpr = maxDpr;
    this.renderer.setPixelRatio(maxDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.stage.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      showBootOverlay({
        text: '画面暂时中断，正在尝试恢复…',
        detail: '如果持续黑屏，请点击“刷新页面”或按 F5 重试。',
        showReload: true,
      });
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      if (!document.body.classList.contains('boot-failed')) hideBootOverlay();
    });

    // Detect pure software WebGL renderers (SwiftShader/llvmpipe) & integrated GPUs (Intel Iris Xe / UHD / Vega)
    this._gpuName = 'unknown';
    this._isIntegratedGpu = this.isMobile;
    try {
      const gl = this.renderer.getContext();
      const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) this._gpuName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'unknown');
      if (/intel|uhd|iris|hd graphics|vega|swiftshader|llvmpipe|mesa/i.test(this._gpuName)) {
        this._isIntegratedGpu = true;
      }
      if (/swiftshader|llvmpipe|software/i.test(this._gpuName)) {
        this._perfTier = 3;
        document.body.classList.add('perf-tier-3');
      }
    } catch {}
    this._curDpr = this._computeSafeDpr();
    this.renderer.setPixelRatio(this._curDpr);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010207);

    this.camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.4, 3400);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Keep crisp full-DPR scene buffer; run soft Gaussian bloom consistently at CSS viewport resolution
    // (fixes 2.25× oversized initial bloom pass on 1.5x HiDPI Chrome — identical silky glow, ZERO blocky mips!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,
      0.72,
      0.60
    );
    // Wide silky knee (`0.32`) removes hard luminosity cutoff flicker.
    if (this.bloomPass.highPassUniforms && this.bloomPass.highPassUniforms.smoothWidth) {
      this.bloomPass.highPassUniforms.smoothWidth.value = 0.32;
    }
    // Fix Three.js UnrealBloomPass's truncated box-like blur kernel: default sigma = kernelRadius
    // leaves 0.80 weight at the kernel edge (±2 half-res texels = visible 10-14px square halos on
    // isolated fading embers!). Replace with true tapering Gaussian weights (< 0.045 at edge ->
    // < 0.2% corner energy) so every bloom halo is perfectly circular & silky at all brightness levels.
    const bloomKernelRadii = [3, 5, 7, 9, 11];
    this.bloomPass.separableBlurMaterials.forEach((mat, idx) => {
      const k = bloomKernelRadii[idx] || 5;
      const sigma = Math.max(0.85, (k - 0.5) * 0.36);
      const coeffs = [];
      for (let i = 0; i < k; i++) {
        const g = Math.exp((-0.5 * i * i) / (sigma * sigma));
        const taper = Math.cos((i / k) * Math.PI * 0.5);
        coeffs.push(g * taper);
      }
      mat.uniforms.gaussianCoefficients.value = coeffs;
    });
    this.composer.addPass(this.bloomPass);
    this.bloomPass.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new OutputPass());
  }

  // Universal pixel-budget DPR cap: keeps 720p/1080p razor sharp while protecting 2K/4K/HiDPI Chrome & iGPUs
  // from rendering 4M–8M pixels per frame!
  // Full-quality default DPR (`1.5` desktop / `1.25` mobile); only eases down silently when a real device drops FPS!
  _computeSafeDpr() {
    const native = window.devicePixelRatio || 1;
    const hardCap = this.isMobile ? 1.25 : 1.5;
    if (this._perfTier === 3) return Math.min(native, this.isMobile ? 0.85 : 0.90);
    if (this._perfTier === 2) return Math.min(native, this.isMobile ? 1.0 : 1.1);
    return Math.min(native, hardCap);
  }

  _applyPerfTier(tier) {
    if (this._perfTier === tier) return;
    this._perfTier = tier;
    document.body.classList.toggle('perf-tier-2', tier === 2);
    document.body.classList.toggle('perf-tier-3', tier === 3);
    if (this.renderer && this.composer && this.bloomPass) {
      this._curDpr = this._computeSafeDpr();
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setPixelRatio(this._curDpr);
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
    }
    if (this.horizon) {
      this.horizon.uniforms.uPixelRatio.value = this._curDpr;
    }
    if (this.pyro && this.pyro.sparkMat) {
      this.pyro.sparkMat.uniforms.uPixelRatio.value = this._curDpr;
      if (this.pyro.wandMat) this.pyro.wandMat.uniforms.uPixelRatio.value = this._curDpr;
    }
  }

  _initScene() {
    this.music = new MusicBeatEngine(
      this._currentTrack ? this._currentTrack.src : './assets/bgm.mp3',
      (err) => this._onMusicError(err)
    );
    this.horizon = new NightSkyHorizon(this.scene, this.isMobile, this.renderer, !this._isIntegratedGpu);

    this.pyro = new PhotorealPyroEngine(
      this.scene,
      (pos, scale, type) => {
        if (!this.montage || !this.montage.active) {
          const dx = pos.x - this.camera.position.x;
          const pan = THREE.MathUtils.clamp(dx / 85, -0.85, 0.85);
          this.music.playFireworkBoom(scale, pan, type);
        }
        const dist = pos.distanceTo(this.camera.position);
        if (!this.montage || !this.montage.active) {
          if (dist < 145 || type === 'shakuCrackle') {
            const proximity = type === 'shakuCrackle' ? 1.0 : 1 - dist / 145;
            if (!this._reduceMotion) {
              this.director.addShake(proximity * (type === 'flyThroughCrown' || type === 'shakuCrackle' ? 0.78 : 0.42));
            }
          }
        }
      },
      (pos, col, intensity) => this.horizon.setFlash(pos, col, intensity),
      (pos, isHero) => {
        if (!this.montage || !this.montage.active) {
          const dx = pos.x - this.camera.position.x;
          const pan = THREE.MathUtils.clamp(dx / 85, -0.85, 0.85);
          this.music.playRocketLaunch(pan, isHero);
        }
      },
      this.isMobile
    );

    this.montage = new CinemaPhotoMontage();
    this.montage.reduceMotion = this._reduceMotion;
    this._applyPhotoCutTiming();
    this.meteors = new MeteorShower(
      document.getElementById('meteor-shower'),
      CONFIG.meteors,
      this._reduceMotion,
      this.isMobile
    );

    this.director = new FPVDroneDirector(this.camera, this.pyro, (strength) => {
      if (this._reduceMotion) return;
      if (this.el && this.el.beatPulse) {
        this.el.beatPulse.style.opacity = String(Math.min(0.36, 0.20 * strength));
        clearTimeout(this._beatFlashTimer);
        this._beatFlashTimer = setTimeout(() => {
          this.el.beatPulse.style.opacity = '0';
        }, 120);
      }
    });
    this.director.reduceMotion = this._reduceMotion;
    this.director.jumpTo(0);

    this.gestures = new HandGestureController({
      videoEl: document.getElementById('gesture-video'),
      canvasEl: document.getElementById('gesture-canvas'),
      preferCpuWorker: () => this._isIntegratedGpu,
      onStatus: (msg, level) => this._showStatus(msg, level),
      onActiveChange: (on) => this._syncGestureUI(on),
      onGestureEvent: async (type, coords) => {
        await this._tryStartMusic(true);
        // Gesture inference is paused during the photo montage; ignore any queued event too.
        if (this.montage && this.montage.active) return;
        if (type === 'pinch') {
          this.director.fireRapidBurst(coords.x, coords.y);
          this._showStatus('捏合连射');
        } else if (type === 'fistRelease') {
          this.director.fireWaterfrontWave();
          this._showStatus('跨海齐射');
        }
      },
    });
  }

  _initUI() {
    this.el = {
      subCn: document.getElementById('sub-cn'),
      subEn: document.getElementById('sub-en'),
      beatPulse: document.getElementById('beat-pulse'),
      musicPrompt: document.getElementById('music-prompt'),
      btnMode: document.getElementById('btn-mode'),
      btnSalvo: document.getElementById('btn-salvo'),
      btn2027: document.getElementById('btn-2027'),
      btnPhotos: document.getElementById('btn-photos'),
      btnMusic: document.getElementById('btn-music'),
      inpPhotos: document.getElementById('inp-photos'),
      btnGesture: document.getElementById('btn-gesture'),
      btnMute: document.getElementById('btn-mute'),
      btnPure: document.getElementById('btn-pure'),
      btnPipPure: document.getElementById('btn-pip-pure'),
      btnRestore: document.getElementById('hud-restore'),
      btnBlessing: document.getElementById('btn-blessing'),
      btnMeteor: document.getElementById('btn-meteor'),
      btnRecord: document.getElementById('btn-record'),
      musicModal: document.getElementById('music-modal'),
      musicOptions: document.getElementById('music-options'),
      btnMusicCustom: document.getElementById('btn-music-custom'),
      inpMusic: document.getElementById('inp-music'),
      musicCustomStatus: document.getElementById('music-custom-status'),
      musicClose: document.getElementById('music-close'),
      blessingDisplay: document.getElementById('blessing-display'),
      blessingModal: document.getElementById('blessing-modal'),
      blessingInput: document.getElementById('blessing-input'),
      blessingCount: document.getElementById('blessing-count'),
      blessingSave: document.getElementById('blessing-save'),
      blessingCancel: document.getElementById('blessing-cancel'),
      blessingReset: document.getElementById('blessing-reset'),
      recordOverlay: document.getElementById('record-overlay'),
      recordCount: document.getElementById('record-count'),
      recordCancel: document.getElementById('record-cancel'),
      recordHint: document.getElementById('record-hint'),
      gesturePip: document.getElementById('gesture-pip'),
      gestureBadge: document.getElementById('gesture-badge'),
      statusToast: document.getElementById('status-toast'),
    };

    this.el.musicPrompt.addEventListener('click', (e) => {
      e.stopPropagation();
      this._tryStartMusic(true);
    });

    this.el.btnMode.addEventListener('click', () => {
      const next = this.director.mode === 'auto' ? 'free' : 'auto';
      this.director.setMode(next);
      this.el.btnMode.classList.toggle('active', next === 'free');
      this.el.btnMode.setAttribute('aria-pressed', String(next === 'free'));
      this.el.btnMode.textContent = next === 'free' ? '自由飞' : '巡航';
      this._showStatus(next === 'free' ? '已切到自由飞' : '已切回巡航');
    });

    this.el.btnSalvo.addEventListener('click', async () => {
      await this._tryStartMusic(true);
      this.director.fireWaterfrontWave();
      this._showStatus('跨海齐射');
    });

    this.el.btn2027.addEventListener('click', async () => {
      await this._tryStartMusic(true);
      this.director.launch2027Climax(0.86, true);
      this._showStatus('2027');
    });

    this.el.btnPhotos.addEventListener('click', () => this.el.inpPhotos.click());
    this.el.inpPhotos.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = ''; // allow re-selecting the same files later
      if (files.length === 0) return;
      if (files.length > 14) this._showStatus(`正在处理 ${Math.min(files.length, CONFIG.maxPhotos)} 张照片…`, 'info');
      const res = await this.montage.replaceAllPhotos(files);
      if (res.accepted > 0) {
        const plan = this._applyPhotoCutTiming();
        let msg = `已加载 ${res.accepted} 张照片`;
        if (res.failed) msg += ` · ${res.failed} 张无法解码`;
        if (res.skipped) msg += ` · 最多 ${CONFIG.maxPhotos} 张，忽略 ${res.skipped} 张`;
        if (this._currentTrackId === 'custom') {
          msg += plan && !plan.fallback ? ' · 切点已按节拍对齐' : ' · 切点按内置节拍排列';
        } else if (res.accepted !== 14) {
          msg += ' · 切点按节拍重排';
        }
        this._showStatus(msg, res.failed || res.skipped ? 'warn' : 'info');
      } else {
        this._showStatus('照片无法解码 · 请换用 JPG / PNG / WebP 后重试', 'warn');
      }
    });

    if (this.el.btnMusic) {
      this.el.btnMusic.addEventListener('click', () => this._openMusicModal());
    }
    if (this.el.btnMusicCustom) {
      this.el.btnMusicCustom.addEventListener('click', () => {
        if (!this._musicBusy && this.el.inpMusic) this.el.inpMusic.click();
      });
    }
    if (this.el.inpMusic) {
      this.el.inpMusic.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (file) this._handleCustomMusicFile(file);
      });
    }
    if (this.el.musicClose) {
      this.el.musicClose.addEventListener('click', () => this._closeMusicModal());
    }
    if (this.el.musicModal) {
      this.el.musicModal.addEventListener('click', (e) => {
        if (e.target === this.el.musicModal) this._closeMusicModal();
      });
    }

    this.el.btnGesture.addEventListener('click', async () => {
      if (this.gestures.loading) {
        this._showStatus('手势引擎正在启动，请稍候…', 'info');
        return;
      }
      this._tryStartMusic(true);
      this.el.btnGesture.setAttribute('aria-busy', 'true');
      const ok = await this.gestures.toggle();
      this.el.btnGesture.removeAttribute('aria-busy');
      this._syncGestureUI(ok);
    });

    this.el.btnMute.addEventListener('click', async () => {
      if (!this.music.isPlaying) {
        await this._tryStartMusic(true);
        return;
      }
      this.music.setMuted(!this.music.muted);
      this._syncMuteUI();
    });

    this.el.btnPure.addEventListener('click', () => this._togglePureMode());
    this.el.btnRestore.addEventListener('click', () => this._setPureMode(false));

    if (this.el.btnPipPure) {
      this.el.btnPipPure.addEventListener('click', () => {
        if (!document.body.classList.contains('gesture-active')) return;
        const on = document.body.classList.toggle('pure-pip-on');
        this.el.btnPipPure.classList.toggle('active', on);
        this.el.btnPipPure.setAttribute('aria-pressed', String(on));
      });
    }

    if (this.el.btnBlessing) {
      this.el.btnBlessing.addEventListener('click', () => this._openBlessingModal());
    }
    if (this.el.btnMeteor) {
      this.el.btnMeteor.addEventListener('click', () => this._toggleMeteor());
    }
    if (this.el.btnRecord) {
      this.el.btnRecord.addEventListener('click', () => this._startRecordingMode());
    }
    if (this.el.blessingInput) {
      this.el.blessingInput.addEventListener('input', () => this._updateBlessingCount());
      this.el.blessingInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          this._closeBlessingModal();
        }
      });
    }
    if (this.el.blessingSave) {
      this.el.blessingSave.addEventListener('click', () => this._saveBlessing());
    }
    if (this.el.blessingCancel) {
      this.el.blessingCancel.addEventListener('click', () => this._closeBlessingModal());
    }
    if (this.el.blessingReset) {
      this.el.blessingReset.addEventListener('click', () => this._resetBlessing());
    }
    if (this.el.blessingModal) {
      this.el.blessingModal.addEventListener('click', (e) => {
        if (e.target === this.el.blessingModal) this._closeBlessingModal();
      });
    }
    if (this.el.recordCancel) {
      this.el.recordCancel.addEventListener('click', () => this._cancelRecordingMode());
    }

    this._musicCustomHint = this.el.musicCustomStatus ? this.el.musicCustomStatus.textContent : '';
    this._buildMusicOptions();
    this._updateMusicTrackUI();
    this._loadBlessing();
    this._syncMuteUI();
    this._setMeteorEnabled(this._loadMeteorPref(), false);
    this._setPureMode(false);
  }

  _loadMeteorPref() {
    let on = CONFIG.meteors ? CONFIG.meteors.enabled !== false : true;
    try {
      const saved = window.localStorage.getItem(
        (CONFIG.meteors && CONFIG.meteors.storageKey) || 'flight-to-2027:meteors'
      );
      if (saved === '0') on = false;
      else if (saved === '1') on = CONFIG.meteors ? CONFIG.meteors.enabled !== false : true;
    } catch (_) {}
    return on;
  }

  _setMeteorEnabled(on, showToast = false) {
    this._meteorOn = !!on;
    if (this.meteors) this.meteors.setEnabled(this._meteorOn);
    if (this.el && this.el.btnMeteor) {
      this.el.btnMeteor.classList.toggle('active', this._meteorOn);
      this.el.btnMeteor.setAttribute('aria-pressed', String(this._meteorOn));
    }
    try {
      window.localStorage.setItem(
        (CONFIG.meteors && CONFIG.meteors.storageKey) || 'flight-to-2027:meteors',
        this._meteorOn ? '1' : '0'
      );
    } catch (_) {}
    if (showToast) this._showStatus(this._meteorOn ? '流星雨已开启' : '流星雨已关闭');
  }

  _toggleMeteor() {
    this._setMeteorEnabled(!this._meteorOn, true);
  }

  // -------------------------------------------------------------------------
  // 换音乐：内置 125.85 BPM 曲目 + 自定义上传（自动检测节拍并对齐照片切点）
  // -------------------------------------------------------------------------
  _loadTrackPref() {
    let id = null;
    try {
      id = window.localStorage.getItem(
        (CONFIG.music && CONFIG.music.storageKey) || 'flight-to-2027:track'
      );
    } catch (_) {}
    const found = this._tracks.find((t) => t.id === id);
    return found || this._tracks[0] || {
      id: 'original',
      name: '原版 · 跨年烟火',
      src: './assets/bgm.mp3',
      bpm: 125.85,
      duration: 30.025,
    };
  }

  _buildMusicOptions() {
    if (!this.el.musicOptions) return;
    this.el.musicOptions.textContent = '';
    this._trackButtons = new Map();
    for (const t of this._tracks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'track-option';
      btn.dataset.trackId = t.id;
      btn.setAttribute('aria-pressed', 'false');
      const head = document.createElement('span');
      head.className = 'track-option-head';
      const name = document.createElement('span');
      name.className = 'track-option-name';
      name.textContent = t.name;
      const tag = document.createElement('span');
      tag.className = 'track-option-tag';
      tag.textContent = t.tag || '内置';
      head.append(name, tag);
      const desc = document.createElement('span');
      desc.className = 'track-option-desc';
      desc.textContent = t.desc || '';
      const meta = document.createElement('span');
      meta.className = 'track-option-meta';
      meta.textContent = `${Number(t.bpm).toFixed(2)} BPM · ${(Math.round(Number(t.duration) * 10) / 10).toFixed(1)}s`;
      btn.append(head, desc, meta);
      btn.addEventListener('click', () => {
        if (!this._musicBusy) this._selectTrackById(t.id);
      });
      this.el.musicOptions.appendChild(btn);
      this._trackButtons.set(t.id, btn);
    }
  }

  _updateMusicTrackUI() {
    if (this._trackButtons) {
      for (const [id, btn] of this._trackButtons) {
        const on = !this._customTrackUrl && this._currentTrackId === id;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
        btn.disabled = this._musicBusy;
      }
    }
    if (this.el && this.el.btnMusicCustom) {
      const isCustom = this._currentTrackId === 'custom' && !!this._customTrackUrl;
      this.el.btnMusicCustom.classList.toggle('active', isCustom);
      this.el.btnMusicCustom.setAttribute('aria-pressed', String(isCustom));
      this.el.btnMusicCustom.textContent = isCustom
        ? `已选：${this._customTrackName || '自定义音乐'}（点击更换）`
        : '选择本地音频…';
      this.el.btnMusicCustom.disabled = this._musicBusy;
      this.el.btnMusicCustom.setAttribute('aria-busy', String(this._musicBusy));
    }
    if (this.el && this.el.btnMusic) {
      const cur = this._currentTrackId === 'custom'
        ? (this._customTrackName || '自定义音乐')
        : (this._currentTrack ? this._currentTrack.name : '原版');
      this.el.btnMusic.title = `更换音乐 (N) · 当前：${cur}`;
    }
  }

  _setMusicCustomStatus(msg, kind = '') {
    const el = this.el && this.el.musicCustomStatus;
    if (!el) return;
    el.textContent = msg || this._musicCustomHint || '';
    el.classList.toggle('busy', kind === 'busy');
    el.classList.toggle('error', kind === 'error');
  }

  _openMusicModal() {
    if (!this.el.musicModal || this._musicModalOpen) return;
    if (this._recording || this._musicBusy) return;
    if (this._blessingModalOpen) this._closeBlessingModal(false);
    this._clearHeldKeys?.();
    this._musicRequestSeq++;
    this._musicModalOpen = true;
    this._setMusicCustomStatus('');
    this.el.musicModal.hidden = false;
    this._updateMusicTrackUI();
    this._syncInteractiveState();
    setTimeout(() => {
      try {
        const focusEl = (this._currentTrackId === 'custom' && this.el.btnMusicCustom)
          ? this.el.btnMusicCustom
          : (this._trackButtons && this._trackButtons.get(this._currentTrackId)) || this.el.btnMusicCustom || this.el.musicClose;
        if (focusEl) focusEl.focus({ preventScroll: true });
      } catch (_) {}
    }, 30);
  }

  _closeMusicModal(focusBack = true) {
    if (!this.el.musicModal || !this._musicModalOpen) return;
    this._musicModalOpen = false;
    this._musicRequestSeq++;
    this.el.musicModal.hidden = true;
    this._syncInteractiveState();
    if (focusBack && this.el.btnMusic && !document.body.classList.contains('pure-mode')) {
      try { this.el.btnMusic.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  async _selectTrackById(id) {
    if (this._musicBusy) return;
    const track = this._tracks.find((t) => t.id === id);
    if (!track) return;
    if (this._currentTrackId === id && !this._customTrackUrl) {
      this._closeMusicModal();
      return;
    }
    await this._applyTrack(track);
  }

  _applyPhotoCutTiming() {
    if (!this.montage) return null;
    const count = this.montage.imgNodes.length || this.montage.urls.length || 14;
    const isCustom = this._currentTrackId === 'custom';
    const plan = buildPhotoCutPlan(
      count,
      isCustom ? this._customAnalysis : null,
      MONTAGE_CUTS,
      MONTAGE_END
    );
    // Custom track with no usable beat analysis: label the fallback explicitly.
    if (isCustom && !this._customAnalysis) plan.fallback = true;
    this._photoPlan = plan;
    this._customPlan = isCustom ? plan : null;
    if (plan && Array.isArray(plan.cuts) && plan.cuts.length) {
      this.montage.setCutTiming(plan.cuts, plan.start, plan.end);
    }
    return plan;
  }

  async _applyTrack(track, opts = {}) {
    if (!track) return null;
    const custom = !!opts.custom;
    const analysis = opts.analysis || null;
    const duration = opts.duration || 0;
    this._musicBusy = true;
    this._updateMusicTrackUI();
    let loop = true;
    let loopEnd = null;
    if (custom && duration > 30.06) {
      // Full songs are looped at the show's 30.025s boundary; near-30s clips use
      // the native loop (within a few ms of the visual loop).
      loop = false;
      loopEnd = 30.025;
    }
    let ok = false;
    try {
      ok = await this.music.setSource(track.src, { loop, loopEnd });
    } catch (_) {
      ok = false;
    }
    if (!ok) {
      this._musicBusy = false;
      this._updateMusicTrackUI();
      this._setMusicCustomStatus('音乐加载失败，请检查音频文件或换一首', 'error');
      this._showStatus('音乐加载失败 · 请重试或换一首', 'warn');
      return null;
    }
    const prevUrl = this._customTrackUrl;
    if (custom) {
      this._customTrackUrl = track.src;
      this._customTrackName = opts.name || track.name || '自定义音乐';
      this._customAnalysis = analysis;
      this._customPlan = null;
      this._currentTrack = track;
      this._currentTrackId = 'custom';
    } else {
      this._customTrackUrl = null;
      this._customTrackName = '';
      this._customAnalysis = null;
      this._customPlan = null;
      this._currentTrack = track;
      this._currentTrackId = track.id;
      try {
        window.localStorage.setItem(
          (CONFIG.music && CONFIG.music.storageKey) || 'flight-to-2027:track',
          track.id
        );
      } catch (_) {}
    }
    if (prevUrl && prevUrl !== track.src) {
      try { URL.revokeObjectURL(prevUrl); } catch (_) {}
    }
    this.director.jumpTo(0);
    this.montage.reset();
    this._applyPhotoCutTiming();
    try { this.music.seek(0); } catch (_) {}
    this._musicBusy = false;
    this._updateMusicTrackUI();
    this._syncMuteUI();
    this._closeMusicModal(false);
    await this._tryStartMusic(true);
    const photoCount = this.montage.urls.length || 14;
    const msg = custom
      ? (this._customPlan && !this._customPlan.fallback
          ? `已换歌：${this._customTrackName} · 检测 ${this._customPlan.bpm} BPM · ${photoCount} 张照片切点已对齐`
          : `已换歌：${this._customTrackName} · 节拍检测置信度低，${photoCount} 张照片按内置节拍排列`)
      : `已换歌：${track.name}${track.bpm ? ` · ${track.bpm} BPM` : ''}${photoCount !== 14 ? ` · ${photoCount} 张照片按节拍重排` : ''}`;
    this._showStatus(msg);
    return { track, custom, plan: this._customPlan };
  }

  async _handleCustomMusicFile(file) {
    if (!file || this._musicBusy) return;
    const cfg = (CONFIG.music && CONFIG.music.custom) || {};
    const maxMB = cfg.maxFileMB || 25;
    const minDur = cfg.minDuration || 30;
    if (file.size > maxMB * 1024 * 1024) {
      this._setMusicCustomStatus(`文件过大（${(file.size / 1048576).toFixed(1)} MB），上限 ${maxMB} MB`, 'error');
      return;
    }
    this._musicBusy = true;
    this._musicRequestSeq++;
    const reqId = this._musicRequestSeq;
    this._updateMusicTrackUI();
    this._setMusicCustomStatus('正在读取并分析节拍…', 'busy');
    let ctx = null;
    let url = null;
    try {
      const ab = await file.arrayBuffer();
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('浏览器不支持 Web Audio');
      ctx = new AC();
      const audioBuffer = await new Promise((resolve, reject) => {
        let done = false;
        const ok = (b) => { if (!done) { done = true; resolve(b); } };
        const bad = (e) => { if (!done) { done = true; reject(e || new Error('解码失败')); } };
        try {
          const p = ctx.decodeAudioData(ab, ok, bad);
          if (p && p.then) p.then(ok, bad);
        } catch (e) {
          bad(e);
        }
      });
      if (!audioBuffer || !(audioBuffer.duration > 1)) throw new Error('无法解码音频');
      if (audioBuffer.duration < minDur) {
        throw new Error(`音频太短（${audioBuffer.duration.toFixed(1)} 秒），至少需要 ${minDur} 秒`);
      }
      let analysis = null;
      try { analysis = analyzeBeatGrid(audioBuffer); } catch (_) {}
      if (!this._musicModalOpen || reqId !== this._musicRequestSeq) {
        this._musicBusy = false;
        this._updateMusicTrackUI();
        return;
      }
      url = URL.createObjectURL(file);
      const name = (file.name || '自定义音乐').replace(/\.[^.]+$/, '') || '自定义音乐';
      const track = {
        id: 'custom',
        name,
        src: url,
        custom: true,
        duration: audioBuffer.duration,
        bpm: analysis ? analysis.canonicalBpm : null,
      };
      const res = await this._applyTrack(track, {
        analysis,
        duration: audioBuffer.duration,
        name,
        custom: true,
      });
      if (!res) {
        if (url && this._customTrackUrl !== url) {
          try { URL.revokeObjectURL(url); } catch (_) {}
        }
        url = null;
        this._setMusicCustomStatus('音乐加载失败，请重试或换一个文件', 'error');
      }
    } catch (e) {
      this._musicBusy = false;
      this._updateMusicTrackUI();
      if (url && this._customTrackUrl !== url) {
        try { URL.revokeObjectURL(url); } catch (_) {}
      }
      this._setMusicCustomStatus('无法使用该音频：' + (e && e.message ? e.message : '格式不支持'), 'error');
    } finally {
      if (ctx) {
        try { ctx.close(); } catch (_) {}
      }
    }
  }

  async _tryStartMusic(fromUserGesture = false) {
    if (this.music.isPlaying && !this.music.audioEl.paused) {
      this.el.musicPrompt.classList.add('hidden');
      this._syncMuteUI();
      return true;
    }
    let ok = false;
    try {
      ok = await this.music.play();
    } catch (err) {
      this._onMusicError(err);
      return false;
    }
    if (ok) {
      if (fromUserGesture && this.music.audioEl.currentTime < 0.35) {
        this.director.jumpTo(0);
        this.montage.reset();
      }
      this.el.musicPrompt.textContent = '点击开启音乐';
      this.el.musicPrompt.classList.add('hidden');
      this._syncMuteUI();
      if (fromUserGesture) this._showStatus('已开启音乐');
      return true;
    } else {
      this.el.musicPrompt.classList.remove('hidden');
      this.el.musicPrompt.textContent = this.music.loadError ? '音乐加载失败 · 点击重试' : '点击开启音乐';
      this._syncMuteUI();
      return false;
    }
  }

  _onMusicError(err) {
    // Autoplay rejection is normal (browser requires a click); it is not a load failure.
    if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
      // If a track switch happened while music was already started, the old prompt was hidden.
      // Bring it back so the user can start the newly selected track with one click.
      if (this.el && this.el.musicPrompt) {
        this.el.musicPrompt.textContent = '点击开启音乐';
        this.el.musicPrompt.classList.remove('hidden');
      }
      if (this.el) this._syncMuteUI();
      return;
    }
    this.music.loadError = true;
    if (!this.el) return;
    this.el.musicPrompt.textContent = '音乐加载失败 · 点击重试';
    this.el.musicPrompt.classList.remove('hidden');
    if (!this._musicErrorShown) {
      this._musicErrorShown = true;
      this._showStatus('音乐加载失败，可点击“点击重试”或静音继续观看', 'warn');
    }
  }

  _syncMuteUI() {
    const on = this.music.isPlaying && !this.music.muted;
    const label = !this.music.isPlaying ? '开启音乐' : this.music.muted ? '已静音' : '音乐';
    this.el.btnMute.textContent = label;
    this.el.btnMute.classList.toggle('active', on);
    this.el.btnMute.setAttribute('aria-pressed', String(on));
    this.el.btnMute.title = on ? '静音音乐 (M)' : '开启音乐 (M)';
  }

  _showStatus(msg, level = 'info') {
    const el = this.el && this.el.statusToast;
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('warn', 'error');
    if (level === 'warn' || level === 'error') el.classList.add(level);
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, level === 'warn' || level === 'error' ? 3800 : 2800);
  }

  _syncGestureUI(on) {
    if (!this.el) return;
    this.el.btnGesture.classList.toggle('active', !!on);
    this.el.btnGesture.setAttribute('aria-pressed', String(!!on));
    this.el.gesturePip.classList.toggle('active', !!on);
    document.body.classList.toggle('gesture-active', !!on);
    if (!on) {
      document.body.classList.remove('pure-pip-on');
      if (this.el.btnPipPure) {
        this.el.btnPipPure.classList.remove('active');
        this.el.btnPipPure.setAttribute('aria-pressed', 'false');
      }
    }
  }

  // -------------------------------------------------------------------------
  // 祝福语：localStorage 持久化，在 2027 终场以一块暖金玻璃卡片显示
  // -------------------------------------------------------------------------
  _loadBlessing() {
    let text = CONFIG.blessing.defaultText;
    try {
      const saved = window.localStorage.getItem(CONFIG.blessing.storageKey);
      if (saved !== null) text = saved;
    } catch (_) {}
    this._blessingText = text;
    if (this.el.blessingDisplay) this.el.blessingDisplay.textContent = text;
  }

  _updateBlessingCount() {
    if (!this.el.blessingInput || !this.el.blessingCount) return;
    const len = (this.el.blessingInput.value || '').length;
    this.el.blessingCount.textContent = `${len} / ${CONFIG.blessing.maxLength}`;
  }

  _openBlessingModal() {
    if (!this.el.blessingModal || this._blessingModalOpen) return;
    if (this._recording) return;
    if (this._musicModalOpen) return;
    this._clearHeldKeys?.();
    this._blessingModalOpen = true;
    this.el.blessingInput.value = this._blessingText;
    this._updateBlessingCount();
    this.el.blessingModal.hidden = false;
    this._syncInteractiveState();
    setTimeout(() => {
      try {
        this.el.blessingInput.focus();
        this.el.blessingInput.select();
      } catch (_) {}
    }, 30);
  }

  _closeBlessingModal(focusBack = true) {
    if (!this.el.blessingModal || !this._blessingModalOpen) return;
    this._blessingModalOpen = false;
    this.el.blessingModal.hidden = true;
    this._syncInteractiveState();
    if (focusBack && this.el.btnBlessing && !document.body.classList.contains('pure-mode')) {
      try {
        this.el.btnBlessing.focus({ preventScroll: true });
      } catch (_) {}
    }
  }

  _saveBlessing() {
    if (!this.el.blessingInput) return;
    const raw = (this.el.blessingInput.value || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, CONFIG.blessing.maxLength);
    this._blessingText = raw;
    try {
      window.localStorage.setItem(CONFIG.blessing.storageKey, raw);
    } catch (_) {}
    if (this.el.blessingDisplay) this.el.blessingDisplay.textContent = raw;
    this._closeBlessingModal(false);
    this._showStatus(raw ? '祝福语已更新 · 2027 终场时显示' : '已清空祝福语（终场不显示）');
  }

  _resetBlessing() {
    if (!this.el.blessingInput) return;
    this.el.blessingInput.value = CONFIG.blessing.defaultText;
    this._updateBlessingCount();
    this._saveBlessing();
  }

  // -------------------------------------------------------------------------
  // 录屏模式：倒计时 → 从片头开始 + 隐藏 HUD + 请求全屏（配合系统录屏）
  // -------------------------------------------------------------------------
  async _startRecordingMode() {
    if (this._recording) {
      this._cancelRecordingMode();
      return;
    }
    if (this._blessingModalOpen) this._closeBlessingModal(false);
    if (this._musicModalOpen) this._closeMusicModal(false);
    this._clearHeldKeys?.();
    this._recording = true;
    document.body.classList.add('recording-mode');
    this._recordLeft = CONFIG.recording.countdown;

    this.el.recordOverlay.hidden = false;
    this.el.recordOverlay.classList.add('active');
    this.el.recordCount.hidden = false;
    this.el.recordCount.textContent = String(CONFIG.recording.countdown);
    if (this.el.recordHint) {
      this.el.recordHint.textContent = '请现在开始系统录屏，倒计时结束后自动从片头播放（按 H 可退出纯净模式）';
    }

    // Enter pure mode + request fullscreen synchronously inside the user gesture.
    this._setPureMode(true);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        const p = document.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {}

    // Unlock/start music inside the same gesture, then pause + rewind for the countdown.
    await this._tryStartMusic(true);
    try {
      this.music.audioEl.pause();
      this.music.seek(0);
    } catch (_) {}
    if (!this._recording) return;

    clearInterval(this._recordTimer);
    this._recordTimer = setInterval(() => {
      this._recordLeft -= 1;
      if (this._recordLeft > 0) {
        if (this.el.recordCount) this.el.recordCount.textContent = String(this._recordLeft);
      } else {
        this._finishRecordingMode();
      }
    }, 1000);
  }

  async _finishRecordingMode() {
    clearInterval(this._recordTimer);
    this._recordTimer = 0;
    this._recording = false;
    if (this.el.recordOverlay) {
      this.el.recordOverlay.hidden = true;
      this.el.recordOverlay.classList.remove('active');
    }
    this.director.jumpTo(0);
    this.montage.reset();
    try {
      this.music.seek(0);
    } catch (_) {}
    await this._tryStartMusic(true);
    // Guarantee a clean start even if audio failed to load/play.
    this.director.jumpTo(0);
    this.montage.reset();
  }

  _cancelRecordingMode() {
    if (!this._recording) return;
    clearInterval(this._recordTimer);
    this._recordTimer = 0;
    this._recording = false;
    if (this.el.recordOverlay) {
      this.el.recordOverlay.hidden = true;
      this.el.recordOverlay.classList.remove('active');
    }
    this._setPureMode(false);
    // Resume at the current visual position instead of forcing a restart.
    try {
      this.music.seek(this.director.loopTime);
      if (this.music.isPlaying) {
        const p = this.music.audioEl.play();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {}
  }

  _setPureMode(on) {
    document.body.classList.toggle('pure-mode', !!on);
    if (!on) document.body.classList.remove('recording-mode');
    this._syncInteractiveState();
  }

  _togglePureMode() {
    this._setPureMode(!document.body.classList.contains('pure-mode'));
  }

  _syncInteractiveState() {
    const modal = this._blessingModalOpen || this._musicModalOpen;
    const pure = document.body.classList.contains('pure-mode');
    const hud = document.getElementById('hud');
    const author = document.getElementById('author-credit');
    const pureControls = document.getElementById('pure-controls');
    if (hud) hud.inert = pure || modal;
    if (author) author.inert = pure || modal;
    if (pureControls) pureControls.inert = !pure || modal;
  }

  _initInputs() {
    const dom = this.renderer.domElement;
    const endDrag = () => {
      this._dragging = false;
    };
    this._clearHeldKeys = () => {
      this.spaceHeld = false;
      this.shiftHeld = false;
      ['w', 'a', 's', 'd'].forEach((k) => this.director.setKey(k, false));
      endDrag();
    };

    window.addEventListener('pointermove', (e) => {
      if (this._dragging) {
        const dx = (e.clientX - this._lastX) / window.innerWidth;
        const dy = (e.clientY - this._lastY) / window.innerHeight;
        this._dragMoved += Math.hypot(e.clientX - this._lastX, e.clientY - this._lastY);
        this._lastX = e.clientX;
        this._lastY = e.clientY;
        this.director.addLookAroundDelta(dx, dy);
        return;
      }
      if (this.gestures.active && this.gestures.state.detected) return;
      if (isInteractiveTarget(e.target)) return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -((e.clientY / window.innerHeight) * 2 - 1);
      this.director.setSteer(nx * 0.78, ny * 0.62);
    });

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this._dragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this._dragMoved = 0;
      try {
        dom.setPointerCapture(e.pointerId);
      } catch (_) {}
      this._tryStartMusic(true);
    });

    window.addEventListener('pointerup', (e) => {
      if (!this._dragging) return;
      endDrag();
      // Clean click launches a rising waterline firework to the cursor; dragging looks around / glances back!
      if (this._dragMoved < 8) {
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = -((e.clientY / window.innerHeight) * 2 - 1);
        this.director.fireAhead(nx, ny, false);
      }
    });
    window.addEventListener('pointercancel', endDrag);
    dom.addEventListener('lostpointercapture', endDrag);

    dom.addEventListener('dblclick', () => {
      this.director.resetLookAround();
    });

    window.addEventListener('keydown', (e) => this._onKeyDown(e));

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.spaceHeld = false;
      if (e.key === 'Shift') this.shiftHeld = false;
      if (['w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
        this.director.setKey(e.key, false);
      }
    });
    window.addEventListener('blur', () => this._clearHeldKeys());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this._clearHeldKeys();
      } else if (this._clock) {
        // Discard the huge delta accumulated while the tab was hidden.
        this._clock.getDelta();
      }
    });

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this._curDpr = this._computeSafeDpr();
      this.renderer.setPixelRatio(this._curDpr);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
      this.pyro.onResize(this._curDpr);
      this.horizon.onResize(this._curDpr);
      if (this.meteors) this.meteors.resize();
    });
  }

  _onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this._musicModalOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this._closeMusicModal();
      }
      return;
    }
    if (this._blessingModalOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this._closeBlessingModal();
      }
      return;
    }
    if (this._recording) {
      if (e.key === 'Escape' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        this._cancelRecordingMode();
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        this._toggleMeteor();
      }
      return;
    }
    if (isInteractiveTarget(e.target) && (e.code === 'Space' || e.key === 'Enter')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      this._tryStartMusic(true);
      this.spaceHeld = true;
      return;
    }
    if (e.key === 'Shift') {
      this.shiftHeld = true;
      return;
    }
    if (['w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
      this.director.setKey(e.key, true);
      return;
    }
    if (e.repeat) return;
    switch (e.key) {
      case 'v':
      case 'V':
        this.el.btnMode.click();
        break;
      case '2':
        this.el.btn2027.click();
        break;
      case 'h':
      case 'H':
        this._togglePureMode();
        break;
      case 'p':
      case 'P':
        if (document.body.classList.contains('pure-mode') && this.el.btnPipPure) this.el.btnPipPure.click();
        break;
      case 'm':
      case 'M':
        this.el.btnMute.click();
        break;
      case 'g':
      case 'G':
        this.el.btnGesture.click();
        break;
      case 'f':
      case 'F':
        this.el.btnSalvo.click();
        break;
      case 'b':
      case 'B':
        this._openBlessingModal();
        break;
      case 'r':
      case 'R':
        this._startRecordingMode();
        break;
      case 'l':
      case 'L':
        this._toggleMeteor();
        break;
      case 'n':
      case 'N':
        this._openMusicModal();
        break;
      case 'Escape':
        if (document.body.classList.contains('pure-mode')) this._setPureMode(false);
        break;
      default:
        break;
    }
  }

  _exposeDebug() {
    window.__FPV_PYRO__ = {
      salvo: () => this.el.btnSalvo.click(),
      fire2027: () => this.el.btn2027.click(),
      toggleFree: () => this.el.btnMode.click(),
      jump: (t) => {
        this.music.seek(t);
        this.director.jumpTo(t);
        this.montage.reset();
        this._forceReflect = true;
      },
      focalInfo: () => this.montage.focalInfo,
      stats: () => ({
        gpu: this._gpuName,
        tier: this._perfTier,
        fps: Math.round(1000 / Math.max(1, this._avgFrameMs)),
        avgFrameMs: Math.round(this._avgFrameMs * 10) / 10,
        dpr: Math.round(this._curDpr * 100) / 100,
        renderW: this.renderer.domElement.width,
        renderH: this.renderer.domElement.height,
        sparks: this.pyro.activeSparks,
        rays: this.pyro.activeRays,
        reflectInterval: this._reflectInterval,
        gestureMode: this.gestures.detector ? this.gestures.detector.mode : 'off',
        gestureDelegate: this.gestures.detector ? this.gestures.detector.delegate : 'off',
      }),
      playMusic: () => this._tryStartMusic(true),
      openBlessing: () => this._openBlessingModal(),
      record: () => this._startRecordingMode(),
      audioInfo: () => ({
        duration: this.music.audioEl.duration,
        currentTime: this.music.audioEl.currentTime,
        paused: this.music.audioEl.paused,
        muted: this.music.muted,
        loopTime: this.director.loopTime,
        track: this._currentTrackId,
        loopEnd: this.music.loopEnd,
      }),
      blessing: () => this._blessingText,
      meteorStats: () => (this.meteors ? this.meteors.stats() : null),
      spawnMeteor: (opts) => (this.meteors ? this.meteors.spawn(opts || {}) : null),
      meteorBurst: (n = 8) => {
        if (!this.meteors) return 0;
        for (let i = 0; i < n; i++) this.meteors.spawn({ big: i % 4 === 0 });
        return this.meteors.meteors.length;
      },
      toggleMeteor: () => this._toggleMeteor(),
      musicInfo: () => ({
        track: this._currentTrackId,
        trackName: this._currentTrack ? this._currentTrack.name : '',
        custom: !!this._customTrackUrl,
        customName: this._customTrackName,
        customPlan: this._customPlan,
        photoCount: this.montage.urls.length,
        photoPlan: this._photoPlan,
        montageStart: this.montage._montageStart,
        montageEnd: this.montage._montageEnd,
        cuts: this.montage._cuts.map((c) => c.t),
        modalOpen: this._musicModalOpen,
        busy: this._musicBusy,
        audioSrc: this.music.audioEl.currentSrc || this.music.audioEl.src,
        audioDuration: this.music.audioEl.duration,
        loopEnd: this.music.loopEnd,
      }),
      openMusic: () => this._openMusicModal(),
      selectTrack: (id) => this._selectTrackById(id),
    };
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const realDelta = this._clock.getDelta();
    const rawDt = Math.min(0.05, realDelta);
    const rocketDt = Math.min(0.25, realDelta);
    this.elapsed += rawDt;

    // Universal Auto-FPS Quality Governor (keeps Chrome, Edge, Safari, iGPUs, 2K/4K & phones buttery smooth!):
    // Silent 3-Tier Auto-FPS Governor (zero user settings! Full MAX cinema beauty on fast GPUs,
    // automatically rescues integrated GPUs / 2.5K-4K Chrome / older phones without cutting a single firework!)
    if (!document.hidden && realDelta > 0.002 && realDelta < 0.15) {
      this._avgFrameMs = this._avgFrameMs * 0.92 + (realDelta * 1000) * 0.08;
      if (this._avgFrameMs > 29) {
        this._lowFpsSec += realDelta;
        this._highFpsSec = 0;
        if (this._perfTier === 1 && this._lowFpsSec > 1.8) {
          this._applyPerfTier(2);
          this._lowFpsSec = 0;
        } else if (this._perfTier === 2 && this._avgFrameMs > 44 && this._lowFpsSec > 2.0) {
          this._applyPerfTier(3);
          this._lowFpsSec = 0;
        }
      } else if (this._avgFrameMs < 19) {
        this._highFpsSec += realDelta;
        this._lowFpsSec = 0;
        if (this._perfTier > 1 && this._highFpsSec > 4.0) {
          this._applyPerfTier(this._perfTier - 1);
          this._highFpsSec = 0;
        }
      } else {
        this._lowFpsSec = Math.max(0, this._lowFpsSec - realDelta * 0.5);
      }
    }
    // Keep reflection camera tightly locked to FPV rolls (ZERO 4-5 frame stale double-edge ghosting!).
    // dGPU updates every frame (`1`); iGPU / mobile caps at `2` frames max (never 4-5 during flight!).
    if (this.isMobile) {
      this._reflectInterval = this._perfTier === 3 ? 3 : 2;
    } else if (!this._isIntegratedGpu && this._perfTier === 1) {
      this._reflectInterval = 1;
    } else {
      this._reflectInterval = 2;
    }

    this.music.update(rawDt);

    let userParticleSlowMo = this.spaceHeld;
    let turbo = this.shiftHeld;

    if (this.gestures.active && this.gestures.state.detected) {
      const gs = this.gestures.state;

      if (gs.gesture === 'point') {
        // ☝️ Single Index Finger -> directly steer FPV camera gaze azimuth & pitch toward fingertip!
        this._wasPointing = true;
        this.director.setGestureLookTarget(gs.tipX, gs.tipY);
        this.director.setSteer(gs.tipX * 0.85, gs.tipY * 0.65);
      } else {
        if (this._wasPointing) {
          this._wasPointing = false;
          this.director.resetLookAround();
        }
        this.director.setSteer(gs.x * 0.92, gs.y * 0.74);
      }

      if (gs.gesture === 'fist' && this.director.mode === 'free') turbo = true;

      if (!this.montage.active) {
        const aimX = gs.gesture === 'point' || gs.gesture === 'pinch' ? gs.tipX : gs.x;
        const aimY = gs.gesture === 'point' || gs.gesture === 'pinch' ? gs.tipY : gs.y;
        this._wandNdc.set(aimX * 0.85, aimY * 0.78);
        this._wandRay.setFromCamera(this._wandNdc, this.camera);
        this._wandPos.copy(this._wandRay.ray.origin).addScaledVector(this._wandRay.ray.direction, 42);
        if (this._wandPrev) {
          this._wandVel.copy(this._wandPos).sub(this._wandPrev).multiplyScalar(Math.min(12, 0.35 / Math.max(0.008, rawDt)));
        } else {
          this._wandVel.set(0, 0, 0);
          this._wandPrev = new THREE.Vector3();
        }
        this._wandPrev.copy(this._wandPos);

        if (gs.gesture === 'fist') {
          for (let k = 0; k < 8; k++) {
            const ang = this.elapsed * 9 + k * (Math.PI / 4);
            const rad = 3.5 + (1 - gs.charge) * 7.5;
            this._wandSpPos.set(
              this._wandPos.x + Math.cos(ang) * rad,
              this._wandPos.y + Math.sin(ang) * rad,
              this._wandPos.z + (Math.random() - 0.5) * 3
            );
            this._wandInward.copy(this._wandPos).sub(this._wandSpPos).multiplyScalar(3.6);
            this.pyro.spawnWandSpark(this._wandSpPos, this._wandInward, gs.charge > 0.6 ? 0x62f6ff : 0xffdf94, 3.6 + gs.charge * 1.8);
          }
        } else {
          const wandCol = gs.gesture === 'point' ? 0xffe9a6 : gs.gesture === 'pinch' ? 0xff9ec8 : 0xffcf70;
          for (let k = 0; k < 6; k++) {
            this.pyro.spawnWandSpark(this._wandPos, this._wandVel, wandCol, gs.gesture === 'point' ? 3.4 : 3.6);
          }
        }
      }

      const labels = {
        idle: '等待识别手掌',
        point: '食指 · 指哪看哪',
        steer: this.director.mode === 'free' ? '自由飞行 · 星尘' : '星尘指挥 · 微调',
        fist: gs.charge >= 0.58 ? '蓄力满 · 松手齐射' : '握拳蓄力中...',
        pinch: '捏合 · 炫彩连射',
      };
      this.el.gestureBadge.textContent = labels[gs.gesture] || '手势追踪中';
    } else {
      if (this._wasPointing) {
        this._wasPointing = false;
        this.director.resetLookAround();
      }
      this._wandPrev = null;
    }

    const isFree = this.director.mode === 'free';
    const audioTime = !isFree ? this.music.getCurrentTime() : null;
    this.director.update(this.elapsed, rawDt, 1.0, turbo, userParticleSlowMo, audioTime, false);

    const isParticleSlowMo = this.director.inVocalSlowMo || userParticleSlowMo;
    document.body.classList.toggle('slowmo-glow', isParticleSlowMo && !this.montage.active);
    this.particleScale = THREE.MathUtils.lerp(this.particleScale, isParticleSlowMo ? 0.22 : 1.0, Math.min(1, rawDt * 7.5));
    this.pyro.bokehBoost = isParticleSlowMo ? 1.0 : 0.0;

    this.montage.update(this.director.loopTime, isFree);
    // Screen-space meteor shower: visible in cruise/free flight/finale/pure recording; hidden during photos.
    if (this.meteors) this.meteors.update(Math.min(0.1, realDelta), this.montage.active);
    // MediaPipe inference is expensive; pause it during the photo montage so the beat cuts stay locked.
    this.gestures.setPaused(this.montage.active);
    this.pyro.update(this.elapsed, rawDt * this.particleScale, rocketDt);
    this.horizon.update(this.elapsed, rawDt, this.camera.position);

    const musicKick = Math.max(this.music.beatPulse, this.director.beatFlash);
    if (this.music.beatPulse > 0.35 && !this._reduceMotion && !this.montage.active && !this.director.inVocalSlowMo) {
      this.director.addShake(this.music.beatPulse * 0.16);
    }
    // Calm, razor-sharp non-glaring bloom during Acts 1-4 flight (`~0.34-0.48`, threshold `0.62`),
    // then smoothly swells into lush, radiant molten-gold bloom across the entire `25.0s-30.0s` `2027` + waterfall finale!
    const tLoop = this.director.loopTime;
    const isFinaleBloom = tLoop >= 25.0;
    // Ease glow smoothly down during late 28.5s-30.0s fadeout so dying golden embers stay silky round!
    const lateFade = tLoop > 28.5 ? Math.max(0, 1 - (tLoop - 28.5) / 1.45) : 1.0;
    const climaxBoost =
      tLoop >= 27.0 && tLoop <= 29.8
        ? 0.14 + 0.14 * lateFade
        : isFinaleBloom
          ? 0.18
          : 0.0;
    const slowMoWarmth = isParticleSlowMo ? 0.06 : 0.0;
    const targetBloom = (isFinaleBloom ? 0.42 : 0.34) + climaxBoost + slowMoWarmth + this.music.bassEnergy * 0.06 + musicKick * 0.08;
    // Never drop threshold below 0.58 (prevents UnrealBloomPass finite-kernel square halos on pinpoint sparks!)
    const targetThreshold = isFinaleBloom ? 0.58 : 0.64;
    this.bloomPass.strength = THREE.MathUtils.lerp(this.bloomPass.strength, targetBloom, Math.min(1, rawDt * 10));
    this.bloomPass.threshold = THREE.MathUtils.lerp(this.bloomPass.threshold, targetThreshold, Math.min(1, rawDt * 8));
    // Smoothly ramp firework shader glow ONLY during the 25.0s-30.0s finale (easing gently on late fadeout)
    const targetGlowMul = isFinaleBloom ? 1.08 + 0.34 * lateFade : 1.0;
    if (this.pyro.ribbonMat && this.pyro.ribbonMat.uniforms.uGlowMul) {
      const gCur = this.pyro.ribbonMat.uniforms.uGlowMul.value;
      const gNext = THREE.MathUtils.lerp(gCur, targetGlowMul, Math.min(1, rawDt * 6));
      this.pyro.ribbonMat.uniforms.uGlowMul.value = gNext;
      this.pyro.sparkMat.uniforms.uGlowMul.value = gNext;
    }

    const tStr = this.director.loopTime.toFixed(1).padStart(4, '0');
    if (this.el.telemetry) {
      this.el.telemetry.textContent = isFree ? `${tStr}s · 自由飞` : `${tStr}s`;
    }

    let sIdx = 0;
    for (let i = SUBTITLES.length - 1; i >= 0; i--) {
      if (this.director.loopTime >= SUBTITLES[i].t) {
        sIdx = i;
        break;
      }
    }
    if (sIdx !== this.lastSubIdx) {
      this.lastSubIdx = sIdx;
      this.el.subCn.textContent = SUBTITLES[sIdx].cn;
      this.el.subEn.textContent = SUBTITLES[sIdx].en;
    }

    // Custom blessing card: appears under the formed `2027` + golden rain during the finale.
    if (this.el.blessingDisplay) {
      const showBlessing =
        !!this._blessingText &&
        !isFree &&
        !this.montage.active &&
        tLoop >= CONFIG.blessing.showFrom &&
        tLoop < CONFIG.blessing.showUntil;
      this.el.blessingDisplay.classList.toggle('visible', showBlessing);
    }

    // Adaptive Planar Mirror Reflection pass (Tier 3 skips redraw behind photos to keep beat-cuts locked on-time!)
    if (!(this._perfTier === 3 && this.montage.active)) {
      const reflStep = this.montage.active ? this._reflectInterval * 2 : this._reflectInterval;
      this.horizon.renderReflection(this.renderer, this.camera, !!this._forceReflect, [this.pyro.smokeGroup], reflStep);
      this._forceReflect = false;
    }
    this.composer.render();
    if (!this._booted) {
      this._booted = true;
      // Start photos + optional autoplay attempt only after the first WebGL frame is on screen,
      // so they no longer compete with scene boot for bandwidth/main-thread time.
      this.montage.startLoading();
      this._tryStartMusic(false);
      hideBootOverlay();
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const reloadBtn = document.getElementById('boot-reload');
  if (reloadBtn) reloadBtn.addEventListener('click', () => window.location.reload());
  if (!hasWebGL2()) {
    showFatalError(
      '当前浏览器或设备未启用 WebGL2',
      '请使用最新版 Chrome / Edge / Safari，并在浏览器设置中开启“使用硬件加速”；或换一台设备打开。'
    );
    return;
  }
  try {
    window.__FPV_PYRO_APP__ = new FPVFireworksApp();
  } catch (err) {
    console.error('[flight-to-2027] boot failed:', err);
    showFatalError('页面初始化失败', '请刷新重试；若仍失败，请使用最新版 Chrome / Edge / Safari 打开。');
  }
});
