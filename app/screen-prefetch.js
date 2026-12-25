// Speech-time screen prefetch: while the person is speaking, capture the
// screen in the background so the first picture after their words is ready.
// A prefetched picture is only reused inside a short freshness window and
// only when its size/fingerprint still match; anything else falls back to a
// fresh capture. It never triggers input by itself.
function fingerprint(img) {
  try {
    const { width, height } = img.getSize();
    const bitmap = img.toBitmap();
    let hash = width * 31 + height;
    const step = Math.max(1, Math.floor(bitmap.length / 256));
    for (let i = 0; i < bitmap.length; i += step)
      hash = (hash * 33 + bitmap[i]) >>> 0;
    return width + "x" + height + ":" + hash;
  } catch {
    return null;
  }
}

class ScreenPrefetch {
  constructor({ capture, ttl = 900, now = () => performance.now() } = {}) {
    this.capture = capture;
    this.ttl = ttl;
    this.now = now;
    this.pending = null;
    this.ready = null;
  }
  // Start (or keep) a background capture. Safe to call repeatedly.
  warm() {
    if (this.pending || !this.capture) return this.pending;
    const started = this.now();
    this.pending = Promise.resolve()
      .then(() => this.capture())
      .then((img) => {
        if (img && !img.isEmpty?.())
          this.ready = { img, at: started, print: fingerprint(img) };
      })
      .catch(() => {})
      .finally(() => (this.pending = null));
    return this.pending;
  }
  // Reuse only a fresh, matching picture; otherwise undefined (fresh capture).
  take(expectedPrint) {
    const ready = this.ready;
    this.ready = null;
    if (!ready) return undefined;
    if (this.now() - ready.at > this.ttl) return undefined;
    if (expectedPrint && ready.print !== expectedPrint) return undefined;
    return ready.img;
  }
  clear() {
    this.ready = null;
  }
}
module.exports = { ScreenPrefetch, fingerprint };
