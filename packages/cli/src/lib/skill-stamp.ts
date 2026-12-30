import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { listRelativeFiles } from './skills';

/** Written into every SKILL.md by scripts/stamp-skills.mjs of limrun-inc/skills. */
const STAMP = /^metadata:\n  version: "(\d+)"\n  digest: "([0-9a-f]+)"\n/m;

export interface SkillContent {
  /** What limrun-inc/skills released; absent from skills released before stamps. */
  stamp?: { version: number; digest: string };
  /** The digest of the files as they are now. */
  digest: string;
}

/**
 * - `edited`: the files no longer match their own stamp.
 * - `newer`: from a later release than the one compared with.
 */
export type SkillState = 'current' | 'outdated' | 'edited' | 'newer';

/**
 * Reads a skill directory. The digest must match the one that limrun-inc/skills stamps, which
 * leaves out hidden files such as the .DS_Store that Finder adds.
 */
export function readSkill(skillDir: string): SkillContent {
  const files = listRelativeFiles(skillDir)
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => !/(^|\/)\./.test(file))
    .sort();
  const hash = crypto.createHash('sha256');
  let stamp: SkillContent['stamp'];
  for (const file of files) {
    const fullPath = path.join(skillDir, file);
    // Released skills hold no links. One in a cloned project could point at a file without an end.
    if (!fs.lstatSync(fullPath).isFile()) {
      hash.update(`${file}\nnot a file\0`, 'latin1');
      continue;
    }
    let text = fs.readFileSync(fullPath, 'latin1').replace(/\r\n/g, '\n');
    if (file === 'SKILL.md') {
      const match = STAMP.exec(text);
      if (match) stamp = { version: Number(match[1]), digest: match[2]! };
      text = text.replace(STAMP, '');
    }
    hash.update(`${file}\n${text}\0`, 'latin1');
  }
  return { ...(stamp ? { stamp } : {}), digest: hash.digest('hex').slice(0, 16) };
}

export function compareSkill(installed: SkillContent, bundled: SkillContent): SkillState {
  // Without a stamp the copy predates them. It is replaced even when the text is the same, because
  // only a stamp lets lim see a later edit.
  if (!installed.stamp) return 'outdated';
  if (installed.digest === bundled.digest) return 'current';
  if (installed.stamp.digest !== installed.digest) return 'edited';
  return installed.stamp.version < (bundled.stamp?.version ?? 0) ? 'outdated' : 'newer';
}
