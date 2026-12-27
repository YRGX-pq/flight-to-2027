// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027)
// Author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Repo: https://github.com/cccwinp/flight-to-2027
// Non-commercial use only. Keep author attribution & LICENSE notice intact.

// Opens the local MediaPipe HandLandmarker in a Web Worker when possible.
// Each request is tagged with an id so late replies from a timed-out frame can never be
// mistaken for the next frame; a worker crash rejects every pending request and marks the
// detector dead so the UI can fall back / close instead of silently freezing forever.
export async function openDetector(opts = {}) {
  const preferCpu = !!opts.preferCpu;
  if (window.Worker && window.OffscreenCanvas && window.createImageBitmap) {
    let worker = null;
    let seq = 0;
    let dead = false;
    const pending = new Map();

    function failAll(error) {
      dead = true;
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(error);
      }
      pending.clear();
    }

    function call(message, transfer = [], timeout = 8000) {
      return new Promise((resolve, reject) => {
        if (dead || !worker) {
          reject(new Error('后台识别不可用'));
          return;
        }
        const id = ++seq;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error('识别超时'));
        }, timeout);
        pending.set(id, { resolve, reject, timer });
        try {
          worker.postMessage({ ...message, id }, transfer);
        } catch (err) {
          clearTimeout(timer);
          pending.delete(id);
          reject(err);
        }
      });
    }

    function onMessage(data) {
      if (!data || data.id === undefined) return;
      const p = pending.get(data.id);
      if (!p) return; // stale / out-of-order reply
      pending.delete(data.id);
      clearTimeout(p.timer);
      if (data.error) p.reject(new Error(data.error));
      else p.resolve(data);
    }

    try {
      worker = new Worker(new URL('./hand-worker.js', import.meta.url));
      worker.onmessage = ({ data }) => onMessage(data);
      worker.onerror = () => failAll(new Error('后台识别异常'));
      const init = await call({ preferCpu }, [], 25000);
      const delegate = init?.delegate || (preferCpu ? 'CPU' : 'GPU');
      return {
        mode: 'worker',
        delegate,
        interval: delegate === 'GPU' ? 16 : 28,
        async scan(video, time) {
          // Resize directly inside createImageBitmap for blazing GPU/CPU hand inference!
          let bitmap;
          try {
            bitmap = await createImageBitmap(video, { resizeWidth: 320, resizeHeight: 240, resizeQuality: 'low' });
          } catch {
            bitmap = await createImageBitmap(video);
          }
          try {
            return (await call({ bitmap, time }, [bitmap])).hands;
          } finally {
            bitmap.close();
          }
        },
        close() {
          try {
            worker.terminate();
          } catch (_) {}
          failAll(new Error('识别已关闭'));
        },
      };
    } catch (workerErr) {
      console.warn('[HandGesture] Worker unavailable, falling back to main thread:', workerErr);
      try {
        worker?.terminate();
      } catch (_) {}
      failAll(new Error('后台识别不可用'));
    }
  }

  const { loadHandModel } = await import('./hand-model.js');
  const loaded = await loadHandModel(false, preferCpu);
  return {
    mode: 'main',
    delegate: loaded.delegate,
    interval: loaded.delegate === 'GPU' ? 24 : 70,
    scan: (video, time) => loaded.detector.detectForVideo(video, time).landmarks,
    close: () => loaded.detector.close(),
  };
}
