/**
 * Downloads Japan municipality list from localgovjp (open data, GSI coordinates).
 * Source: https://github.com/code4fukui/localgovjp
 * Attribution: Geospatial Information Authority of Japan (via localgovjp)
 *
 * Run: npm run build:municipalities
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { toRomaji } from "wanakana";

const SOURCE_URL = "https://code4fukui.github.io/localgovjp/localgovjp.json";

/** Catalog prefecture nameJa -> our slug code */
const PREF_NAME_JA_TO_CODE = {
  北海道: "hokkaido",
  青森県: "aomori",
  岩手県: "iwate",
  宮城県: "miyagi",
  秋田県: "akita",
  山形県: "yamagata",
  福島県: "fukushima",
  茨城県: "ibaraki",
  栃木県: "tochigi",
  群馬県: "gunma",
  埼玉県: "saitama",
  千葉県: "chiba",
  東京都: "tokyo",
  神奈川県: "kanagawa",
  新潟県: "niigata",
  富山県: "toyama",
  石川県: "ishikawa",
  福井県: "fukui",
  山梨県: "yamanashi",
  長野県: "nagano",
  岐阜県: "gifu",
  静岡県: "shizuoka",
  愛知県: "aichi",
  三重県: "mie",
  滋賀県: "shiga",
  京都府: "kyoto",
  大阪府: "osaka",
  兵庫県: "hyogo",
  奈良県: "nara",
  和歌山県: "wakayama",
  鳥取県: "tottori",
  島根県: "shimane",
  岡山県: "okayama",
  広島県: "hiroshima",
  山口県: "yamaguchi",
  徳島県: "tokushima",
  香川県: "kagawa",
  愛媛県: "ehime",
  高知県: "kochi",
  福岡県: "fukuoka",
  佐賀県: "saga",
  長崎県: "nagasaki",
  熊本県: "kumamoto",
  大分県: "oita",
  宮崎県: "miyazaki",
  鹿児島県: "kagoshima",
  沖縄県: "okinawa",
};

/** Hepburn long-vowel macrons for English place names (e.g. Oume → Ōme). */
function macronizeHepburn(name) {
  return name
    .replace(/Ou/g, "Ō")
    .replace(/ou/g, "ō")
    .replace(/Oo/g, "Ō")
    .replace(/oo/g, "ō")
    .replace(/Uu/g, "Ū")
    .replace(/uu/g, "ū")
    .replace(/Aa/g, "Ā")
    .replace(/aa/g, "ā")
    .replace(/Ee/g, "Ē")
    .replace(/ee/g, "ē")
    .replace(/Ii/g, "Ī")
    .replace(/ii/g, "ī");
}

function toEnglishName(nameJa, nameKana) {
  let romaji = toRomaji(nameKana || nameJa).replace(/\s+/g, "").trim();
  if (!romaji) return nameJa;

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  if (nameJa.endsWith("区")) {
    const base = romaji.replace(/ku$/i, "");
    return macronizeHepburn(base ? `${cap(base)} Ward` : cap(romaji));
  }
  if (nameJa.endsWith("市")) {
    return macronizeHepburn(cap(romaji.replace(/shi$/i, "")));
  }
  if (nameJa.endsWith("町")) {
    return macronizeHepburn(cap(romaji.replace(/(machi|cho)$/i, "")));
  }
  if (nameJa.endsWith("村")) {
    return macronizeHepburn(cap(romaji.replace(/mura$/i, "")));
  }
  return macronizeHepburn(cap(romaji));
}

function normalizeCityJa(city) {
  return city.replace(/\s+/g, "");
}

const res = await fetch(SOURCE_URL);
if (!res.ok) throw new Error(`Failed to download: ${res.status}`);
const rows = await res.json();

const municipalities = [];
const skipped = [];

for (const row of rows) {
  const prefectureCode = PREF_NAME_JA_TO_CODE[row.pref?.trim()];
  if (!prefectureCode) {
    skipped.push(row);
    continue;
  }
  const nameJa = normalizeCityJa(row.city);
  const name = toEnglishName(nameJa, row.citykana);
  municipalities.push({
    lgCode: row.lgcode,
    prefectureCode,
    nameJa,
    name,
    latitude: Number.parseFloat(row.lat),
    longitude: Number.parseFloat(row.lng),
  });
}

municipalities.sort((a, b) =>
  a.prefectureCode.localeCompare(b.prefectureCode) || a.nameJa.localeCompare(b.nameJa, "ja"),
);

const outPath = join(dirname(fileURLToPath(import.meta.url)), "../../packages/map/src/regions/municipalities.generated.json");
writeFileSync(outPath, JSON.stringify(municipalities));

console.log(`Wrote ${municipalities.length} municipalities to ${outPath}`);
if (skipped.length) {
  console.warn(`Skipped ${skipped.length} rows (unknown prefecture):`, skipped.slice(0, 3));
}
