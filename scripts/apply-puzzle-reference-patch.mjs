// Replay only this additive content patch onto a fresh OSS catalogue snapshot.
// Does not upload or activate a release.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const [input, output] = process.argv.slice(2);
assert(input && output && input !== output, 'Usage: node scripts/apply-puzzle-reference-patch.mjs BASELINE_JSON NEW_JSON');
const catalog = JSON.parse(fs.readFileSync(input, 'utf8'));
const patch = JSON.parse(fs.readFileSync(new URL('../content/patches/puzzle-references-20261208.json', import.meta.url), 'utf8'));
for (const key of ['artists', 'artworks', 'images']) {
  for (const record of patch[key]) {
    const existing = catalog[key].find(item => item.id === record.id);
    if (existing) assert.deepEqual(existing, record, 'Existing content changed; merge manually: ' + record.id);
    else catalog[key].push(record);
  }
}
for (const record of patch.holdings) {
  const existing = catalog.holdings.find(item => item.artworkId === record.artworkId && item.venueId === record.venueId);
  if (existing) assert.deepEqual(existing, record, 'Existing holding changed: ' + record.artworkId);
  else catalog.holdings.push(record);
}
catalog.updatedAt = patch.verifiedAt;
fs.writeFileSync(output, JSON.stringify(catalog), { flag: 'wx' });
console.log('Applied four artwork additions without replacing unrelated content.');
