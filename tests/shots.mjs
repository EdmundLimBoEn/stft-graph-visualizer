import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const errors = [];
try {
  await Promise.all(
    [
      ["mobile", 390, 844],
      ["desktop", 1280, 800],
    ].map(async ([label, width, height]) => {
      const page = await browser.newPage({
        viewport: { width, height },
        isMobile: label === "mobile",
      });
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(e.message);
      });
      await page.addInitScript(() => {
        const connect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (dest, ...rest) {
          if (dest === this.context.destination) {
            const a = this.context.createAnalyser();
            connect.call(this, a);
            window.level = () => {
              const buf = new Float32Array(a.fftSize);
              a.getFloatTimeDomainData(buf);
              return Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length);
            };
          }
          return connect.call(this, dest, ...rest);
        };
      });
      await page.goto(process.env.URL || "http://127.0.0.1:8792");
      await page.click("#play", { timeout: 5000 });
      for (const [n, k] of [
        [4, 155],
        [64, 213],
        [1024, 276],
      ]) {
        await page
          .getByRole("button", { name: String(n), exact: true })
          .click();
        await page.waitForFunction(
          (k) => +document.querySelector("#frame").textContent >= k,
          k,
          { timeout: 12000 },
        );
        await page.waitForTimeout(120);
        await page.waitForSelector('#graph[aria-busy="false"]');
        await page.screenshot({ path: "shots/" + label + "-" + n + ".png" });
        const result = await page.evaluate(() => [
          level(),
          document.body.scrollWidth,
          document.body.scrollHeight,
        ]);
        console.log(label, n, result);
        assert.ok(
          result[0] > 0.001 && result[1] <= width && result[2] <= height,
        );
      }
      await page.click("#reel");
      await page.waitForTimeout(250);
      assert.equal(await page.textContent("#step"), "1/6");
      if (label === "desktop" && !process.env.URL) {
        await page.click("#mic");
        await page.waitForSelector("#monitor", { timeout: 3000 });
        await page.waitForTimeout(500);
        assert.equal(await page.evaluate(() => level()), 0);
        await page.click("#monitor");
        await page.waitForFunction(() => level() > 0.0001, null, {
          timeout: 3000,
        });
        console.log(
          "mic muted then monitored",
          await page.evaluate(() => level()),
        );
        await page.click("#mic");
      }
      await page.close();
    }),
  );
} finally {
  await browser.close();
  console.log("browser errors", errors);
}
assert.deepEqual(errors, []);
