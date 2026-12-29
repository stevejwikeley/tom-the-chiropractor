// Checks the remaining landing page under lp/ against the rules that still
// apply after the back-pain and neck-pain Google Ads pages were retired:
//   hidden from search, no site nav, one booking section, CTA prefixes,
//   links that only keep the visitor on the page (or book/call/message),
//   prices/hours/review count matching index.html, safety section present.
// Also asserts the retired /lp/ URLs 301 to /book-online.html.
//
// Run from anywhere: node tests/check-lp.mjs [slug...]
// Exits 1 on any failure.

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.tomthechiropractor.co.uk";

// .gitattributes normalises the repo to CRLF; strip \r so patterns match
// the same on a fresh clone as in a working copy.
const read = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r/g, "");

const PAGES = {
  // Reached by the QR code on the Rothley Park advert, not by an ad,
  // and it has no condition page of its own: source says which page
  // its treatment photos and review text must match.
  golf: {
    prefix: "lp-golf_",
    paid: false,
    source: "conditions/back-pain.html",
    reviewers: ["Mark Tebbatt", "Megan", "Mel"],
  },
};

const RETIRED = ["back-pain", "neck-pain"];

const FACTS = ["£70", "£45", "£200", "9am to 8pm", "9am to 3pm", "19 reviews", "07871 283457"];

const ALLOWED_HREF = [
  /^#/,
  /^tel:\+447871283457$/,
  /^https:\/\/wa\.me\/447871283457$/,
  /^https:\/\/tomthechiro\.neptune\.practicehub\.io\/?$/,
  /^https:\/\/www\.google\.com\/maps[/?]/,
  /^\.\.\/(cookie-policy|privacy-policy|cancellation-policy)\.html$/,
];

let failures = 0;
function check(label, ok) {
  console.log((ok ? "pass  " : "FAIL  ") + label);
  if (!ok) failures++;
}

function checkPage(slug) {
  const cfg = PAGES[slug];
  if (!cfg) { check(`${slug}: known slug`, false); return; }
  const path = `lp/${slug}.html`;
  const exists = existsSync(join(ROOT, path));
  check(`${slug}: file exists`, exists);
  if (!exists) return;

  const html = read(path);
  const body = html.slice(html.indexOf("<body"));
  const url = `${SITE}/lp/${slug}.html`;

  check(`${slug}: noindex`, html.includes('<meta name="robots" content="noindex,follow">'));
  check(`${slug}: canonical`,
    html.includes(`<link rel="canonical" href="${url}">`) &&
    html.includes(`<meta property="og:url" content="${url}">`));
  check(`${slug}: no site nav`, !html.includes("nav__links") && !html.includes("navToggle"));
  check(`${slug}: no schema`, !html.includes("application/ld+json"));
  check(`${slug}: one #book`, (html.match(/id="book"/g) || []).length === 1);

  const ctas = [...html.matchAll(/data-cta="([^"]*)"/g)].map((m) => m[1]);
  const badCtas = ctas.filter((c) => !c.startsWith(cfg.prefix));
  check(`${slug}: cta prefix${badCtas.length ? " (bad: " + badCtas.join(", ") + ")" : ""}`,
    badCtas.length === 0 &&
    ctas.includes(cfg.prefix + "hero") &&
    ctas.includes(cfg.prefix + "sticky-mobile"));

  const hrefs = [...body.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  const badHrefs = hrefs.filter((h) => !ALLOWED_HREF.some((re) => re.test(h)));
  check(`${slug}: links allowed${badHrefs.length ? " (bad: " + badHrefs.join(", ") + ")" : ""}`,
    badHrefs.length === 0);

  const missingFacts = FACTS.filter((f) => !html.includes(f));
  const has60 = html.includes("60 minutes") || html.includes("60-minute");
  check(`${slug}: facts${missingFacts.length ? " (missing: " + missingFacts.join(", ") + ")" : ""}`,
    missingFacts.length === 0 && has60);

  // Each review card must carry the same text as that reviewer's card on
  // index.html or the condition page, so a copy can't pair one person's
  // name with someone else's words.
  const sourcePage = cfg.source || `conditions/${slug}.html`;
  const sources = [read("index.html"), read(sourcePage)];
  const cardRe = /<p class="review-card__text">([^<]*)<\/p>\s*(?:<\/div>\s*)?<p class="review-card__author">([^<]*)<\/p>/g;
  const known = new Map();
  for (const src of sources) for (const m of src.matchAll(cardRe)) known.set(m[2], m[1]);
  const cards = [...html.matchAll(cardRe)];
  const mismatched = cards.filter((m) => known.get(m[2]) !== m[1]).map((m) => m[2]);
  check(`${slug}: review text matches source${mismatched.length ? " (wrong: " + mismatched.join(", ") + ")" : ""}`,
    cards.length === cfg.reviewers.length && mismatched.length === 0);

  const missingReviews = cfg.reviewers.filter((r) => !html.includes(r));
  check(`${slug}: reviews${missingReviews.length ? " (missing: " + missingReviews.join(", ") + ")" : ""}`,
    missingReviews.length === 0);

  check(`${slug}: safety callout`,
    /When I(?:'|&#39;|’)m not the right person/.test(html) && html.includes("A&amp;E"));

  const bookAt = html.indexOf('id="book"');
  // Match the visible link itself: the widget's loader script inside #book
  // contains the same domain, so a bare domain search would pass without it.
  const bookSection = bookAt === -1 ? "" : html.slice(bookAt, html.indexOf("</section>", bookAt));
  check(`${slug}: fallback booking link`,
    /<a href="https:\/\/tomthechiro\.neptune\.practicehub\.io\/?"[^>]*>Open online booking/.test(bookSection));

  // Hero shows Tom's headshot (same as the homepage); the treatment photos
  // sit lower down in the same carousel the condition page uses.
  check(`${slug}: hero is Tom's headshot`,
    /<div class="hero__media[^"]*">\s*<img src="\.\.\/images\/headshots\/1Z5A8513-yellow\.jpg"/.test(html));
  const slidesOf = (src) => [...src.matchAll(/<div class="carousel__slide[^"]*"><img src="([^"]+)"/g)].map((m) => m[1]);
  const lpSlides = slidesOf(html);
  const srcSlides = slidesOf(read(sourcePage));
  check(`${slug}: treatment photo carousel (${lpSlides.length} slides)`,
    lpSlides.length === 3 && lpSlides.join() === srcSlides.join());

  check(`${slug}: scripts`,
    ["../js/cookie-consent.js", "../js/tracking.js", "../js/script.js"]
      .every((s) => html.includes(`<script src="${s}"></script>`)));
}

function checkRetired() {
  const vercel = JSON.parse(read("vercel.json"));
  const redirects = vercel.redirects || [];
  for (const slug of RETIRED) {
    check(`${slug}: page removed`, !existsSync(join(ROOT, `lp/${slug}.html`)));
    for (const source of [`/lp/${slug}.html`, `/lp/${slug}`]) {
      const rule = redirects.find((r) => r.source === source);
      check(`${slug}: ${source} 301s to /book-online.html`,
        !!rule && rule.destination === "/book-online.html" && rule.statusCode === 301);
    }
  }
}

function checkGlobal() {
  check("not in sitemap", !read("sitemap.xml").includes("/lp/") && !read("llms.txt").includes("/lp/"));
  check("index.html facts unchanged",
    ["£70", "£45", "£200", "19 reviews"].every((f) => read("index.html").includes(f)));
}

const slugs = process.argv.slice(2);
const all = slugs.length === 0;
(all ? Object.keys(PAGES) : slugs).forEach(checkPage);
checkRetired();
checkGlobal();

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
