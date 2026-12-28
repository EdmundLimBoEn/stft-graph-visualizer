import test from "node:test";
import assert from "node:assert/strict";
import {
  H,
  L,
  hann,
  steps,
  framesFor,
  synth,
  overlap,
  partial,
  analyze,
} from "../src/dsp.ts";
test("periodic Hann sums to unity", () => {
  for (let j = 0; j < H; j++)
    assert.ok(Math.abs(hann[j] + hann[j + H] - 1) < 1e-14);
});
function measure(signal: Float32Array, n: number) {
  const windows = framesFor(signal).map((f) => synth(f, n));
  let energy = 0,
    error = 0,
    ref = 0;
  windows.forEach((w, k) => {
    const hop = overlap(w, windows[(k + 1) % windows.length]);
    hop.forEach((y, j) => {
      const x = signal[k * H + j];
      energy += y * y;
      error += (x - y) ** 2;
      ref += x * x;
    });
  });
  return {
    energy,
    rms: Math.sqrt(error / signal.length),
    snr: 10 * Math.log10(ref / error),
  };
}
test("roundtrip including DC, Nyquist and loop seam", () => {
  const x = Float32Array.from(
    { length: 17 * H },
    (_, j) => 0.2 + 0.1 * (-1) ** j + 0.4 * Math.sin(0.00001 * j * j),
  );
  const { rms } = measure(x, H);
  console.log("RMS", rms);
  assert.ok(rms < 1e-5);
});
test("SNR rises for off-grid tones", () => {
  const x = Float32Array.from({ length: 24 * H }, (_, j) =>
    [177, 391, 623, 799, 1047, 1803, 3821, 7622].reduce(
      (s, f, k) => s + Math.sin((2 * Math.PI * j * f) / 44100 + k) / (k + 3),
      0,
    ),
  );
  let prev = { snr: -Infinity, energy: 0 };
  for (const n of steps) {
    const m = measure(x, n);
    console.log(n, m.snr.toFixed(3), m.energy.toFixed(3));
    assert.ok(m.snr > prev.snr);
    prev = m;
  }
});
test("ranked frequencies, amplitudes, sine phases and filtering", () => {
  const tones = [
    [39, 0.5, -1.7],
    [12, 0.25, 2.3],
    [345, 0.13, 0.8],
  ];
  const x = Float32Array.from({ length: L }, (_, j) =>
    tones.reduce(
      (s, [b, a, p]) => s + a * Math.sin((2 * Math.PI * b * (j - H)) / L + p),
      0,
    ),
  );
  const frame = analyze(x);
  tones.forEach(([b, a, p], j) => {
    const [freq, amp, phase] = partial(frame, j, 48000);
    assert.equal(freq, (b * 48000) / L);
    assert.ok(Math.abs(amp - a) < 1e-6 && Math.abs(phase - p) < 1e-6);
  });
  synth(frame, 1).forEach((v, j) =>
    assert.ok(
      Math.abs(
        v - 0.5 * hann[j] * Math.sin((2 * Math.PI * 39 * (j - H)) / L - 1.7),
      ) < 1e-6,
    ),
  );
});
test("energy and SNR rise across six steps on a 320-tone complex", () => {
  const x = new Float32Array(4 * H);
  for (let b = 1; b <= 320; b++)
    for (let j = 0; j < x.length; j++)
      x[j] +=
        Math.sin((2 * Math.PI * 3 * b * j) / L + b * b) / Math.sqrt(50 * b);
  let prev = { snr: -Infinity, energy: 0 };
  for (const n of steps) {
    const m = measure(x, n);
    console.log("complex", n, m.snr.toFixed(3), m.energy.toFixed(3));
    assert.ok(m.energy > prev.energy && m.snr > prev.snr);
    prev = m;
  }
});

import { Engine } from "../src/engine.ts";
import { demo } from "../src/demo.ts";
test("demo playback changes at the next hop, crossfades, then matches source", () => {
  const samples = demo(44100);
  const clip = { samples, frames: framesFor(samples) };
  const engine = new Engine();
  const options = { playing: true, n: 1, monitor: false, reel: false };
  engine.configure({ ...options, clip });
  const out = new Float32Array(H);
  function render() {
    engine.process(undefined, out, () => {});
    return out.slice();
  }
  const rms = (x: Float32Array) =>
    Math.sqrt(x.reduce((s, y) => s + y * y, 0) / H);
  const one = render();
  const diff = rms(one.map((v, j) => v - samples[j]));
  console.log("demo n=1 RMS", rms(one), "difference to source", diff);
  assert.ok(rms(one) > 0.01 && diff > 0.01);
  engine.configure({ ...options, n: H });
  const transition = render();
  assert.deepEqual(
    transition,
    Float32Array.from(
      overlap(synth(clip.frames[1], 1), synth(clip.frames[2], H)),
    ),
  );
  assert.ok(rms(render().map((v, j) => v - samples[2 * H + j])) < 1e-6);
});
test("reel advances once per loop and wraps to one", () => {
  const engine = new Engine();
  const samples = new Float32Array(H * 2);
  engine.configure({
    clip: { samples, frames: framesFor(samples) },
    playing: true,
    n: 1,
    monitor: false,
    reel: true,
  });
  const seen: number[] = [];
  for (let j = 0; j < 14; j++)
    engine.process(undefined, new Float32Array(H), (t) => seen.push(t.n));
  assert.deepEqual(
    seen,
    [1, 1, 4, 4, 16, 16, 64, 64, 256, 256, 1024, 1024, 1, 1],
  );
});
