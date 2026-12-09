// Scrapes every <pre><code> block from the Coypu FLOSS docs into test/fixtures/snippets/.
// Usage: node scripts/scrape-snippets.mjs
import { mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = 'https://lucretiomsp.github.io/musicwithpharo/coypuFloss/';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures', 'snippets');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(html) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m);
}

async function pageList() {
  const nav = await (await fetch(BASE + 'coypu-nav.js')).text();
  return [...new Set(nav.match(/[a-z0-9-]+\.html/g))].sort();
}

async function main() {
  await mkdir(OUT, { recursive: true });
  for (const f of await readdir(OUT)) if (f.endsWith('.st')) await rm(path.join(OUT, f));

  let total = 0;
  for (const page of await pageList()) {
    const res = await fetch(BASE + page);
    if (!res.ok) { console.warn(`skip ${page}: ${res.status}`); continue; }
    const html = await res.text();
    const blocks = [...html.matchAll(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/g)];
    let i = 0;
    for (const [, body] of blocks) {
      const code = decode(body).trimEnd() + '\n';
      i++;
      const name = `${page.replace(/\.html$/, '')}-${String(i).padStart(3, '0')}.st`;
      await writeFile(path.join(OUT, name), code);
    }
    total += i;
    console.log(`${page}: ${i} snippets`);
  }
  console.log(`total: ${total}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
