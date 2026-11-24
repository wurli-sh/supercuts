import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const recipes = (await readdir(join(root, 'recipes'))).filter(name => name.endsWith('.json')).sort();
assert.equal(recipes.length, 10, 'There must be ten concepts');
const hashes = new Set<string>();
let checks = 0;
for (const file of recipes) {
  const id = file.slice(0, -5);
  const recipe = JSON.parse(await readFile(join(root, 'recipes', file), 'utf8'));
  const build = JSON.parse(await readFile(join(root, 'build', id, 'build.json'), 'utf8'));
  const report = JSON.parse(await readFile(join(root, 'build', id, 'check.json'), 'utf8'));
  assert.equal(recipe.title, build.title);
  assert.equal(report.direction, recipe.title);
  assert.equal(report.ok, true, `${id} has failed checks`);
  assert.equal(report.checks.length, 5);
  for (const check of report.checks) { assert.equal(check.ok, true, `${id}: ${check.check}`); checks++; }
  for (const part of ['mark', 'mark-grid', 'wordmark', 'lockup', 'lockup-stacked']) {
    const svg = await readFile(join(root, 'build', id, `${part}.svg`), 'utf8');
    assert(svg.includes('<svg') && svg.includes('<path') && svg.includes('viewBox='));
    assert(!svg.includes('<text'), 'Logo lettering must be outlined');
    const digest = createHash('sha256').update(svg).digest('hex');
    if (report.checkedAssetSha256[`${part}.svg`]) assert.equal(digest, report.checkedAssetSha256[`${part}.svg`], `${id}: checked asset changed`);
    if (part === 'mark') hashes.add(digest);
  }
  for (const license of Object.values(build.fonts) as string[]) {
    const text = await readFile(join(root, 'LICENSES', license.split('/').at(-1)!), 'utf8');
    assert(text.includes('SIL OPEN FONT LICENSE'), `${id} is missing its font license`);
  }
  assert((await stat(join(root, 'previews', `${id}.png`))).size > 1000);
}
assert.equal(hashes.size, 10, 'Every mark must differ');
for (const file of ['supercuts-10-logo-ideas.pdf', 'logo-directions-book.pdf']) {
  const pdf = await readFile(join(root, file));
  assert.equal(pdf.subarray(0,5).toString(), '%PDF-');
}
const png = await readFile(join(root, 'supercuts-10-logo-ideas.png'));
assert.equal(png.subarray(1,4).toString(), 'PNG');
assert(png.readUInt32BE(16) >= 1480);
console.log(`Verified 10 distinct vector concepts, ${checks} recorded design checks, font licenses, previews and both PDFs.`);
