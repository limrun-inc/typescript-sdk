import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findInstalledSkills } from './installed-skills';
import { writeJson } from './write-json';
import { compareVersions } from './xcode-version';

const DAY_MS = 24 * 60 * 60 * 1000;
const UPDATE_NOTICE_INTERVAL_MS = 7 * DAY_MS;
const FETCH_TIMEOUT_MS = 1_000;
const LATEST_URL = 'https://registry.npmjs.org/lim/latest';

interface Release {
  version: string;
  /** The newest feature, from package.json, so a release tells the versions before it what it adds. */
  whatsNew?: { version: string; text: string };
}

interface NoticeState {
  checkedAt?: number;
  latest?: Release;
  /** When the `update` and `skills` notices were last shown, and when each folder was last checked. */
  doneAt: Record<string, number>;
}

export interface NoticeContext {
  version: string;
  /** Where this lim is installed, which tells how to update it. */
  installRoot: string;
  now?: number;
  fetcher?: typeof fetch;
}

/** Agents read these notices, so they show without a terminal. Scripts and CI do not get them. */
export function noticesAllowed(
  id: string | undefined,
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!id || id.startsWith('-') || id === 'help' || id === 'version' || id.startsWith('skills')) return false;
  // Bazel runs this one by itself.
  if (id === 'bazel:credentials:get') return false;
  if (env['CI'] || env['LIM_NOTICES'] === 'false') return false;
  const end = argv.indexOf('--');
  const flags = end < 0 ? argv : argv.slice(0, end);
  // With --serve, lim runs in the background and its output goes to a log.
  return !['--json', '--quiet', '--help', '--serve'].some((flag) => flags.includes(flag));
}

/** False when either is a prerelease: whoever runs one chose it. */
function isNewer(candidate: string, than: string): boolean {
  const released = /^\d+\.\d+\.\d+$/;
  return released.test(candidate) && released.test(than) && compareVersions(candidate, than) > 0;
}

function readState(statePath: string): NoticeState {
  try {
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8')) as NoticeState;
    if (state && typeof state.doneAt === 'object' && state.doneAt) return state;
  } catch {
    // A missing or damaged file only means that nothing is remembered.
  }
  return { doneAt: {} };
}

async function fetchLatest(fetcher: typeof fetch): Promise<Release | undefined> {
  try {
    const response = await fetcher(LATEST_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) return undefined;
    const { version, whatsNew } = (await response.json()) as Partial<Release>;
    if (typeof version !== 'string') return undefined;
    // Agents read this text, so only one plain line of it is accepted.
    const plain = typeof whatsNew?.text === 'string' && /^[\x20-\x7e]{1,120}$/.test(whatsNew.text);
    return { version, ...(plain ? { whatsNew } : {}) };
  } catch {
    return undefined;
  }
}

function updateCommand(installRoot: string): string {
  const folders = installRoot.split(/[\\/]/);
  if (!folders.includes('node_modules')) {
    return 'Download it from https://github.com/limrun-inc/lim/releases';
  }
  if (folders.includes('pnpm') || folders.includes('.pnpm')) return 'Run: pnpm add -g lim@latest';
  if (folders.includes('.bun')) return 'Run: bun add -g lim@latest';
  return 'Run: npm install -g lim@latest';
}

function updateNotice(
  latest: Release | undefined,
  { version, installRoot }: NoticeContext,
): string | undefined {
  if (!latest || !isNewer(latest.version, version)) return undefined;
  const { whatsNew } = latest;
  const news = whatsNew && isNewer(whatsNew.version, version) ? ` New: ${whatsNew.text}.` : '';
  return `lim ${latest.version} is out, and this is ${version}.${news} ${updateCommand(installRoot)}`;
}

function skillsNotice(): string | undefined {
  const outdated = findInstalledSkills().skills.filter((skill) => skill.state === 'outdated');
  if (outdated.length === 0) return undefined;
  const command = outdated.every((skill) => skill.managedByNpx) ? 'npx skills update' : 'lim skills sync';
  return `Limrun skills are out of date: ${[...new Set(outdated.map((skill) => skill.name))].join(
    ', ',
  )}. Run: ${command}`;
}

/** The notices due now. Each one returned is recorded as shown. */
export async function dueNotices(context: NoticeContext): Promise<string[]> {
  const now = context.now ?? Date.now();
  const statePath = path.join(os.homedir(), '.lim', 'notices.json');
  const state = readState(statePath);
  const due = (key: string, interval: number) => now - (state.doneAt[key] ?? 0) >= interval;
  // Another version of lim brings other skills, so it checks at once.
  const folderKey = `${context.version}:${process.cwd()}`;
  const npmDue = now - (state.checkedAt ?? 0) >= DAY_MS;
  const skillsDue = due('skills', DAY_MS) && due(folderKey, DAY_MS);

  // Recorded before the work, whatever it finds: a check that fails must not slow down every command.
  if (npmDue) state.checkedAt = now;
  if (skillsDue) {
    for (const [key, done] of Object.entries(state.doneAt)) {
      if (now - done >= UPDATE_NOTICE_INTERVAL_MS) delete state.doneAt[key];
    }
    state.doneAt[folderKey] = now;
  }
  if (npmDue || skillsDue) writeJson(statePath, state);

  if (npmDue) {
    const latest = await fetchLatest(context.fetcher ?? fetch);
    if (latest) {
      state.latest = latest;
      writeJson(statePath, state);
    }
  }
  const skills = skillsDue ? skillsNotice() : undefined;
  const update = due('update', UPDATE_NOTICE_INTERVAL_MS) ? updateNotice(state.latest, context) : undefined;
  if (skills) state.doneAt['skills'] = now;
  if (update) state.doneAt['update'] = now;
  if (skills || update) writeJson(statePath, state);
  return [update, skills].filter((notice) => notice !== undefined);
}
