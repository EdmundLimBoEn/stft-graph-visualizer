import { H, L, steps, analyze, synth, overlap, type Frame } from "./dsp.ts";
export type Clip = { frames: Frame[]; samples: Float32Array };
export type Settings = {
  clip?: Clip;
  reel: boolean;
  mic?: boolean;
  n: number;
  playing: boolean;
  monitor: boolean;
};
export type Tick = {
  n: number;
  k: number;
  frame: Frame;
  original: Float32Array;
  output: Float64Array;
};
export class Engine {
  clip?: Clip;
  reel = false;
  mic = false;
  playing = false;
  monitor = false;
  n = 64;
  k = 0;
  index = 0;
  input = new Float32Array(L);
  tail: Float64Array | undefined;
  output: Float64Array = new Float64Array(H);
  configure(s: Settings) {
    if (s.clip || !!s.mic !== this.mic) {
      if (s.clip) this.clip = s.clip;
      this.mic = !!s.mic;
      this.tail = undefined;
      this.k = this.index = 0;
      this.input.fill(0);
      this.output.fill(0);
    }
    this.reel = s.reel;
    this.playing = s.playing;
    this.monitor = s.monitor;
    this.n = s.n;
  }
  next(send: (t: Tick) => void) {
    const clip = this.clip!;
    const k = this.k;
    if (this.reel && !this.mic && k === 0 && this.tail)
      this.n = steps[(steps.indexOf(this.n) + 1) % steps.length];
    const frame = this.mic ? analyze(this.input) : clip.frames[k];
    const original = this.mic
      ? this.input.slice(0, H)
      : clip.samples.slice(k * H, k * H + H);
    const next = this.mic
      ? undefined
      : clip.frames[(k + 1) % clip.frames.length];
    // Retain the old tail on rank changes. The two Hann halves crossfade over one hop.
    const a =
      this.tail ?? (this.mic ? new Float64Array(L) : synth(frame, this.n));
    this.tail = synth(next ?? frame, this.n);
    this.output = overlap(a, this.tail);
    send({ n: this.n, k, frame, original, output: this.output });
    this.k = this.mic ? k + 1 : (k + 1) % clip.frames.length;
  }
  process(
    input: Float32Array | undefined,
    out: Float32Array,
    send: (t: Tick) => void,
  ) {
    if (!this.playing || (!this.mic && !this.clip)) {
      out.fill(0);
      return;
    }
    for (let j = 0; j < out.length; j++) {
      if (!this.index && !this.mic) this.next(send);
      if (this.mic) this.input[H + this.index] = input?.[j] ?? 0;
      out[j] = this.mic && !this.monitor ? 0 : this.output[this.index];
      if (++this.index === H) {
        this.index = 0;
        if (this.mic) {
          this.next(send);
          this.input.copyWithin(0, H);
        }
      }
    }
  }
}
