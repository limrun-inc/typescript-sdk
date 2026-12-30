import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findInstalledSkills } from './installed-skills';

const DAY_MS = 24 * 60 * 60 * 1000;
const UPDATE_NOTICE_INTERVAL_MS = 7 * DAY_MS;
const FETCH_TIMEOUT_MS = 1_000;
const LATEST_URL = 'https://registry.npmjs.org/lim/latest';

interface Release {
  version: string;
  /** Written in `whatsNew` of package.json, so a release tells the versions before it what it adds. */
  whatsNew: Array<{ version: string; text: string }>;
}

interface NoticeState {
  checkedAt?: number;
  latest?: Release;
  /** When each notice was last shown: `update`, and `skills:<project>`. */
  shownAt: Record<string, number>;
}

export interface NoticeContext {
  version: string;
  /** Where this lim is installed, which tells how to update it. */
  installRoot: string;
  cwd?: string;
  now?: number;
  statePath?: string;
  fetcher?: typeof fetch;
}

/** Agents read these notices, so they show without a terminal. Scripts and CI do not get them. */
export function noticesAllowed(
  id: string | undefined,
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!id || id.startsWith('-') || id === 'help' || id === 'version' || id.startsWith('skills')) return false;
  if (env['CI'] || env['LIM_NOTICES'] === 'false') return false;
  const end = argv.indexOf('--');
  const flags = end < 0 ? argv : argv.slice(0, end);
  return !['--json', '--quiet', '--help'].some((flag) => flags.includes(flag));
}

function parseVersion(version: string): [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

/** False when either is a prerelease: whoever runs one chose it. */
function isNewer(candidate: string, than: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(than);
  if (!a || !b) return false;
  return (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
}

function readState(statePath: string): NoticeState {
  try {
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8')) as NoticeState;
    if (state && typeof state.shownAt === 'object' && state.shownAt) return state;
  } catch {
    // A missing or damaged file only means that nothing is remembered.
  }
  return { shownAt: {} };
}

function writeState(statePath: string, state: NoticeState): void {
  fs.mkdirSync(path.dirname(statePath), { recursive: true, mode: 0o700 });
  const temporaryPath = `${statePath}.${process.pid}.${randomUUID()}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(temporaryPath, statePath);
}

async function fetchLatest(fetcher: typeof fetch): Promise<Release | undefined> {
  try {
    const response = await fetcher(LATEST_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) return undefined;
    const { version, whatsNew } = (await response.json()) as Partial<Release>;
    return typeof version === 'string' ?
        { version, whatsNew: Array.isArray(whatsNew) ? whatsNew : [] }
      : undefined;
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
  const news = latest.whatsNew
    .filter((entry) => isNewer(entry.version, version) && !isNewer(entry.version, latest.version))
    .sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1))[0];
  return `lim ${latest.version} is out, and this is ${version}.${
    news ? ` New: ${news.text}.` : ''
  } ${updateCommand(installRoot)}`;
}

function skillsNotice(cwd: string | undefined): string | undefined {
  const outdated = findInstalledSkills(cwd).skills.filter((skill) => skill.state === 'outdated');
  if (outdated.length === 0) return undefined;
  const command = outdated.every((skill) => skill.managedByNpx) ? 'npx skills update' : 'lim skills sync';
  return `Limrun skills are out of date: ${[...new Set(outdated.map((skill) => skill.name))].join(
    ', ',
  )}. Run: ${command}`;
}

/** The notices due now. Each one returned is recorded as shown. */
export async function dueNotices(context: NoticeContext): Promise<string[]> {
  const now = context.now ?? Date.now();
  const statePath = context.statePath ?? path.join(os.homedir(), '.lim', 'notices.json');
  const state = readState(statePath);
  const due = (key: string, interval: number) => now - (state.shownAt[key] ?? 0) >= interval;
  const skillsKey = `skills:${path.resolve(context.cwd ?? process.cwd())}`;
  const notices: string[] = [];
  let changed = false;

  if (now - (state.checkedAt ?? 0) >= DAY_MS) {
    // A failed check also waits a day, so a machine without access to npm is not slowed down.
    state.checkedAt = now;
    const latest = await fetchLatest(context.fetcher ?? fetch);
    if (latest) state.latest = latest;
    changed = true;
  }
  const update = due('update', UPDATE_NOTICE_INTERVAL_MS) ? updateNotice(state.latest, context) : undefined;
  if (update) {
    notices.push(update);
    state.shownAt['update'] = now;
  }
  const skills = due(skillsKey, DAY_MS) ? skillsNotice(context.cwd) : undefined;
  if (skills) {
    notices.push(skills);
    state.shownAt[skillsKey] = now;
  }

  if (changed || notices.length > 0) {
    for (const [key, shown] of Object.entries(state.shownAt)) {
      if (now - shown >= UPDATE_NOTICE_INTERVAL_MS) delete state.shownAt[key];
    }
    // Written before anything is shown: a home folder that cannot be written would otherwise get
    // the same notice after every command.
    writeState(statePath, state);
  }
  return notices;
}
