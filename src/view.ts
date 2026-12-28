import katex from "katex";
import "katex/dist/katex.min.css";
import { H, partial, steps, type Frame } from "./dsp";
import type { Tick } from "./engine";
export const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const colors = [
  "#fa615e",
  "#f8bf4a",
  "#5ed391",
  "#54b8ed",
  "#b68af3",
  "#f79bc1",
];
const group = (n: number) => steps.findIndex((s) => n <= s);
const labels = ["<i>n</i> = 1", "2–4", "5–16", "17–64", "65–256", "257–1024"];
let n = 64,
  rate = 44100,
  length = 1,
  columns: number[] = [],
  cells: HTMLTableCellElement[][] = [];
const graph = el<HTMLCanvasElement>("#graph").getContext("2d")!;
const dots = el<HTMLCanvasElement>("#dots").getContext("2d")!;
const wave = el<HTMLCanvasElement>("#wave").getContext("2d")!;
let width = 0,
  height = 0,
  strip = 0,
  last = -1;
const ranks = Array.from({ length: H }, (_, j) => colors[group(j + 1)]);
let history: Frame[] = [];
export function reset(frames: Frame[], count: number, sampleRate: number) {
  history = frames.slice();
  length = count;
  rate = sampleRate;
  last = -1;
}
export function select(value: number) {
  n = value;
  const idx = group(n);
  document.documentElement.style.setProperty("--accent", colors[idx]);
  document.documentElement.style.setProperty("--pct", Math.log2(n) * 10 + "%");
  el("#step").textContent = idx + 1 + "/6";
  el("#caption").textContent = "↓ " + n + " sine wave" + (n === 1 ? "" : "s");
  el("output").textContent = String(n);
  el<HTMLInputElement>("#slider").value = String(Math.log2(n));
  el("#legend").innerHTML = labels
    .slice(0, idx + 1)
    .map((s, j) => `<span style="--color:${colors[j]}">${s}</span>`)
    .join("");
  for (const b of document.querySelectorAll("#pills button"))
    b.setAttribute("aria-pressed", String(Number(b.textContent) === n));
  const opts = { displayMode: false, output: "html" as const };
  katex.render(
    String.raw`y(t)=\sum\limits_k w(t-k\hbar)\sum\limits_{n=1}^{${n}}a_{kn}\sin\!\left(2\pi f_{kn}(t-k\hbar)+\varphi_{kn}\right)`,
    el("#formula"),
    opts,
  );
  katex.render(
    String.raw`w(t)=\cos^2\!\frac{\pi t}{2\hbar},\ \ |t|<\hbar\qquad \hbar=\frac{1024}{${rate}}`,
    el("#window"),
    opts,
  );
  columns =
    n <= 5 ? Array.from({ length: n }, (_, j) => j + 1) : [1, 2, 3, 4, 0, n];
  const table = el<HTMLTableElement>("table");
  table.replaceChildren();
  cells = ["n", "f", "a", "φ"].map((label, row) => {
    const tr = table.insertRow();
    tr.insertCell().textContent = label;
    return columns.map((col) => {
      const td = tr.insertCell();
      if (!col) {
        td.className = "dots";
        td.textContent = "⋯";
      } else if (!row) td.textContent = String(col);
      return td;
    });
  });
  last = -1;
}
function size(c: CanvasRenderingContext2D) {
  const { clientWidth: w, clientHeight: h } = c.canvas,
    d = devicePixelRatio;
  c.canvas.width = Math.round(w * d);
  c.canvas.height = Math.round(h * d);
  c.scale(d, d);
  return [w, h];
}
export function resize() {
  [width, height] = size(graph);
  size(dots);
  strip = size(wave)[1];
  last = -1;
}
function grid() {
  graph.clearRect(0, 0, width, height);
  graph.fillStyle = "#292b2f";
  const cols = width > 560 ? 14 : 7;
  for (let j = 1; j <= cols; j++)
    graph.fillRect(Math.round(((width - 1) * j) / cols), 0, 1, height);
  for (let j = -6; j <= 2; j++)
    graph.fillRect(0, Math.round(height * (0.714 + j * 0.107)), width, 1);
  graph.fillStyle = "#a3a5a9";
  graph.fillRect(0, 0, 1.3, height);
  graph.fillRect(0, Math.round(height * 0.714), width, 1.2);
}
const y = (bin: number) => height * (0.98 - (0.96 * Math.log2(bin)) / 10);
function trail(f: Frame, k: number) {
  const dx = width / length;
  for (let j = n - 1; j >= 0; j--) {
    const b = f.bins[j],
      amp = Math.hypot(f.r[b], f.i[b]) / H;
    graph.globalAlpha =
      j < 4
        ? 0.84
        : Math.min(0.82, 0.055 + Math.sqrt(amp) * 6) * Math.min(1, 100 / b);
    if (j === n - 1 || ranks[j] !== ranks[j + 1]) graph.fillStyle = ranks[j];
    const h = j < 4 ? 2.2 : j < 16 ? 1.6 : 1;
    graph.fillRect(k * dx, y(b) - h / 2, dx + 0.25, h);
  }
  graph.globalAlpha = 1;
}
let repaint = 0;
function redrawBefore(end: number) {
  graph.canvas.setAttribute("aria-busy", "true");
  const start = performance.now();
  while (end > 0) {
    end--;
    if (history[end]) trail(history[end], end);
    if (performance.now() - start > 4) {
      repaint = requestAnimationFrame(() => redrawBefore(end));
      return;
    }
  }
  graph.canvas.setAttribute("aria-busy", "false");
}
export function show(t: Tick) {
  const k = t.k % length,
    f = t.frame;
  history[k] = f;
  if (last > k) last = -1;
  if (last === -1) {
    cancelAnimationFrame(repaint);
    grid();
    redrawBefore(k);
    last = k - 1;
  }
  for (let j = last + 1; j <= k; j++) if (history[j]) trail(history[j], j);
  last = k;
  dots.clearRect(0, 0, width, height);
  for (let j = n - 1; j >= 0; j--) {
    const b = f.bins[j],
      x = ((k + 0.5) * width) / length;
    dots.fillStyle = ranks[j];
    const radius = j < 4 ? 4.7 : j < 16 ? 1.8 : 1;
    if (j < 4) {
      dots.globalAlpha = 0.22;
      dots.beginPath();
      dots.arc(x, y(b), 10, 0, 7);
      dots.fill();
    }
    dots.globalAlpha = j < 4 ? 1 : j < 64 ? 0.85 : 0.13;
    dots.beginPath();
    dots.arc(x, y(b), radius, 0, 7);
    dots.fill();
  }
  wave.clearRect(0, 0, width, strip);
  wave.fillStyle = "#a3a5a9";
  wave.fillRect(0, 0, 1.3, strip);
  let peak = 0.32;
  for (let j = 0; j < H; j++)
    peak = Math.max(peak, Math.abs(t.original[j]), Math.abs(t.output[j]));
  for (const data of [t.original, t.output]) {
    wave.strokeStyle = data === t.original ? "#797b8088" : ranks[n - 1];
    wave.lineWidth = data === t.original ? 2.5 : 1.35;
    wave.beginPath();
    for (let j = 0; j < H; j++)
      wave.lineTo(
        (j * width) / (H - 1),
        strip * (0.5 - (0.47 * data[j]) / peak),
      );
    wave.stroke();
  }
  el("#frame").textContent = String(t.k);
  columns.forEach((col, j) => {
    if (!col) return;
    const [freq, a, p] = partial(f, col - 1, rate);
    cells[1][j].textContent = freq.toFixed(freq >= 1e4 ? 0 : 1);
    cells[2][j].textContent =
      a < 0.0001 && a > 0 ? a.toExponential(0) : a.toFixed(4).replace(/^0/, "");
    cells[3][j].textContent = p.toFixed(2);
  });
}
