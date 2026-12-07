import fs from 'fs';
import path from 'path';

import type { SkillHints } from './skills';

export type ProjectDetection =
  | {
      kind: 'native-ios';
      projectDir: string;
    }
  | {
      kind: 'expo';
      projectDir: string;
    }
  | {
      kind: 'android';
      projectDir: string;
    }
  | {
      kind: 'sample';
    };

export type DetectedProject = Exclude<ProjectDetection, { kind: 'sample' }>;
export type ProjectPlatform = 'ios' | 'android';

const DEFAULT_MAX_DEPTH = 2;
const WALK_EXCLUDES = new Set([
  '.git',
  '.limbuild-sandbox',
  '.expo',
  '.pnpm-store',
  '.turbo',
  '.next',
  '.cache',
  'Pods',
  'node_modules',
  'build',
  'dist',
  'out',
  'coverage',
  'DerivedData',
  '.build',
  'Carthage',
  '.gradle',
  '.kotlin',
]);

function isXcodeBundle(name: string): boolean {
  return name.endsWith('.xcodeproj') || name.endsWith('.xcworkspace');
}

function safeReadDir(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function walkDirs(root: string, maxDepth = DEFAULT_MAX_DEPTH): string[] {
  const dirs: string[] = [];
  const rootPath = path.resolve(root);

  function visit(dir: string, depth: number): void {
    dirs.push(dir);
    if (depth >= maxDepth) return;

    for (const entry of safeReadDir(dir)) {
      if (!entry.isDirectory()) continue;
      if (WALK_EXCLUDES.has(entry.name)) continue;
      if (isXcodeBundle(entry.name)) continue;
      visit(path.join(dir, entry.name), depth + 1);
    }
  }

  visit(rootPath, 0);
  return dirs;
}

function isPlainFile(filePath: string): boolean {
  try {
    const stat = fs.lstatSync(filePath);
    return stat.isFile() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

interface ParsedPackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

function readPackageJson(packageJsonPath: string): ParsedPackageJson | undefined {
  if (!isPlainFile(packageJsonPath)) return undefined;
  try {
    const parsed = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    return parsed as ParsedPackageJson;
  } catch {
    return undefined;
  }
}

function hasDependency(packageJson: ParsedPackageJson | undefined, name: string): boolean {
  return Boolean(packageJson?.dependencies?.[name] || packageJson?.devDependencies?.[name]);
}

function hasExpoDependency(packageJsonPath: string): boolean {
  return hasDependency(readPackageJson(packageJsonPath), 'expo');
}

function isExpoAppDir(dir: string): boolean {
  if (!hasExpoDependency(path.join(dir, 'package.json'))) return false;
  return ['app.json', 'app.config.js', 'app.config.ts'].some((name) => fs.existsSync(path.join(dir, name)));
}

// Unambiguous Bazel workspace markers. Bare BUILD files are intentionally not
// on this list because they are too weak a signal on their own.
const BAZEL_MARKERS = [
  'WORKSPACE',
  'WORKSPACE.bazel',
  'WORKSPACE.bzlmod',
  'MODULE.bazel',
  '.bazelrc',
  '.bazelversion',
];

function isBazelWorkspaceDir(dir: string): boolean {
  return BAZEL_MARKERS.some((marker) => isPlainFile(path.join(dir, marker)));
}

// Detox reads its config from a package.json dependency plus one of these
// config locations (https://wix.github.io/Detox/docs/config/overview).
const DETOX_CONFIG_FILES = [
  '.detoxrc',
  '.detoxrc.js',
  '.detoxrc.json',
  '.detoxrc.cjs',
  'detox.config.js',
  'detox.config.json',
  'detox.config.cjs',
  'detox.config.ts',
];

function isDetoxDir(dir: string): boolean {
  const packageJson = readPackageJson(path.join(dir, 'package.json'));
  if (hasDependency(packageJson, 'detox') || packageJson?.['detox'] !== undefined) return true;
  return DETOX_CONFIG_FILES.some((name) => isPlainFile(path.join(dir, name)));
}

/**
 * Scan the folder for clues that decide whether conditional skills (Bazel,
 * Detox) should be installed by default.
 */
export function scanSkillHints(root = process.cwd()): SkillHints {
  const dirs = walkDirs(root);
  return {
    bazel: dirs.some(isBazelWorkspaceDir),
    detox: dirs.some(isDetoxDir),
  };
}

function iosProjectFiles(dir: string): { workspaces: string[]; projects: string[] } {
  const workspaces: string[] = [];
  const projects: string[] = [];
  for (const entry of safeReadDir(dir)) {
    if (!entry.isDirectory()) continue;
    if (entry.name.endsWith('.xcworkspace')) {
      workspaces.push(entry.name);
    } else if (entry.name.endsWith('.xcodeproj')) {
      projects.push(entry.name);
    }
  }
  return { workspaces: workspaces.sort(), projects: projects.sort() };
}

function isSameOrInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

const GRADLE_SETTINGS_FILES = ['settings.gradle', 'settings.gradle.kts'];
const GRADLE_BUILD_FILES = ['build.gradle', 'build.gradle.kts'];
// The Android application plugin, by id or by a version-catalog alias:
// `id("com.android.application")`, `alias(libs.plugins.android.application)`
// and the Kotlin Multiplatform wizard's `alias(libs.plugins.androidApplication)`.
const ANDROID_APPLICATION_PLUGIN_RE =
  /com\.android\.application|plugins\.android\.application\b|plugins\.androidApplication\b/;
// A root build often declares the plugin for its modules without applying it.
const APPLY_FALSE_RE = /\bapply\s*\(?\s*false\b/;

function isGradleRootDir(dir: string): boolean {
  return GRADLE_SETTINGS_FILES.some((name) => isPlainFile(path.join(dir, name)));
}

function appliesAndroidApplicationPlugin(dir: string): boolean {
  return GRADLE_BUILD_FILES.some((name) => {
    const filePath = path.join(dir, name);
    if (!isPlainFile(filePath)) return false;
    try {
      return fs
        .readFileSync(filePath, 'utf8')
        .split('\n')
        .some((line) => ANDROID_APPLICATION_PLUGIN_RE.test(line) && !APPLY_FALSE_RE.test(line));
    } catch {
      return false;
    }
  });
}

/** The nearest directory at or above `dir`, up to `stopAt`, that has a settings script. */
function owningGradleRoot(dir: string, stopAt: string): string | undefined {
  for (let current = dir; isSameOrInside(stopAt, current); current = path.dirname(current)) {
    if (isGradleRootDir(current)) return current;
    if (current === stopAt) break;
  }
  return undefined;
}

/**
 * Gradle roots (a settings script) that own a module applying the Android
 * application plugin, looking up to two levels below each root found. A module
 * belongs to its nearest settings script, so an Android build nested in another
 * Gradle build is found as itself, and an included build such as `build-logic`
 * that builds no app is not counted.
 */
function androidGradleRoots(dirs: string[]): string[] {
  const owners = new Set<string>();
  for (const root of dirs.filter(isGradleRootDir)) {
    for (const moduleDir of walkDirs(root)) {
      if (!appliesAndroidApplicationPlugin(moduleDir)) continue;
      const owner = owningGradleRoot(moduleDir, root);
      if (owner) owners.add(owner);
    }
  }
  return [...owners].sort();
}

function detectAppleProject(
  rootPath: string,
  dirs: string[],
  expoCandidates: string[],
): DetectedProject | undefined {
  const iosCandidates = dirs
    .map((dir) => ({ dir, ...iosProjectFiles(dir) }))
    .filter((candidate) => candidate.workspaces.length > 0 || candidate.projects.length > 0);

  if (expoCandidates.length === 1) {
    const expoDir = expoCandidates[0]!;
    if (iosCandidates.every((candidate) => isSameOrInside(expoDir, candidate.dir))) {
      return { kind: 'expo', projectDir: expoDir };
    }
  }
  if (expoCandidates.length > 0) return undefined;
  const rootIosCandidates = iosCandidates.filter((candidate) => path.resolve(candidate.dir) === rootPath);
  if (rootIosCandidates.length === 1) {
    return { kind: 'native-ios', projectDir: rootIosCandidates[0]!.dir };
  }
  if (iosCandidates.length === 1) {
    return { kind: 'native-ios', projectDir: iosCandidates[0]!.dir };
  }
  return undefined;
}

function detectAndroidProject(
  rootPath: string,
  dirs: string[],
  expoCandidates: string[],
): DetectedProject | undefined {
  // An Expo app's android/ directory is built through the Expo flow.
  const candidates = androidGradleRoots(dirs).filter(
    (root) => !expoCandidates.some((expoDir) => isSameOrInside(expoDir, root)),
  );
  const atRoot = candidates.find((root) => path.resolve(root) === rootPath);
  if (atRoot) return { kind: 'android', projectDir: atRoot };
  if (candidates.length === 1) return { kind: 'android', projectDir: candidates[0]! };
  return undefined;
}

/**
 * Every clear project in the folder: at most one iOS or Expo project, then at
 * most one Android Gradle project. A Kotlin Multiplatform or bare React Native
 * repository can have both.
 */
export function detectProjects(root = process.cwd()): DetectedProject[] {
  const rootPath = path.resolve(root);
  const dirs = walkDirs(root);
  const expoCandidates = dirs.filter(isExpoAppDir);
  return [
    detectAppleProject(rootPath, dirs, expoCandidates),
    detectAndroidProject(rootPath, dirs, expoCandidates),
  ].filter((project): project is DetectedProject => project !== undefined);
}

export function projectPlatform(project: DetectedProject): ProjectPlatform {
  return project.kind === 'android' ? 'android' : 'ios';
}

/**
 * The project `lim run` uses: the one for `platform` when given, otherwise the
 * iOS or Expo project ahead of an Android one.
 */
export function detectProject(root = process.cwd(), platform?: ProjectPlatform): ProjectDetection {
  const projects = detectProjects(root);
  const project =
    platform ? projects.find((candidate) => projectPlatform(candidate) === platform) : projects[0];
  return project ?? { kind: 'sample' };
}
