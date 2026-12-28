// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027) — fork updates by YRGX-pq
// Original author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Original repo: https://github.com/cccwinp/flight-to-2027

// Lightweight beat-grid analysis for user-uploaded music. It never mutates the
// visual timeline except the 14 photo-cut timestamps: those are snapped to the
// detected beat grid so uploaded songs still feel beat-matched during the
// montage. Built-in tracks are authored at 125.85 BPM / 30.025s and use the
// untouched original cut grid.
export const SHOW_LOOP_SECONDS = 30.025;
export const MONTAGE_END_SECONDS = 24.29;

const AN_SR = 11025;
const FRAME = 512;
const HOP = 128;
const FRAME_SEC = FRAME / AN_SR;
const HOP_SEC = HOP / AN_SR;

function movingAvg(values, win) {
  const n = values.length;
  const out = new Float32Array(n);
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + values[i];
  const half = win >> 1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n, i + half + 1);
    out[i] = (pre[b] - pre[a]) / (b - a);
  }
  return out;
}

function downsampleMono(buffer) {
  const sr = buffer.sampleRate;
  const chs = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) chs.push(buffer.getChannelData(c));
  const ratio = sr / AN_SR;
  const maxSamples = Math.min(
    Math.floor(buffer.length / ratio),
    Math.ceil(SHOW_LOOP_SECONDS * AN_SR)
  );
  const out = new Float32Array(maxSamples);
  for (let i = 0; i < maxSamples; i++) {
    const s = Math.floor(i * ratio);
    const e = Math.min(buffer.length, Math.max(s + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    let count = 0;
    for (let c = 0; c < chs.length; c++) {
      const d = chs[c];
      for (let j = s; j < e; j++) {
        sum += d[j];
        count++;
      }
    }
    out[i] = count ? sum / count : 0;
  }
  return out;
}

function buildOnsetCurve(buffer) {
  const x = downsampleMono(buffer);
  const n = x.length;
  const low = movingAvg(x, 43); // ~256 Hz: kick/bass emphasis
  const high = new Float32Array(n);
  for (let i = 0; i < n; i++) high[i] = x[i] - low[i];

  const frames = Math.max(0, Math.floor((n - FRAME) / HOP) + 1);
  if (frames < 8) return null;
  const eLow = new Float32Array(frames);
  const eHigh = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sl = 0;
    let sh = 0;
    const base = f * HOP;
    for (let i = 0; i < FRAME; i++) {
      const lv = low[base + i];
      const hv = high[base + i];
      sl += lv * lv;
      sh += hv * hv;
    }
    eLow[f] = Math.sqrt(sl / FRAME);
    eHigh[f] = Math.sqrt(sh / FRAME);
  }
  const nov = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    const dl = Math.max(0, eLow[f] - eLow[f - 1]);
    const dh = Math.max(0, eHigh[f] - eHigh[f - 1]);
    nov[f] = dl * 1.0 + dh * 0.65;
  }
  // light smoothing
  const sm = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    sm[f] = 0.25 * nov[Math.max(0, f - 1)] + 0.5 * nov[f] + 0.25 * nov[Math.min(frames - 1, f + 1)];
  }
  // robust normalisation
  const sorted = Array.from(sm).sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1e-6;
  for (let f = 0; f < frames; f++) sm[f] = Math.min(2, sm[f] / p95);
  return { nov: sm, frames };
}

/**
 * Estimate BPM + beat phase from an AudioBuffer.
 * Returns null if the clip is too short or silent.
 */
export function analyzeBeatGrid(audioBuffer) {
  if (!audioBuffer || !(audioBuffer.duration > 1)) return null;
  const curve = buildOnsetCurve(audioBuffer);
  if (!curve) return null;
  const { nov, frames } = curve;
  const t0 = FRAME_SEC / 2;

  const sampleAt = (timeSec) => {
    const idx = Math.round((timeSec - t0) / HOP_SEC);
    if (idx < 0 || idx >= frames) return 0;
    return nov[idx];
  };

  let best = { score: -1, bpm: 0, phase: 0 };
  for (let bpm = 80; bpm <= 180.001; bpm += 0.25) {
    const period = 60 / bpm;
    for (let p = 0; p < 48; p++) {
      const phase = (p / 48) * period;
      let sum = 0;
      let count = 0;
      for (let t = phase; t < SHOW_LOOP_SECONDS; t += period) {
        sum += sampleAt(t);
        count++;
      }
      if (count < 8) continue;
      const score = sum / count;
      if (score > best.score) best = { score, bpm, phase };
    }
  }
  if (!best.bpm) return null;

  // Very slow tracks are usually half-time feel; double the grid so the 14 photo
  // cuts can still span the 15.7s-24.3s window.
  const canonicalBpm = best.bpm < 90 ? best.bpm * 2 : best.bpm;
  const period = 60 / canonicalBpm;
  const beats = [];
  for (let t = best.phase % period; t < SHOW_LOOP_SECONDS + 1e-6; t += period) {
    if (t >= 0) beats.push(Number(t.toFixed(4)));
  }
  return {
    bpm: Math.round(best.bpm * 10) / 10,
    canonicalBpm: Math.round(canonicalBpm * 10) / 10,
    phase: Number((best.phase % period).toFixed(4)),
    confidence: Number(best.score.toFixed(4)),
    beats,
  };
}

/**
 * Build 14 photo cut timestamps for a custom song. Keeps the original card
 * motions; moves cuts onto the detected beat grid and keeps the montage exit at
 * 24.29s. Falls back to the original cuts when the analysis is not confident.
 */
function chooseCustomAnchor(beats, montageEnd, span = 0) {
  if (!Array.isArray(beats) || !beats.length) return null;
  const latest = montageEnd - 0.12 - span;
  const cands = beats.filter((b) => b >= 14.2 && b <= 15.75 && b <= latest);
  if (!cands.length) return null;
  let best = cands[0];
  let bestD = Math.abs(best - 15.5);
  for (const b of cands) {
    const d = Math.abs(b - 15.5);
    if (d < bestD) { best = b; bestD = d; }
  }
  return best;
}

function slotCount(anchor, T, subdiv, montageEnd) {
  const step = T / subdiv;
  const maxK = Math.floor((montageEnd - 0.10 - anchor) / step + 1e-6);
  return Math.max(0, maxK + 1);
}

/**
 * General photo cut plan for `count` photos (1..100).
 * - count=14 and a usable grid -> preserve the original 2-beat/1-beat choreography if it fits.
 * - otherwise choose the finest required rhythmic subdivision (1, 1/2, 1/4, 1/6, 1/8, 1/12, 1/16 beat)
 *   and distribute all uploaded photos evenly across those slots.
 * - `analysis` null -> built-in 125.85 BPM grid starting at 15.71s.
 * - weak/unusable custom analysis -> built-in grid, plan.fallback=true.
 */
export function buildPhotoCutPlan(count, analysis, baseCuts, montageEnd = MONTAGE_END_SECONDS) {
  const n = Math.max(1, Math.min(100, Math.floor(Number(count) || 14)));
  const makeCuts = (times) => times.map((t, i) => ({
    ...baseCuts[i % baseCuts.length],
    t: Number(t.toFixed(4)),
  }));
  const builtinBpm = 125.85;
  if (!analysis && n === 14) {
    return {
      cuts: baseCuts.map((c) => ({ ...c })),
      start: baseCuts[0].t,
      end: montageEnd,
      fallback: false,
      bpm: builtinBpm,
      pattern: 'original',
      count: n,
    };
  }

  const customUsable = !!(
    analysis &&
    Array.isArray(analysis.beats) &&
    analysis.beats.length >= 8 &&
    Number.isFinite(analysis.canonicalBpm) &&
    analysis.canonicalBpm > 0 &&
    analysis.confidence >= 0.14
  );
  let useCustom = customUsable;
  let bpm = useCustom ? analysis.canonicalBpm : builtinBpm;
  let fallback = !!analysis && !customUsable;
  let T = 60 / bpm;
  const builtinAnchor = 15.71;

  // 14 photos: preserve the original choreography when it fits the detected grid.
  if (n === 14) {
    const fast = bpm >= 120;
    const intervals = fast ? [2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1] : new Array(13).fill(1);
    const span = intervals.reduce((a, b) => a + b, 0) * T;
    const anchor = useCustom ? chooseCustomAnchor(analysis.beats, montageEnd, span) : builtinAnchor;
    if (anchor !== null) {
      const times = [];
      let t = anchor;
      for (let i = 0; i < 14; i++) {
        if (i > 0) t += intervals[i - 1] * T;
        times.push(t);
      }
      if (times[13] < montageEnd - 0.08) {
        return {
          cuts: makeCuts(times),
          start: Number(times[0].toFixed(4)),
          end: montageEnd,
          fallback,
          bpm: Math.round(bpm * 10) / 10,
          pattern: fast ? 'original' : 'one-beat',
          count: n,
        };
      }
    }
    // If the custom beat grid cannot fit the 14-card pattern, fall through to even slots.
  }

  let anchor = useCustom ? chooseCustomAnchor(analysis.beats, montageEnd, 0) : builtinAnchor;
  if (useCustom && anchor === null) {
    useCustom = false;
    fallback = true;
    bpm = builtinBpm;
    T = 60 / bpm;
    anchor = builtinAnchor;
  }

  const candidates = [1, 2, 4, 6, 8, 12, 16];
  let subdiv = 0;
  let slots = 0;
  for (const c of candidates) {
    const s = slotCount(anchor, T, c, montageEnd);
    if (s >= n) {
      subdiv = c;
      slots = s;
      break;
    }
  }
  if (!subdiv && useCustom) {
    // Extremely slow grid: fall back to the built-in grid so every photo still lands on a grid.
    useCustom = false;
    fallback = true;
    bpm = builtinBpm;
    T = 60 / bpm;
    anchor = builtinAnchor;
    for (const c of candidates) {
      const s = slotCount(anchor, T, c, montageEnd);
      if (s >= n) {
        subdiv = c;
        slots = s;
        break;
      }
    }
  }
  if (!subdiv) {
    subdiv = 16;
    slots = slotCount(anchor, T, subdiv, montageEnd);
  }

  const step = T / subdiv;
  const times = [];
  if (n === 1 || slots <= 1) {
    times.push(anchor);
  } else {
    // Spread photos by duration (not by forcing first+last slot): with 5 photos at
    // 125.85 BPM, each photo should hold ~1.7s, not one photo for 8s. Snap each
    // target to the nearest rhythmic slot, reserving enough slots for the rest.
    let prevK = -1;
    for (let i = 0; i < n; i++) {
      const target = anchor + (i * (montageEnd - anchor)) / n;
      let k = Math.round((target - anchor) / step);
      k = Math.max(k, prevK + 1);
      k = Math.min(k, slots - n + i);
      k = Math.max(0, k);
      prevK = k;
      times.push(anchor + k * step);
    }
  }
  for (let i = 1; i < times.length; i++) {
    if (times[i] <= times[i - 1]) times[i] = times[i - 1] + step;
  }
  return {
    cuts: makeCuts(times),
    start: Number(times[0].toFixed(4)),
    end: montageEnd,
    fallback,
    bpm: Math.round(bpm * 10) / 10,
    pattern: subdiv === 1 ? '1/1' : `1/${subdiv}`,
    subdivision: subdiv,
    count: n,
  };
}

export function buildCutPlan(analysis, baseCuts, montageEnd = MONTAGE_END_SECONDS) {
  return buildPhotoCutPlan(14, analysis, baseCuts, montageEnd);
}
