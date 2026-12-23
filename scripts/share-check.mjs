// What a shared link shows, read the way a chat app or search engine reads it: the built
// index.html without running the app, and the picture it names.
//   node scripts/share-check.mjs [distDir]
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://chromesthesia.web.app/';
const dir = path.resolve(process.argv[2] || 'dist');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
const metas = [...html.matchAll(/<meta\b[^>]*>/g)].map(m => attrs(m[0]));
const meta = k => { const all = metas.filter(a => a.name === k || a.property === k); if (all.length > 1) fails.push(`${k} is there ${all.length} times`); return all[0]?.content; };
const fails = [];
const need = (ok, what) => { if (!ok) fails.push(what); };

/** Width and height from a JPEG's frame header; null if it isn't a JPEG. */
function jpegSize(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
  }
  return null;
}

const titles = [...html.matchAll(/<title>([^<]*)<\/title>/g)].map(m => m[1]);
const title = titles[0] || '', description = meta('description') || '';
const canonical = [...html.matchAll(/<link\b[^>]*>/g)].map(m => attrs(m[0])).find(a => a.rel === 'canonical')?.href;
const og = Object.fromEntries(['type', 'site_name', 'url', 'title', 'description', 'image', 'image:type', 'image:width', 'image:height', 'image:alt'].map(k => [k, meta(`og:${k}`)]));
const card = meta('twitter:card'), homeName = meta('apple-mobile-web-app-title') || title;

need(titles.length === 1, `${titles.length} titles`);
need(title.length >= 20 && title.length <= 60, `title is ${title.length} characters; 20 to 60 says what it is and isn't cut`);
need(description.length >= 70 && description.length <= 160, `description is ${description.length} characters, not 70 to 160`);
need(!/\bAI\b/.test(title + description + og.description + og.title), 'the words claim AI, which the app has none of');
need(canonical === SITE && og.url === SITE, `canonical ${canonical}, og:url ${og.url}, not ${SITE}`);
need(og.title === title && og.description === description, 'og:title and og:description differ from the page\'s own');
for (const [k, v] of Object.entries(og)) need(v, `no og:${k}`);
need(card === 'summary_large_image', `twitter:card is ${card}`);
need(homeName.length <= 13, `the Home Screen name is ${homeName.length} characters`);

let image = null;
if (og.image) {
  need(og.image.startsWith(SITE), 'og:image is not a full address on the site');
  // Hosting answers a missing file with the page itself and a 200, so look for the file.
  const file = path.join(dir, og.image.replace(SITE, ''));
  if (!fs.existsSync(file)) fails.push(`og:image names ${path.basename(file)}, which the build does not have`);
  else {
    const bytes = fs.readFileSync(file), size = jpegSize(bytes);
    image = { ...size, KB: Math.round(bytes.length / 1024) };
    need(size, 'og:image is not a JPEG');
    need(size?.width === 1200 && size?.height === 630, `the picture is ${size?.width}x${size?.height}, not 1200x630`);
    need(String(size?.width) === og['image:width'] && String(size?.height) === og['image:height'], 'og:image:width and height are not the picture\'s');
    need(og['image:type'] === 'image/jpeg', `og:image:type is ${og['image:type']}`);
    need(bytes.length < 300 * 1024, `the picture is ${image.KB} KB; some chat apps drop one over 300 KB`);
  }
}
console.log(JSON.stringify({ title, titleLength: title.length, description, descriptionLength: description.length, canonical, homeName, card, og, image }, null, 2));
if (fails.length) { console.error(`FAIL (${fails.length})\n` + fails.join('\n')); process.exit(1); }
console.log('PASS');
