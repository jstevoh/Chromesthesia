// Puts the app's own screens, taken by native/apple/store-pictures.sh, under their captions at the sizes
// Apple asks for (roadmap 2.06, PLAN 41):
//   node scripts/native/store-pictures.mjs <folder of screens> <folder for the pictures> [--log]
// With --log a small copy of each goes into the output too, for scripts/native/pictures.mjs: a cloud session can't
// reach the host that keeps GitHub's artifacts.
// Google Play's come from StorePicturesTest.kt: every run of the Android workflow takes those screens, and
// scripts/native/pictures.mjs fetches them. Its banner has the name beside the points, and no screen around it.
// The captions are those of the store page's draft. A change there has to be made here too.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright'); // ships with the cloud sessions; npm i --no-save playwright elsewhere

// Counted, so that the picture never says an old number.
const patches = ['patches', 'app-patches'].flatMap(f => JSON.parse(fs.readFileSync(new URL(`../../native/apple/ChromaKit/Sources/ChromaKit/Resources/${f}.json`, import.meta.url), 'utf8'))).length;

export const CAPTIONS = {
  1: 'Play a picture', 2: 'Point your camera at something', 3: 'Read it like a score', 4: 'Each color is an instrument',
  5: `${patches} patches to start from`, 6: 'Type your own path (it’s just a formula)', 7: 'Add a drone underneath', 8: 'Save it as sound or video', 9: 'Use it as a plug-in',
};
// `screen`: how wide the app's screen stands in the picture. `round`: its corners, as a part of that width.
export const DEVICES = {
  'iPhone-large': { width: 1320, height: 2868, screen: 1130, round: 0.125, text: 92 },
  'iPhone-medium': { width: 1206, height: 2622, screen: 1032, round: 0.125, text: 84 },
  iPad: { width: 2752, height: 2064, screen: 2290, round: 0.012, text: 104 },
  Mac: { width: 2880, height: 1800, screen: 2360, round: 0.009, text: 100 },
  // Google Play takes up to twice as long as wide, and shows 9:16 and 16:9 in more places.
  'Android-phone': { width: 1440, height: 2560, screen: 1016, round: 0.06, text: 96 },
  'Android-tablet': { width: 2560, height: 1440, screen: 1944, round: 0.012, text: 88 },
  'Android-banner': { width: 1024, height: 500, screen: 1024, banner: true },
};

const font = fs.readFileSync(new URL('../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', import.meta.url)).toString('base64');
const page = (device, caption, picture) => `<!doctype html><style>
@font-face { font-family: Geist; font-weight: 400 700; src: url(data:font/woff2;base64,${font}) format("woff2"); }
* { margin: 0; box-sizing: border-box; }
body { width: ${device.width}px; height: ${device.height}px; overflow: hidden; background: #131120; display: flex; flex-direction: column; align-items: center; font-family: Geist; }
h1 { flex: 1; width: 92%; display: flex; align-items: center; justify-content: center; text-align: center; text-wrap: balance; color: #fff; font-size: ${device.text}px; line-height: 1.1; font-weight: 600; letter-spacing: -0.02em; }
img { display: block; width: ${device.screen}px; border-radius: ${device.round * device.screen}px; outline: 3px solid #ffffff38; margin-bottom: ${Math.round(device.height * 0.022)}px; }
</style><h1>${caption}</h1><img src="${picture}">`;
// Play lays a button over a banner's middle when there is a video, and cuts its edges on some screens.
const banner = (device, picture) => `<!doctype html><style>
@font-face { font-family: Geist; font-weight: 400 700; src: url(data:font/woff2;base64,${font}) format("woff2"); }
* { margin: 0; }
body { width: ${device.width}px; height: ${device.height}px; overflow: hidden; }
img { display: block; width: 100%; height: 100%; }
h1 { position: absolute; left: 56px; top: 64px; color: #fff; font: 600 84px/1.05 Geist; letter-spacing: -0.02em; text-shadow: 0 2px 24px #0008; }
</style><img src="${picture}"><h1>Play a<br>picture</h1>`;

/** Width and height of a PNG or a JPEG. */
export function sizeOf(data) {
  if (data.readUInt32BE(0) === 0x89504e47) return [data.readUInt32BE(16), data.readUInt32BE(20)];
  for (let at = 2; at < data.length; at += 2 + data.readUInt16BE(at + 2)) if (data[at + 1] >= 0xc0 && data[at + 1] <= 0xc3) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
  throw new Error('neither a PNG nor a JPEG');
}

if (process.argv[1] === import.meta.filename) {
  const [from, to, log] = process.argv.slice(2);
  if (!from || !to) { console.error('node scripts/native/store-pictures.mjs <folder of screens> <folder for the pictures>'); process.exit(2); }
  fs.mkdirSync(to, { recursive: true });
  const browser = await chromium.launch(), wrong = [];
  for (const file of fs.readdirSync(from).sort()) {
    const [, name, nth, kind] = /^(.+)-(\d)\.(png|jpe?g)$/.exec(file) ?? [], device = DEVICES[name];
    if (!device || !CAPTIONS[nth]) continue;
    const data = fs.readFileSync(path.join(from, file)), [width, height] = sizeOf(data);
    if (width < device.screen) wrong.push(`${file}: ${width} x ${height}, drawn larger than it is. Only a draft.`);
    const tab = await browser.newPage({ viewport: { width: device.width, height: device.height } });
    const picture = `data:image/${kind === 'png' ? 'png' : 'jpeg'};base64,${data.toString('base64')}`;
    await tab.setContent(device.banner ? banner(device, picture) : page(device, CAPTIONS[nth], picture));
    await tab.evaluate(async () => { await document.fonts.ready; await document.images[0].decode(); });
    // Nothing may be cut off: the caption stands clear above the screen, and the screen ends inside.
    const [top, bottom, words] = await tab.evaluate(() => { const i = document.images[0].getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(document.querySelector('h1')); return [i.top, i.bottom, r.getBoundingClientRect().bottom]; });
    if ((!device.banner && words > top - 20) || bottom > device.height) wrong.push(`${file}: ${width} x ${height} does not fit under its caption`);
    // A JPEG, because Apple takes no picture with see-through parts, and a PNG can have them.
    const made = await tab.screenshot({ type: 'jpeg', quality: 95 });
    if (sizeOf(made).join() !== [device.width, device.height].join()) wrong.push(`${file}: came out as ${sizeOf(made).join(' x ')}`);
    fs.writeFileSync(path.join(to, `${name}-${nth}.jpg`), made);
    console.log(`${name}-${nth}.jpg ${device.width} x ${device.height}, ${Math.round(made.length / 1024)} KB`);
    if (log === '--log') {
      const half = 1000 / Math.max(device.width, device.height), size = { width: Math.round(device.width * half), height: Math.round(device.height * half) };
      await tab.setViewportSize(size);
      await tab.setContent(`<!doctype html><style>*{margin:0}</style><img src="data:image/jpeg;base64,${made.toString('base64')}" style="display:block;width:${size.width}px;height:${size.height}px">`);
      await tab.evaluate(() => document.images[0].decode());
      const small = await tab.screenshot({ type: 'jpeg', quality: 75 });
      console.log(`picture ${name}-${nth} of ${small.length} bytes`);
      for (const part of small.toString('base64').match(/.{1,4000}/g)) console.log(`picture ${name}-${nth} ${part}`);
    }
    await tab.close();
  }
  await browser.close();
  for (const line of wrong) console.error(line);
  if (wrong.some(w => !w.endsWith('Only a draft.'))) process.exit(1);
}
