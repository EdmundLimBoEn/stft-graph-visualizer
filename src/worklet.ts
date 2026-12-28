import { Engine } from "./engine";
declare class AudioWorkletProcessor {
  port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processor: typeof AudioWorkletProcessor,
): void;
class Inverse extends AudioWorkletProcessor {
  engine = new Engine();
  constructor() {
    super();
    this.port.onmessage = (e) => this.engine.configure(e.data);
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    this.engine.process(inputs[0]?.[0], outputs[0][0], (tick) =>
      this.port.postMessage(tick),
    );
    return true;
  }
}
registerProcessor("inverse", Inverse);
