// Fails a release whose bundled skills carry no stamp, or one that `lim` computes
// differently. Such a copy would look edited, and `lim skills sync` would never update it.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadBundledSkills } = require('../dist/lib/remote-skills.js');
const { readSkill } = require('../dist/lib/skill-stamp.js');

const bad = loadBundledSkills()
  .skills.filter(({ sourceDir }) => {
    const { stamp, digest } = readSkill(sourceDir);
    return stamp?.digest !== digest;
  })
  .map(({ name }) => name);
if (bad.length > 0) {
  console.error(`These bundled skills have no valid stamp: ${bad.join(', ')}`);
  process.exit(1);
}
