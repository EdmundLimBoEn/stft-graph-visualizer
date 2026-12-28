import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(process.env.URL || "http://localhost:8792");
  await page.click("#play");
  await page.waitForFunction(
    () => +document.querySelector("#frame").textContent < 50,
  );
  await page.locator("#slider").evaluate((el) => {
    el.value = "7";
    el.dispatchEvent(new Event("input"));
  });
  await page.waitForFunction(
    () => document.querySelector("output").textContent === "128",
  );
  await page.waitForTimeout(200);
  await page.click("#play");
  const rate = 22050,
    size = rate * 16 * 2,
    wav = Buffer.alloc(44 + size);
  wav.write("RIFF");
  wav.writeUInt32LE(36 + size, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++)
    wav.writeInt16LE(
      15000 * Math.sin((2 * Math.PI * i * (i < rate * 11 ? 440 : 880)) / rate),
      44 + i * 2,
    );
  await page.setInputFiles("#file", {
    name: "tones.wav",
    mimeType: "audio/wav",
    buffer: wav,
  });
  const freq = () =>
    Number(
      document.querySelector("tr:nth-child(2) td:nth-child(2)").textContent,
    );
  await page.waitForSelector("#offset");
  console.log("WAV initial", await page.evaluate(freq));
  assert.ok(Math.abs((await page.evaluate(freq)) - 440) < 15);
  await page.fill("#offset", "2");
  await page.press("#offset", "Enter");
  await page.waitForFunction(
    () =>
      +document.querySelector("tr:nth-child(2) td:nth-child(2)").textContent >
      800,
  );
  console.log("WAV offset", await page.evaluate(freq));
  assert.ok(Math.abs((await page.evaluate(freq)) - 880) < 15);
  await page.click("#demo");
  await page.waitForSelector("#offset", { state: "hidden" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
