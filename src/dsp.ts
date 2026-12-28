export const H = 1024,
  L = 2 * H;
export const steps = [1, 4, 16, 64, 256, 1024];
export const hann = Float64Array.from(
  { length: L },
  (_, j) => Math.sin((Math.PI * j) / L) ** 2,
);
const cos = Float64Array.from(hann, (_, j) => Math.cos((2 * Math.PI * j) / L));
const sin = Float64Array.from(hann, (_, j) => Math.sin((2 * Math.PI * j) / L));

function fft(r: Float64Array, i: Float64Array, inverse = false) {
  for (let a = 1, b = 0; a < L; a++) {
    let bit = H;
    while (b & bit) {
      b ^= bit;
      bit >>= 1;
    }
    b ^= bit;
    if (a < b) {
      [r[a], r[b]] = [r[b], r[a]];
      [i[a], i[b]] = [i[b], i[a]];
    }
  }
  for (let size = 2; size <= L; size *= 2) {
    for (let start = 0; start < L; start += size) {
      for (let j = 0; j < size / 2; j++) {
        const a = start + j,
          b = a + size / 2,
          k = (j * L) / size,
          c = cos[k],
          s = inverse ? sin[k] : -sin[k];
        const x = c * r[b] - s * i[b],
          y = c * i[b] + s * r[b];
        r[b] = r[a] - x;
        i[b] = i[a] - y;
        r[a] += x;
        i[a] += y;
      }
    }
  }
  if (inverse)
    for (let j = 0; j < L; j++) {
      r[j] /= L;
      i[j] /= L;
    }
}

export function analyze(input: Float32Array) {
  const r = Float64Array.from(input),
    i = new Float64Array(L);
  fft(r, i);
  const power = r.map((x, j) => x * x + i[j] * i[j]);
  const bins = Uint16Array.from({ length: H }, (_, j) => j + 1).sort(
    (a, b) => power[b] - power[a],
  );
  return { r: r.slice(0, H + 1), i: i.slice(0, H + 1), bins };
}
export type Frame = ReturnType<typeof analyze>;
export function partial(frame: Frame, rank: number, rate: number) {
  const b = frame.bins[rank],
    x = frame.r[b],
    y = frame.i[b];
  // The FFT starts half a frame before the sine's time origin.
  const p = Math.atan2(y, x) + Math.PI / 2 + (b % 2) * Math.PI;
  return [
    (b * rate) / L,
    Math.hypot(x, y) / (b === H ? L : H),
    Math.atan2(Math.sin(p), Math.cos(p)),
  ];
}
export function synth(frame: Frame, n: number) {
  const r = new Float64Array(L),
    i = new Float64Array(L);
  if (n === H) r[0] = frame.r[0];
  for (let j = 0; j < n; j++) {
    const b = frame.bins[j];
    r[L - b] = r[b] = frame.r[b];
    i[L - b] = -(i[b] = frame.i[b]);
  }
  fft(r, i, true);
  for (let j = 0; j < L; j++) r[j] *= hann[j];
  return r;
}
export function framesFor(data: Float32Array) {
  if (!data.length || data.length % H) throw Error("Expected whole hops");
  const frames: Frame[] = [];
  for (let k = 0; k < data.length; k += H) {
    const input = new Float32Array(L);
    input.set(data.subarray(k ? k - H : data.length - H, k || data.length));
    input.set(data.subarray(k, k + H), H);
    frames.push(analyze(input));
  }
  return frames;
}
export function overlap(a: Float64Array, b: Float64Array) {
  const out = new Float64Array(H);
  for (let j = 0; j < H; j++) out[j] = a[j + H] + b[j];
  return out;
}
