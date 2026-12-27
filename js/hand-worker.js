// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// MediaPipe HandLandmarker worker (local-only offline inference).
let detector;
let delegate = 'CPU';

self.onmessage = async ({ data }) => {
  const id = data && data.id;
  try {
    if (!detector) {
      const { loadHandModel } = await import('./hand-model.js');
      const loaded = await loadHandModel(true, !!data?.preferCpu);
      detector = loaded.detector;
      delegate = loaded.delegate;
      self.postMessage({ id, ready: true, delegate });
    } else {
      const hands = detector.detectForVideo(data.bitmap, data.time).landmarks;
      self.postMessage({ id, hands });
    }
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  } finally {
    data?.bitmap?.close();
  }
};
