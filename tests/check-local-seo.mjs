// Checks the local-search facts stay consistent across the homepage,
// areas page, sitemap and llms.txt, and that tracking / booking files
// still load the same scripts.
//
// Run from anywhere: node tests/check-local-seo.mjs
// Exits 1 on any failure.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r/g, "");

const FACTS = [
  "The Work Lounge, 1 Beehive Lane",
  "LE11 2FJ",
  "07871 283457",
  "9am to 8pm",
  "9am to 3pm",
  "£70",
  "£45",
];

const VILLAGES = [
  "Shepshed",
  "Hathern",
  "Quorn",
  "Barrow upon Soar",
  "Mountsorrel",
  "East Leake",
  "Wymeswold",
  "Sutton Bonington",
  "Kegworth",
  "Coalville",
  "Whitwick",
];

let failures = 0;
function check(label, ok) {
  console.log((ok ? "pass  " : "FAIL  ") + label);
  if (!ok) failures++;
}

function jsonLdBlocks(html) {
  const blocks = [];
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let match;
  while ((match = re.exec(html))) {
    blocks.push(JSON.parse(match[1]));
  }
  return blocks;
}

function clinicFrom(blocks) {
  return blocks.find((block) => {
    const type = block["@type"];
    return type === "LocalBusiness" ||
      type === "MedicalClinic" ||
      (Array.isArray(type) && (type.includes("LocalBusiness") || type.includes("MedicalClinic")));
  });
}

const home = read("index.html");
const areas = read("areas-covered.html");
const llms = read("llms.txt");
const sitemap = read("sitemap.xml");
const book = read("book-online.html");
const thanks = read("thank-you.html");

check("homepage keeps cookie-consent.js", home.includes('src="js/cookie-consent.js"'));
check("homepage keeps tracking.js", home.includes('src="js/tracking.js"'));
check("areas page keeps cookie-consent.js", areas.includes('src="js/cookie-consent.js"'));
check("areas page keeps tracking.js", areas.includes('src="js/tracking.js"'));
check("book-online.html keeps cookie-consent.js", book.includes("js/cookie-consent.js"));
check("thank-you.html keeps tracking.js", thanks.includes("js/tracking.js"));
check("areas page keeps the PracticeHub widget", areas.includes("ph_online_bookings_widget"));
check("homepage keeps the PracticeHub widget", home.includes("ph_online_bookings_widget"));

for (const fact of FACTS) {
  check(`homepage mentions ${fact}`, home.includes(fact));
  check(`areas page mentions ${fact}`, areas.includes(fact) || (fact === "07871 283457" && areas.includes("+44 7871 283457")));
}

check("llms.txt hours are Monday 9am-8pm", llms.includes("Monday 9am-8pm"));
check("llms.txt hours are Saturday 9am-3pm", llms.includes("Saturday 9am-3pm"));
check("llms.txt no longer has the old 7pm hours", !llms.includes("9am-7pm"));
check("sitemap lists the areas page", sitemap.includes("https://www.tomthechiropractor.co.uk/areas-covered.html"));
check("homepage links to the areas page", home.includes('href="areas-covered.html"'));

for (const village of VILLAGES) {
  check(`areas page covers ${village}`, areas.includes(village));
  check(`llms.txt covers ${village}`, llms.includes(village));
}

check("no thin village doorway pages", !existsSync(join(ROOT, "areas")));
if (existsSync(join(ROOT, "areas"))) {
  const leftover = readdirSync(join(ROOT, "areas")).filter((name) => name.endsWith(".html"));
  check("areas/ has no html pages", leftover.length === 0);
}

let homeLd;
let areasLd;
try {
  homeLd = jsonLdBlocks(home);
  check("homepage JSON-LD parses", true);
} catch (err) {
  check("homepage JSON-LD parses", false);
  console.log(err.message);
}
try {
  areasLd = jsonLdBlocks(areas);
  check("areas JSON-LD parses", true);
} catch (err) {
  check("areas JSON-LD parses", false);
  console.log(err.message);
}

if (homeLd) {
  const clinic = clinicFrom(homeLd);
  check("homepage has LocalBusiness/MedicalClinic schema", Boolean(clinic));
  if (clinic) {
    check("homepage schema name", clinic.name === "Tom the Chiropractor");
    check("homepage schema phone", clinic.telephone === "+447871283457");
    check("homepage schema postcode", clinic.address?.postalCode === "LE11 2FJ");
    check("homepage schema geo", Boolean(clinic.geo?.latitude && clinic.geo?.longitude));
    check("homepage schema priceRange", clinic.priceRange === "£45-£70");
    check("homepage schema url", clinic.url === "https://www.tomthechiropractor.co.uk/");
    check("homepage schema Saturday closes 15:00",
      (clinic.openingHoursSpecification || []).some((row) => row.dayOfWeek === "Saturday" && row.closes === "15:00"));
    const served = (clinic.areaServed || []).map((place) => place.name);
    for (const village of VILLAGES) {
      check(`homepage schema areaServed includes ${village}`, served.includes(village));
    }
    check("homepage schema does not use invalid Chiropractic type",
      clinic["@type"] !== "Chiropractic" && clinic["@type"] !== "Chiropractor");
  }
}

if (areasLd) {
  const clinic = clinicFrom(areasLd);
  check("areas page has LocalBusiness/MedicalClinic schema", Boolean(clinic));
  if (clinic) {
    check("areas schema @id matches homepage clinic", clinic["@id"] === "https://www.tomthechiropractor.co.uk/#clinic");
    check("areas schema postcode", clinic.address?.postalCode === "LE11 2FJ");
    check("areas schema Saturday closes 15:00",
      (clinic.openingHoursSpecification || []).some((row) => row.dayOfWeek === "Saturday" && row.closes === "15:00"));
  }
}

if (failures) {
  console.log(`FAILED (${failures})`);
  process.exit(1);
}
console.log("PASS: local SEO facts are consistent");
