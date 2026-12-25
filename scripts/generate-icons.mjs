import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

// The UI and every raster brand asset share this source of truth.
const svg = await readFile('public/icons/mark.svg', 'utf8');
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
});
try {
  const page = await browser.newPage();
  for (const size of [16, 32, 48, 128, 512, 1024]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    );
    await page.screenshot({
      path: `public/icons/${size}.png`,
      omitBackground: true,
    });
  }
} finally {
  await browser.close();
}
