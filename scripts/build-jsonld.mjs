// Writes each page's JSON-LD block from the page's own head, so the structured data says what the meta tags say.
// index.html gets a Person, about.html a ProfilePage about that Person, and each project-*.html an Article dated by the commit that added the page.
// Run from the site root after changing a page's title, description, canonical URL or image: node scripts/build-jsonld.mjs
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const SITE = 'https://www.alexcheung.info/';
const PERSON = {
  '@type': 'Person',
  name: 'Alex Cheung',
  jobTitle: 'Identity Professional',
  url: SITE,
  image: `${SITE}images/headshot-640.jpg`,
  sameAs: ['https://www.linkedin.com/in/alex-cheung-878632290', 'https://github.com/RubiksTwist'],
};
const AUTHOR = { '@type': 'Person', name: PERSON.name, url: SITE };
const BLOCK = /\r?\n<script type="application\/ld\+json">[\s\S]*?<\/script>/;

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const meta = (html, attr) => {
  const value = html.match(new RegExp(`<meta ${attr} content="([^"]*)"`))?.[1];
  if (value === undefined) throw new Error(`missing <meta ${attr}>`);
  return decode(value);
};
const firstCommitDate = (page) => {
  const dates = execFileSync('git', ['log', '--diff-filter=A', '--follow', '--format=%cs', '--', page], { encoding: 'utf8' }).trim().split('\n');
  if (!dates.at(-1)) throw new Error(`${page} has no commit yet; commit it before running this script`);
  return dates.at(-1);
};

function graphFor(page, html) {
  const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (page === 'index.html') return { '@context': 'https://schema.org', ...PERSON };
  if (page === 'about.html') return { '@context': 'https://schema.org', '@type': 'ProfilePage', url, mainEntity: PERSON };
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: meta(html, 'property="og:title"').replace(/ - Alex Cheung$/, ''),
    description: meta(html, 'name="description"'),
    image: meta(html, 'property="og:image"'),
    url,
    mainEntityOfPage: url,
    datePublished: firstCommitDate(page),
    author: AUTHOR,
  };
}

const pages = readdirSync('.').filter((name) => name === 'index.html' || name === 'about.html' || /^project-.+\.html$/.test(name)).sort();
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const json = JSON.stringify(graphFor(page, html), null, 2).replace(/</g, '\\u003c').replace(/\n/g, eol);
  const block = `${eol}<script type="application/ld+json">${eol}${json}${eol}</script>`;
  const next = BLOCK.test(html) ? html.replace(BLOCK, () => block) : html.replace(`${eol}</head>`, () => `${block}${eol}</head>`);
  if (!next.includes(block)) throw new Error(`${page}: could not place the JSON-LD block`);
  if (next !== html) writeFileSync(page, next);
  console.log(`${page}: ${next === html ? 'unchanged' : 'written'}`);
}
