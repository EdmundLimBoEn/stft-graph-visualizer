import "./style.css";
import { H, steps, overlap, synth } from "./dsp";
import { Engine, type Clip, type Tick, type Settings } from "./engine";
import { el, reset, select, show, resize } from "./view";
import worklet from "./worklet.ts?worker&url";

const ctx = new AudioContext();
const rate = ctx.sampleRate;
const play = el<HTMLButtonElement>("#play"),
  file = el<HTMLInputElement>("#file"),
  offset = el<HTMLInputElement>("#offset");
let n = 64,
  playing = false,
  reel = false,
  monitor = false,
  stream: MediaStream | undefined;
let clip: Clip | undefined,
  current: Tick | undefined,
  decoded: AudioBuffer | undefined,
  worker: Worker | undefined;
let send: (s: Settings) => void;
let node: AudioNode;
let timer = 0;
function status(message = "", delay = 4000) {
  clearTimeout(timer);
  el("#status").textContent = message;
  el("#status").hidden = !message;
  if (delay) timer = window.setTimeout(() => status("", 0), delay);
}
function tick(t: Tick) {
  if (!playing) return;
  if (reel && t.k === 0 && t.n !== n) {
    n = t.n;
    select(n);
  }
  current = t;
  show(t);
}
async function setup() {
  if (ctx.audioWorklet) {
    await ctx.audioWorklet.addModule(worklet);
    const processor = new AudioWorkletNode(ctx, "inverse", {
      outputChannelCount: [1],
    });
    processor.port.onmessage = (e) => tick(e.data);
    send = (s) => processor.port.postMessage(s);
    node = processor;
  } else {
    const processor = ctx.createScriptProcessor(H, 1, 1),
      engine = new Engine();
    processor.onaudioprocess = (e) =>
      engine.process(
        e.inputBuffer.getChannelData(0),
        e.outputBuffer.getChannelData(0),
        tick,
      );
    send = (s) => engine.configure(s);
    node = processor;
  }
  node.connect(ctx.destination);
}
const ready = setup();
function sync(data?: Clip) {
  send?.({ clip: data, reel, n, playing, mic: !!stream, monitor });
  play.setAttribute("aria-label", playing ? "Pause" : "Play");
  el("#play path").setAttribute(
    "d",
    playing ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M7 4L20 12L7 20Z",
  );
  for (const [id, value] of Object.entries({ mic: !!stream, reel, monitor }))
    el("#" + id).setAttribute("aria-pressed", String(value));
  el("#monitor").hidden = !stream;
  el("#monitor").textContent = monitor ? "Monitor on" : "Monitor off";
  el("#source").hidden = !!stream || !decoded;
}
function preview(k: number) {
  if (!clip || stream) return;
  const { frames, samples } = clip;
  current = {
    n,
    k,
    frame: frames[k],
    original: samples.slice(k * H, k * H + H),
    output: overlap(
      synth(frames[k], n),
      synth(frames[(k + 1) % frames.length], n),
    ),
  };
  show(current);
}
function setN(value: number, manual = false) {
  if (manual) reel = false;
  n = value;
  sync();
  select(n);
  if (!playing) preview(current?.k ?? 0);
}
function stopMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = undefined;
  monitor = false;
}
function prepare(samples?: Float32Array) {
  worker?.terminate();
  worker = new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = async ({ data }: { data: Clip }) => {
    await ready;
    stopMic();
    clip = data;
    reset(data.frames, data.frames.length, rate);
    sync(data);
    select(n);
    preview(playing ? 0 : Math.floor(data.frames.length * 0.72));
    play.disabled = false;
    status("");
  };
  worker.onerror = () => status("Analysis failed. Try a different audio file.");
  worker.postMessage({ samples, rate });
}
for (const value of steps) {
  const b = document.createElement("button");
  b.textContent = String(value);
  b.onclick = () => setN(value, true);
  el("#pills").append(b);
}
const slider = el<HTMLInputElement>("#slider");
let scheduled = 0;
slider.oninput = () => {
  cancelAnimationFrame(scheduled);
  scheduled = requestAnimationFrame(() => {
    const value = Math.round(2 ** Number(slider.value));
    if (value !== n || reel) setN(value, true);
  });
};
play.onclick = () => {
  void ctx.resume();
  playing = !playing;
  sync();
};
el("#reel").onclick = () => {
  void ctx.resume();
  if (stream) leaveMic();
  reel = !reel;
  if (reel) {
    playing = true;
    current = undefined;
    n = 1;
    select(n);
    sync(clip);
  } else sync();
};
el("#monitor").onclick = () => {
  monitor = !monitor;
  sync();
};
function leaveMic() {
  stopMic();
  if (clip) {
    reset(clip.frames, clip.frames.length, rate);
    sync(clip);
    preview(0);
  }
}
el("#mic").onclick = async () => {
  if (stream) {
    playing = false;
    leaveMic();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    status("Microphone requires HTTPS or localhost.");
    return;
  }
  try {
    await ctx.resume();
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    await ready;
    stopMic();
    stream = mic;
    monitor = false;
    reel = false;
    playing = true;
    ctx.createMediaStreamSource(mic).connect(node);
    reset([], Math.round((rate * 8) / H), rate);
    sync();
  } catch {
    status("Microphone unavailable. Check browser permissions.");
  }
};
function excerpt() {
  if (!decoded) return;
  const start = Math.round(
    Math.max(0, Math.min(+offset.max, offset.valueAsNumber || 0)) * rate,
  );
  offset.value = String(+(start / rate).toFixed(1));
  const len = Math.min(Math.floor((rate * 14) / H) * H, decoded.length - start);
  const samples = new Float32Array(Math.ceil(len / H) * H);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const data = decoded.getChannelData(c);
    for (let j = 0; j < len; j++)
      samples[j] += data[start + j] / decoded.numberOfChannels;
  }
  for (let j = 0; j < len; j++)
    samples[j] *= Math.min(1, j / 256, (len - 1 - j) / 256);
  prepare(samples);
}
let request = 0;
async function load(f?: File) {
  if (!f) return;
  const id = ++request;
  status("Decoding audio…", 0);
  try {
    const buffer = await ctx.decodeAudioData(await f.arrayBuffer());
    if (id !== request) return;
    decoded = buffer;
    el("#source span").textContent = f.name;
    offset.value = "0";
    offset.max = String(
      Math.max(0, Math.floor((buffer.duration - 14) * 10) / 10),
    );
    excerpt();
  } catch {
    if (id === request) status("Could not decode this file. Try WAV or MP3.");
  }
}
offset.onchange = excerpt;
el("#load").onclick = () => file.click();
file.onchange = () => {
  void load(file.files?.[0]);
  file.value = "";
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  e.preventDefault();
  void load(e.dataTransfer?.files[0]);
};
el("#demo").onclick = () => {
  request++;
  decoded = undefined;
  prepare();
};
new ResizeObserver(() => {
  resize();
  if (current) show(current);
}).observe(el("#plot"));
resize();
select(n);
prepare();
