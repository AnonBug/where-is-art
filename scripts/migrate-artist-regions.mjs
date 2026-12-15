// Replay against a fresh complete OSS catalogue; never rebuild from stale local content.
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const regions = ["china", "western", "japan", "russia"];
export function directoryRegion(artist) {
  if (artist.category === "china") return "china";
  if (regions.includes(artist.directoryRegion)) return artist.directoryRegion;
  const country = String(artist.countryLabel || "").trim();
  if (/^日本/.test(country)) return "japan";
  if (/^(俄国|俄罗斯|苏联)/.test(country)) return "russia";
  return "western";
}
export function migrateArtistRegions(catalog) {
  assert(Array.isArray(catalog.artists));
  return {
    ...catalog,
    artists: catalog.artists.map((artist) =>
      artist.category === "china"
        ? artist
        : { ...artist, directoryRegion: directoryRegion(artist) },
    ),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const [source, target, planPath] = process.argv.slice(2);
  assert(
    source && target && planPath,
    "Usage: node scripts/migrate-artist-regions.mjs CATALOG OUTPUT PLAN",
  );
  const before = JSON.parse(await fs.readFile(source, "utf8"));
  const after = migrateArtistRegions(before);
  const changed = after.artists
    .filter((a, i) => JSON.stringify(a) !== JSON.stringify(before.artists[i]))
    .map((a) => a.id);
  await fs.writeFile(target, JSON.stringify(after));
  await fs.writeFile(planPath, JSON.stringify({ artists: changed }, null, 2));
  console.log(
    JSON.stringify(
      {
        changed: changed.length,
        regions: Object.fromEntries(
          regions.map((id) => [
            id,
            after.artists.filter(
              (a) => a.directoryVisible !== false && directoryRegion(a) === id,
            ).length,
          ]),
        ),
      },
      null,
      2,
    ),
  );
}
