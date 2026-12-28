import { framesFor } from "./dsp";
import { demo } from "./demo";
self.onmessage = ({ data }) => {
  const samples = data.samples ?? demo(data.rate);
  self.postMessage({ frames: framesFor(samples), samples });
};
