import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadBundledSkills } from './remote-skills';
import { compareSkill, readSkill, type SkillState } from './skill-stamp';
import { AGENT_IDS, AGENTS } from './skills';

export interface InstalledSkill {
  name: string;
  /** The real directory, so a skill that several agents reach through links counts once. */
  dir: string;
  /** The bundled copy it is compared with. */
  sourceDir: string;
  state: SkillState;
  /** Installed by `npx skills`, whose lock file would no longer match if `lim` changed the files. */
  managedByNpx: boolean;
}

/** The closest folder from cwd up to the repository root that holds Limrun skills, else undefined. */
function findProjectRoot(cwd: string, names: string[]): string | undefined {
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    // The home folder's skills are the global ones.
    if (dir === os.homedir()) return undefined;
    if (
      skillDirs('project', dir).some((root) => names.some((name) => fs.existsSync(path.join(root, name))))
    ) {
      return dir;
    }
    if (fs.existsSync(path.join(dir, '.git')) || dir === path.dirname(dir)) return undefined;
  }
}

function skillDirs(scope: 'project' | 'global', projectRoot?: string): string[] {
  return [...new Set(AGENT_IDS.flatMap((id) => AGENTS[id].skillsDirCandidates(scope, projectRoot)))];
}

function globalNpxLock(): string {
  const stateHome = process.env['XDG_STATE_HOME'];
  return stateHome ?
      path.join(stateHome, 'skills', '.skill-lock.json')
    : path.join(os.homedir(), '.agents', '.skill-lock.json');
}

/** Names that the lock file of `npx skills` lists as installed from limrun-inc/skills. */
function npxManaged(lockPath: string): Set<string> {
  let text: string;
  try {
    text = fs.readFileSync(lockPath, 'utf8');
  } catch {
    return new Set();
  }
  const { skills = {} } = JSON.parse(text) as { skills?: Record<string, { source?: string }> };
  return new Set(Object.keys(skills).filter((name) => skills[name]?.source === 'limrun-inc/skills'));
}

/** Compares the Limrun skills of the project around cwd, and the global ones, with the bundled skills. */
export function findInstalledSkills(cwd = process.cwd()): { projectRoot?: string; skills: InstalledSkill[] } {
  const bundled = loadBundledSkills().skills;
  const projectRoot = findProjectRoot(
    cwd,
    bundled.map((skill) => skill.name),
  );
  const places = [
    ...(projectRoot ?
      [{ roots: skillDirs('project', projectRoot), lock: path.join(projectRoot, 'skills-lock.json') }]
    : []),
    { roots: skillDirs('global'), lock: globalNpxLock() },
  ];

  const found = new Map<string, InstalledSkill>();
  for (const { roots, lock } of places) {
    const managed = npxManaged(lock);
    for (const { name, sourceDir } of bundled) {
      for (const root of roots) {
        if (!fs.existsSync(path.join(root, name, 'SKILL.md'))) continue;
        const dir = fs.realpathSync(path.join(root, name));
        if (found.has(dir)) continue;
        found.set(dir, {
          name,
          dir,
          sourceDir,
          state: compareSkill(readSkill(dir), readSkill(sourceDir)),
          managedByNpx: managed.has(name),
        });
      }
    }
  }
  return { ...(projectRoot ? { projectRoot } : {}), skills: [...found.values()] };
}
