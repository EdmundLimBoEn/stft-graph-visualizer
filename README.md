# Inverse STFT

Play the original synthesized loop or drop an audio file onto the page. Select a rank count or drag the logarithmic slider. Reel Mode starts at one partial and advances after each complete loop. Selecting a count exits Reel Mode. Use headphones before enabling microphone monitoring.

## Running locally

Use Node 22.23 or newer and Bun. Run `bun install --frozen-lockfile`, then `bun run dev`. Build with `npm run build`. Serve the resulting dist directory with `python3 -m http.server 8792 --bind 0.0.0.0 --directory dist`.

AudioWorklet and microphone capture require HTTPS or localhost. Plain HTTP playback uses a ScriptProcessor fallback with the same synthesis engine. Busy main threads can interrupt that fallback. Files stay in the browser. The browser decodes the whole file at the AudioContext rate, then the worker analyzes up to 14 seconds of mono audio from the selected offset. Codec support and maximum file size depend on the browser. Uploaded excerpts have short edge fades and zero padding to a whole hop.

## Signal path

Each 2048-sample frame centers on a 1024-sample hop boundary and wraps around the clip. Analysis takes an unweighted forward radix-2 FFT. Synthesis applies the periodic Hann once, after the inverse FFT. Adjacent halves add to unity. Applying Hann twice without normalization would modulate the output.

Rank positive bins 1 through 1024 by complex magnitude. Each ordinary bin includes its negative-frequency conjugate. Nyquist counts once and has no separate partner. DC is restored only at full rank to preserve the mean without adding an offset to the single-tone stage. The sum in the display describes the oscillatory terms. Table amplitudes use twice the FFT magnitude divided by 2048, except at Nyquist where the factor of two drops out. Phases are sine phases in radians at the frame center. The graph uses logarithmic frequency and elapsed clip time. The horizontal reference corresponds to a fixed log-frequency origin.

Changes take effect at hop boundaries. The previous synthesis tail fades out as the new rank selection fades in. Live input retains two hops and uses the same synthesis path. The demo is an original procedural arrangement generated in the analysis worker.

## Verification

Run `npm test` for the DSP and playback tests. With the build served on port 8792 and Playwright Chromium installed, run `npm run shots` for six playback captures, level checks, and fake microphone verification. Run `node tests/upload.mjs` for a generated WAV, offset change and slider check. The browser scripts accept a URL environment variable.

The 320-tone fixture checks strictly rising energy and SNR. A separate off-grid fixture checks SNR. Time-domain energy can decrease when additional overlapping partials cancel. Full-rank metrics measure Float64 overlap-add against Float32 input before output quantization.
