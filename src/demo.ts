import { H } from "./dsp.ts";
export function demo(rate: number) {
  const data = new Float32Array(Math.round((8 * rate) / H) * H);
  const chords = [
    [45, 52, 60, 64, 71],
    [41, 48, 57, 60, 67],
    [48, 55, 59, 64, 67],
    [43, 50, 57, 62, 71],
  ];
  const melody = [
    76, 0, 79, 81, 0, 76, 72, 74, 76, 72, 0, 67, 69, 0, 72, 74, 79, 0, 76, 74,
    72, 0, 67, 71, 74, 79, 0, 81, 83, 79, 74, 71,
  ];
  let seed = 1234,
    last = 0;
  const tau = 2 * Math.PI;
  function note(
    beat: number,
    key: number,
    gain: number,
    duration: number,
    brightness: number,
  ) {
    const start = Math.round((beat * data.length) / 32),
      omega = tau * 440 * 2 ** ((key - 69) / 12);
    for (let j = 0; j < duration * rate; j++) {
      const t = j / rate,
        x = omega * t;
      let v = Math.sin(x);
      for (let m = 2; m <= 9; m++)
        v += (brightness * Math.sin(x * m + 0.08 * m) * Math.exp(-m * t)) / m;
      data[(start + j) % data.length] +=
        gain *
        v *
        Math.min(1, t * 150, (duration - t) * 30) *
        Math.exp((-2 * t) / duration);
    }
  }
  chords.forEach((chord, c) => {
    chord.forEach((key, i) =>
      note(c * 8 + i * 0.09, key, i ? 0.082 : 0.18, 1.98, 0.7),
    );
    note(c * 8 + 4.5, chord[0], 0.15, 0.72, 0.6);
  });
  melody.forEach((key, b) => {
    if (key) {
      note(b, key, 0.215, 0.54, 1);
      note(b + 1.5, key, 0.045, 0.45, 0.6);
    }
    for (let j = 0; j < rate * 0.32; j++) {
      const t = j / rate,
        noise = (seed = (seed * 16807) % 2147483647) / 1073741824 - 1;
      let v = (noise - last) * 0.065 * Math.exp(-t * (b % 2 ? 62 : 128));
      last = noise;
      if (b % 4 === 0 || b % 8 === 3)
        v +=
          0.32 *
          Math.sin(tau * (52 * t - 1.9 * Math.exp(-75 * t))) *
          Math.exp(-13 * t);
      if (b % 4 === 2)
        v += (0.16 * noise + 0.08 * Math.sin(1150 * t)) * Math.exp(-23 * t);
      data[(Math.round((b * data.length) / 32) + j) % data.length] +=
        v * Math.min(1, t * 900, (0.32 - t) * 80);
    }
  });
  return data;
}
