// Regenerates the example project files in examples/ from the synthetic sample code.
// Run with: npm run seed
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSamples } from '../src/domain/samples';
import { toProjectFile } from '../src/domain/serialize';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'examples');
mkdirSync(outDir, { recursive: true });

for (const sample of buildSamples()) {
  const file = join(outDir, `${sample.slug}.pixelforge.json`);
  writeFileSync(file, toProjectFile(sample.name, sample.doc) + '\n');
  console.log(`wrote examples/${sample.slug}.pixelforge.json`);
}
