// Turns the meal-plan HTML (planDocument.ts) into a PDF with headless Chrome.
// On Vercel this uses @sparticuz/chromium; locally it uses the installed
// Google Chrome. Server-only.
import chromium from '@sparticuz/chromium';
import puppeteer, { type Browser } from 'puppeteer-core';

const LOCAL_CHROME = process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : '/usr/bin/google-chrome';

async function launch(): Promise<Browser> {
  if (process.env.VERCEL) {
    return puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
  }
  return puppeteer.launch({ executablePath: process.env.CHROME_PATH || LOCAL_CHROME, headless: true });
}

/** Renders the plan to an A4 PDF. Waits for the font and every photo to load first. */
export async function htmlToPdf(html: string): Promise<Uint8Array> {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 45_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    });
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

/**
 * Downloads each photo and shrinks it to what the PDF actually shows (a card
 * about 7 cm wide), as an inline image. Full-size stock photos made a plan
 * 8–9 MB; this keeps it around 1 MB, so a week's plans fit in one email.
 * A photo that can't be fetched keeps its original link.
 */
export async function shrinkPhotos(photos: Map<string, string | null>): Promise<Map<string, string | null>> {
  const { default: sharp } = await import('sharp');
  const out = new Map<string, string | null>();
  await Promise.all([...photos].map(async ([name, url]) => {
    if (!url) { out.set(name, null); return; }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(String(res.status));
      const small = await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize({ width: 620, height: 384, fit: 'cover' }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
      out.set(name, `data:image/jpeg;base64,${small.toString('base64')}`);
    } catch {
      out.set(name, url);
    }
  }));
  return out;
}
