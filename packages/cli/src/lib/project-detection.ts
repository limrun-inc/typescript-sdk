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
      kind: 'sample';
    };

const DEFAULT_MAX_DEPTH = 2;
const WALK_EXCLUDES = new Set([
  '.git',
  '.gradle',
  '.kotlin',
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

export function projectDependsOn(projectRoot: string, name: string): boolean {
  return hasDependency(readPackageJson(path.join(projectRoot, 'package.json')), name);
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

export function detectProject(root = process.cwd()): ProjectDetection {
  const rootPath = path.resolve(root);
  const dirs = walkDirs(root);
  const iosCandidates = dirs
    .map((dir) => ({ dir, ...iosProjectFiles(dir) }))
    .filter((candidate) => candidate.workspaces.length > 0 || candidate.projects.length > 0);
  const expoCandidates = dirs.filter(isExpoAppDir);

  if (expoCandidates.length === 1) {
    const expoDir = expoCandidates[0]!;
    if (iosCandidates.every((candidate) => isSameOrInside(expoDir, candidate.dir))) {
      return { kind: 'expo', projectDir: expoDir };
    }
  }
  const rootIosCandidates = iosCandidates.filter((candidate) => path.resolve(candidate.dir) === rootPath);
  if (rootIosCandidates.length === 1 && expoCandidates.length === 0) {
    return {
      kind: 'native-ios',
      projectDir: rootIosCandidates[0]!.dir,
    };
  }
  if (iosCandidates.length === 1 && expoCandidates.length === 0) {
    const candidate = iosCandidates[0]!;
    return {
      kind: 'native-ios',
      projectDir: candidate.dir,
    };
  }
  if (iosCandidates.length === 0 && expoCandidates.length === 0) {
    return { kind: 'sample' };
  }
  return { kind: 'sample' };
}

// Build settings that put a target on a platform. Mac Catalyst targets build
// with the iOS SDK, so SUPPORTS_MACCATALYST is deliberately not a Mac match.
const PBXPROJ_TARGET_RE = {
  macos: /\bSDKROOT\s*=\s*"?macosx"?\s*;|\bSUPPORTED_PLATFORMS\s*=\s*"[^"]*\bmacosx\b/,
  ios: /\bSDKROOT\s*=\s*"?iphoneos"?\s*;|\bSUPPORTED_PLATFORMS\s*=\s*"[^"]*\biphone(?:os|simulator)\b/,
};
// XcodeGen targets: `platform: macOS`, or a list that includes it.
const XCODEGEN_TARGET_RE = {
  macos: /^\s*(?:-\s*)?platform:\s*(?:\[[^\]\n]*\bmacOS\b[^\]\n]*\]|macOS\b)/m,
  ios: /^\s*(?:-\s*)?platform:\s*(?:\[[^\]\n]*\biOS\b[^\]\n]*\]|iOS\b)/m,
};

function readTextFile(filePath: string): string | undefined {
  if (!isPlainFile(filePath)) return undefined;
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return undefined;
  }
}

// Reads every .xcodeproj (and XcodeGen project.yml) up to two folders deep,
// so a workspace that references a nested project is covered.
function hasXcodeTarget(projectDir: string, platform: 'ios' | 'macos'): boolean {
  for (const dir of walkDirs(projectDir)) {
    if (XCODEGEN_TARGET_RE[platform].test(readTextFile(path.join(dir, 'project.yml')) ?? '')) return true;
    for (const project of iosProjectFiles(dir).projects) {
      const pbxproj = readTextFile(path.join(dir, project, 'project.pbxproj'));
      if (pbxproj && PBXPROJ_TARGET_RE[platform].test(pbxproj)) return true;
    }
  }
  return false;
}

/** Whether the Xcode project in `projectDir` has a target that builds with the macosx SDK. */
export function hasMacosTarget(projectDir: string): boolean {
  return hasXcodeTarget(projectDir, 'macos');
}

/** Whether the Xcode project in `projectDir` has a target that builds with the iOS SDK. */
export function hasIosTarget(projectDir: string): boolean {
  return hasXcodeTarget(projectDir, 'ios');
}

const GRADLE_SETTINGS_FILES = ['settings.gradle', 'settings.gradle.kts'];
const GRADLE_BUILD_FILES = ['build.gradle', 'build.gradle.kts'];
// The Android application plugin, by id or by a version-catalog alias:
// `id("com.android.application")`, `alias(libs.plugins.android.application)`
// and the Kotlin Multiplatform wizard's `alias(libs.plugins.androidApplication)`.
const ANDROID_APPLICATION_PLUGIN_RE =
  /(?:^|[;{\s])(?:(?:id\s*\(?\s*|apply\s*(?:\(\s*)?plugin\s*[:=]\s*)["']com\.android\.application["']|alias\s*\(\s*\w+\.plugins\.android(?:\.application|Application)\s*\))/;
// A root build can put apply false on a continuation line.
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
        .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ')
        .replace(/\n\s*\.?\s*apply\s*\(?\s*false\b/g, ' apply false')
        .split(/[;\n]/)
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

/**
 * The Gradle root of a native Android app in or under `root`, the shallowest one when there are
 * several. Expo apps are left to detectProject: their android folder is generated by prebuild.
 */
export function detectAndroidProject(root = process.cwd()): string | undefined {
  const dirs = walkDirs(root);
  const expoDirs = dirs.filter(isExpoAppDir);
  const depth = (dir: string) => path.relative(root, dir).split(path.sep).filter(Boolean).length;
  return androidGradleRoots(dirs)
    .filter((dir) => !expoDirs.some((expoDir) => isSameOrInside(expoDir, dir)))
    .sort((a, b) => depth(a) - depth(b))[0];
}

// React Native's Gradle settings load the plugin and dependencies from the JavaScript project.
// Never expand the upload beyond the directory where the user ran the command.
export function androidSyncRoot(gradleRoot: string, cwd = process.cwd()): string {
  const parent = path.dirname(gradleRoot);
  return (
      path.basename(gradleRoot) === 'android' &&
        isSameOrInside(cwd, parent) &&
        hasDependency(readPackageJson(path.join(parent, 'package.json')), 'react-native')
    ) ?
      parent
    : gradleRoot;
}
