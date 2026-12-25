// Sound in and out for English talk, on the audio thread. Both convert between the computer's own rate and the model's
// 24 kHz. From Goyaah (MIT, brain/topg/talk/LICENSE-goyaah).
const MODEL_RATE = 24000;
const FRAME = 1920;   // 80 ms, one step of the model

class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / MODEL_RATE;
    this.pos = 0;   // where we are in this.input, with a fraction
    this.input = new Float32Array(0);
    this.out = new Int16Array(FRAME);
    this.n = 0;
    this.sum = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    const merged = new Float32Array(this.input.length + channel.length);
    merged.set(this.input);
    merged.set(channel, this.input.length);
    this.input = merged;
    while (this.pos + 1 < this.input.length) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const v = this.input[i] * (1 - f) + this.input[i + 1] * f;
      this.sum += v * v;
      this.out[this.n++] = Math.max(-1, Math.min(1, v)) * 32767;
      if (this.n === FRAME) {
        const level = Math.sqrt(this.sum / FRAME);
        this.port.postMessage({ pcm: this.out.buffer, level }, [this.out.buffer]);
        this.out = new Int16Array(FRAME);
        this.n = 0;
        this.sum = 0;
      }
      this.pos += this.ratio;
    }
    const used = Math.floor(this.pos);
    this.input = this.input.slice(used);
    this.pos -= used;
    return true;
  }
}

class Playback extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = MODEL_RATE / sampleRate;
    this.buffer = new Float32Array(MODEL_RATE * 4);
    this.read = 0;
    this.write = 0;
    this.started = false;
    this.ticks = 0;
    this.port.onmessage = e => this.push(new Float32Array(e.data));
  }

  push(samples) {
    // Fell more than a second behind: drop the oldest sound.
    if (this.write - this.read + samples.length > MODEL_RATE) this.read = this.write - Math.floor(MODEL_RATE / 4);
    if (this.write + samples.length > this.buffer.length) {
      const left = this.buffer.slice(Math.floor(this.read), this.write);
      this.buffer.set(left, 0);
      this.write = left.length;
      this.read -= Math.floor(this.read);
    }
    this.buffer.set(samples, this.write);
    this.write += samples.length;
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!this.started && this.write - this.read >= 2400) this.started = true;   // 100 ms ahead, so small delays are not heard
    let sum = 0;
    for (let n = 0; n < out.length; n++) {
      if (!this.started || this.read + 1 >= this.write) {
        out[n] = 0;
        this.started = false;
        continue;
      }
      const i = Math.floor(this.read);
      const f = this.read - i;
      const v = this.buffer[i] * (1 - f) + this.buffer[i + 1] * f;
      out[n] = v;
      sum += v * v;
      this.read += this.step;
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    if (++this.ticks % 16 === 0) this.port.postMessage({ level: Math.sqrt(sum / out.length) });
    return true;
  }
}

registerProcessor('talk-capture', Capture);
registerProcessor('talk-playback', Playback);
