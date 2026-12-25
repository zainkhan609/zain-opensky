class PCM extends AudioWorkletProcessor {
  constructor(options) {
    super();
    // Send 20 ms blocks at the provider's rate. The context may
    // refuse that rate (Windows often runs at 48000), so resample
    // instead of sending blocks the provider silently drops.
    this.rate = options?.processorOptions?.rate || sampleRate;
    this.chunk = new Int16Array(this.rate / 50);
    this.offset = 0;
    this.step = sampleRate / this.rate;
    this.position = 0;
    this.previous = 0;
  }
  process(inputs) {
    const input = inputs[0][0] || [];
    for (let i = 0; i < input.length; i++) {
      while (this.position <= i) {
        const fraction = this.position - Math.floor(this.position);
        const sample =
          this.previous * (1 - fraction) + input[i] * fraction;
        this.chunk[this.offset++] =
          Math.max(-1, Math.min(1, sample)) * 32767;
        if (this.offset === this.chunk.length) {
          this.port.postMessage(this.chunk.buffer);
          this.chunk = new Int16Array(this.rate / 50);
          this.offset = 0;
        }
        this.position += this.step;
      }
      this.previous = input[i];
    }
    this.position -= input.length;
    return true;
  }
}
registerProcessor("pcm", PCM);
