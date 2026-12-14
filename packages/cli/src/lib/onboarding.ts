import fs from 'fs';
import path from 'path';
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';

import { parseEnv, usesWorkloadIdentity } from './load-env';
import { readConfig } from './config';
import {
  AGENTS,
  applySkillDirectoryCopy,
  planSkillDirectoryCopy,
  targetSkillDir,
  type AgentId,
  type PlanKind,
} from './skills';
import { loadRemoteSkills, type LoadedRemoteSkills } from './remote-skills';
import {
  captureTelemetry,
  telemetryErrorCategory,
  type TelemetryCapture,
  type TelemetryEvent,
  type TelemetryProperties,
} from './telemetry';

const execFileAsync = promisify(execFile);

export type SampleKind = 'swift' | 'expo56' | 'bazel' | 'macos' | 'android';
export type SamplePlatform = 'ios' | 'macos' | 'android';

export interface SampleApp {
  kind: SampleKind;
  platform: SamplePlatform;
  displayName: string;
  repo: string;
  dir: string;
}

export const SAMPLE_APPS: Record<SampleKind, SampleApp> = {
  swift: {
    kind: 'swift',
    platform: 'ios',
    displayName: 'Swift (native iOS)',
    repo: 'https://github.com/limrun-inc/sample-native-app',
    dir: 'sample-native-app',
  },
  expo56: {
    kind: 'expo56',
    platform: 'ios',
    displayName: 'Expo 56 (React Native)',
    repo: 'https://github.com/limrun-inc/sample-expo56-app',
    dir: 'sample-expo56-app',
  },
  bazel: {
    kind: 'bazel',
    platform: 'ios',
    displayName: 'Bazel (native iOS)',
    repo: 'https://github.com/limrun-inc/sample-native-bazel-app',
    dir: 'sample-native-bazel-app',
  },
  macos: {
    kind: 'macos',
    platform: 'macos',
    displayName: 'SwiftUI (native macOS)',
    repo: 'https://github.com/limrun-inc/sample-macos-app',
    dir: 'sample-macos-app',
  },
  android: {
    kind: 'android',
    platform: 'android',
    displayName: 'Kotlin (native Android)',
    repo: 'https://github.com/limrun-inc/sample-kotlin-minapi-33',
    dir: 'sample-kotlin-minapi-33',
  },
};

export const DEFAULT_SAMPLE_KIND: SampleKind = 'swift';

const SAMPLE_CLONE_TIMEOUT_MS = 300_000;

type OnboardingAgent = Extract<AgentId, 'claude' | 'cursor'>;
type SkillStatus = 'installed' | 'updated' | 'unchanged';
const ONBOARDING_AGENTS: OnboardingAgent[] = ['cursor', 'claude'];
const PROJECT_ENV_FILES = ['.env', '.env.local'];

export interface SkillInstallResult {
  skill: string;
  agent: OnboardingAgent;
  path: string;
  status: SkillStatus;
}

interface EnsureLoggedInOptions {
  version: string;
  apiKey?: string;
  log?: (message: string) => void;
}

interface InstallProjectSkillsOptions {
  projectRoot: string;
  skillNames: string[];
  source?: LoadedRemoteSkills;
  telemetry?: TelemetryCapture;
}

type GitRunner = (args: string[], cwd?: string) => Promise<string>;

interface SampleRepoOptions {
  cwd: string;
  sample?: SampleApp;
  git?: GitRunner;
}

export interface EnvApiKeyResult {
  warnings: string[];
}

export interface ProjectEnvApiKeyResult {
  apiKey?: string;
  path?: string;
}

const ENV_API_KEY_RE = /^\s*(?:export\s+)?LIM_API_KEY\s*=/;

class OnboardingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OnboardingError';
  }
}

export async function ensureLoggedIn({ version, apiKey, log }: EnsureLoggedInOptions): Promise<void> {
  if (apiKey) {
    return;
  }
  const config = readConfig();
  if (config.apiKey) {
    return;
  }
  log?.('Opening browser for Limrun login...');
  const { login } = await import('./auth');
  await login(config.apiEndpoint, config.consoleEndpoint, version, {
    ...(log ? { log } : {}),
  });
  log?.('Logged in to Limrun.');
}

export function applyProjectEnvApiKey(projectRoot: string): ProjectEnvApiKeyResult {
  if (usesWorkloadIdentity()) return {};
  const result = readProjectEnvApiKey(projectRoot);
  if (!result.apiKey) {
    return result;
  }

  const dotEnvApiKey = readEnvFileApiKey(path.join(projectRoot, '.env'));
  const current = process.env['LIM_API_KEY'];
  if (!current || current === dotEnvApiKey) {
    process.env['LIM_API_KEY'] = result.apiKey;
  }
  return result;
}

export function ensureProjectEnvApiKey(projectRoot: string, apiKey: string): EnvApiKeyResult {
  if (!apiKey) {
    throw new OnboardingError(
      'Limrun API key is missing after login. Run `lim login`, then rerun `lim run`.',
    );
  }
  if (/[\r\n]/.test(apiKey)) {
    throw new OnboardingError('Limrun API key contains an invalid newline.');
  }

  const envPath = path.join(projectRoot, '.env');
  const warnings = validateProjectEnvPath(projectRoot, envPath);
  const apiKeyLine = `LIM_API_KEY=${apiKey}`;
  const stat = lstatIfExists(envPath);
  if (!stat) {
    fs.writeFileSync(envPath, `${apiKeyLine}\n`, { mode: 0o600 });
    return { warnings };
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new OnboardingError(`${envPath} exists but is not a regular file. Refusing to write LIM_API_KEY.`);
  }

  const existing = fs.readFileSync(envPath, 'utf8');
  const lines = existing.split(/\r?\n/);
  let replaced = false;
  const nextLines: string[] = [];
  for (const line of lines) {
    if (ENV_API_KEY_RE.test(line)) {
      if (!replaced) {
        nextLines.push(apiKeyLine);
        replaced = true;
      }
      continue;
    }
    nextLines.push(line);
  }

  if (!replaced) {
    const hasTrailingNewline = existing.endsWith('\n');
    if (existing.length === 0) {
      nextLines.push(apiKeyLine);
    } else if (hasTrailingNewline) {
      nextLines.splice(nextLines.length - 1, 0, apiKeyLine);
    } else {
      nextLines.push(apiKeyLine);
    }
  }

  const next = nextLines.join('\n');
  if (next !== existing) {
    writePrivateFile(envPath, next);
  } else if ((stat.mode & 0o777) !== 0o600) {
    fs.chmodSync(envPath, 0o600);
  }
  return { warnings };
}

function readProjectEnvApiKey(projectRoot: string): ProjectEnvApiKeyResult {
  let result: ProjectEnvApiKeyResult = {};
  for (const fileName of PROJECT_ENV_FILES) {
    const envPath = path.join(projectRoot, fileName);
    const apiKey = readEnvFileApiKey(envPath);
    if (apiKey) {
      result = { apiKey, path: envPath };
    }
  }
  return result;
}

function readEnvFileApiKey(envPath: string): string | undefined {
  const stat = lstatIfExists(envPath);
  if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
    return undefined;
  }
  const parsed = parseEnv(fs.readFileSync(envPath, 'utf8'));
  return parsed['LIM_API_KEY'];
}

function lstatIfExists(filePath: string): fs.Stats | undefined {
  try {
    return fs.lstatSync(filePath);
  } catch (err) {
    const code = typeof err === 'object' && err && 'code' in err ? String(err.code) : '';
    if (code === 'ENOENT') {
      return undefined;
    }
    throw err;
  }
}

function writePrivateFile(filePath: string, content: string): void {
  const tempPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.tmp-${process.pid}-${Date.now()}`,
  );
  try {
    fs.writeFileSync(tempPath, content, { mode: 0o600 });
    fs.renameSync(tempPath, filePath);
    fs.chmodSync(filePath, 0o600);
  } finally {
    fs.rmSync(tempPath, { force: true });
  }
}

function validateProjectEnvPath(projectRoot: string, envPath: string): string[] {
  const warnings: string[] = [];
  if (!isGitWorkTree(projectRoot)) {
    return warnings;
  }
  if (isGitTracked(projectRoot, envPath)) {
    throw new OnboardingError(
      `${envPath} is tracked by git. Refusing to write LIM_API_KEY into a tracked file.`,
    );
  }
  if (!isGitIgnored(projectRoot, envPath)) {
    warnings.push(`${envPath} is not ignored by git. Add .env to .gitignore before committing changes.`);
  }
  return warnings;
}

function isGitWorkTree(cwd: string): boolean {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function isGitTracked(cwd: string, filePath: string): boolean {
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', path.relative(cwd, filePath)], {
      cwd,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function isGitIgnored(cwd: string, filePath: string): boolean {
  try {
    execFileSync('git', ['check-ignore', '--quiet', path.relative(cwd, filePath)], { cwd });
    return true;
  } catch {
    return false;
  }
}

export async function installProjectSkills({
  projectRoot,
  skillNames,
  source,
  telemetry = captureTelemetry,
}: InstallProjectSkillsOptions): Promise<SkillInstallResult[]> {
  await emitOnboardingTelemetry(telemetry, 'skills_install_started', {
    entrypoint: 'onboarding',
    skill_count: skillNames.length,
    agent_count: ONBOARDING_AGENTS.length,
  });
  let loaded: LoadedRemoteSkills | undefined;
  let shouldCleanup = false;
  try {
    loaded = source ?? (await loadRemoteSkills());
    shouldCleanup = source === undefined;
    const results: SkillInstallResult[] = [];
    for (const skillName of skillNames) {
      const skill = loaded.skills.find((candidate) => candidate.name === skillName);
      if (!skill) {
        throw new OnboardingError(
          `Limrun skill "${skillName}" was not found in ${loaded.owner}/${loaded.repo}.`,
        );
      }

      for (const agent of ONBOARDING_AGENTS) {
        const target = targetSkillDir(AGENTS[agent], 'project', skillName, projectRoot);
        const { kind } = planSkillDirectoryCopy(skill.sourceDir, target);
        const status = applySkillDecision(kind, skill.sourceDir, target);
        results.push({
          skill: skillName,
          agent,
          path: target,
          status,
        });
      }
    }
    await emitOnboardingTelemetry(telemetry, 'skills_install_succeeded', {
      entrypoint: 'onboarding',
      skill_count: skillNames.length,
      agent_count: ONBOARDING_AGENTS.length,
      installed_count: results.filter((result) => result.status === 'installed').length,
      updated_count: results.filter((result) => result.status === 'updated').length,
      unchanged_count: results.filter((result) => result.status === 'unchanged').length,
    });
    return results;
  } catch (err) {
    await emitOnboardingTelemetry(telemetry, 'skills_install_failed', {
      entrypoint: 'onboarding',
      skill_count: skillNames.length,
      agent_count: ONBOARDING_AGENTS.length,
      error_category: telemetryErrorCategory(err),
    });
    throw err;
  } finally {
    if (shouldCleanup && loaded) {
      loaded.cleanup();
    }
  }
}

async function emitOnboardingTelemetry(
  telemetry: TelemetryCapture,
  event: TelemetryEvent,
  properties: TelemetryProperties,
): Promise<void> {
  try {
    await telemetry(event, properties);
  } catch {
    // Analytics must never change onboarding behavior.
  }
}

function applySkillDecision(kind: PlanKind, sourceDir: string, targetDir: string): SkillStatus {
  if (kind === 'unchanged') {
    return 'unchanged';
  }
  // Differing directories are updated in place; the previous content stays
  // reviewable in the user's VCS diff.
  applySkillDirectoryCopy(sourceDir, targetDir);
  return kind === 'conflict' ? 'updated' : 'installed';
}

function normalizeGitRemote(remote: string): string {
  let value = remote.trim();
  const sshMatch = value.match(/^git@github\.com:(.+)$/i);
  if (sshMatch) {
    value = `https://github.com/${sshMatch[1]}`;
  }
  const sshUrlMatch = value.match(/^ssh:\/\/git@github\.com\/(.+)$/i);
  if (sshUrlMatch) {
    value = `https://github.com/${sshUrlMatch[1]}`;
  }
  value = value.replace(/\.git$/i, '').replace(/\/+$/g, '');
  return value.toLowerCase();
}

function isExpectedSampleRemote(remote: string, expectedRepo: string): boolean {
  return normalizeGitRemote(remote) === normalizeGitRemote(expectedRepo);
}

async function runGit(args: string[], cwd?: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      timeout: SAMPLE_CLONE_TIMEOUT_MS,
      maxBuffer: 10 * 1024 * 1024,
    });
    return stdout.trim();
  } catch (err) {
    const code = typeof err === 'object' && err && 'code' in err ? String(err.code) : '';
    if (code === 'ENOENT') {
      throw new OnboardingError(
        'Git is required to fetch the sample app. Install git, then rerun `lim run`.',
      );
    }
    throw err;
  }
}

async function verifySampleRemote(sampleDir: string, git: GitRunner, expectedRepo: string): Promise<void> {
  let remote: string;
  try {
    remote = await git(['remote', 'get-url', 'origin'], sampleDir);
  } catch (err) {
    if (err instanceof OnboardingError) throw err;
    throw new OnboardingError(
      `${sampleDir} already exists but is not a git checkout of ${expectedRepo}. Move or delete it, then rerun \`lim run\`.`,
    );
  }
  if (!isExpectedSampleRemote(remote, expectedRepo)) {
    throw new OnboardingError(
      `${sampleDir} already exists with origin ${remote}. Move or delete it, then rerun \`lim run\`.`,
    );
  }
}

export async function ensureSampleRepo({
  cwd,
  sample = SAMPLE_APPS[DEFAULT_SAMPLE_KIND],
  git = runGit,
}: SampleRepoOptions): Promise<{ path: string; reused: boolean }> {
  const sampleDir = path.join(cwd, sample.dir);
  if (fs.existsSync(sampleDir)) {
    if (!fs.lstatSync(sampleDir).isDirectory()) {
      throw new OnboardingError(
        `${sampleDir} already exists and is not a directory. Move or delete it, then rerun \`lim run\`.`,
      );
    }
    await verifySampleRemote(sampleDir, git, sample.repo);
    return { path: sampleDir, reused: true };
  }

  await git(['clone', '--depth', '1', sample.repo, sample.dir], cwd);
  return { path: sampleDir, reused: false };
}

export { OnboardingError };
