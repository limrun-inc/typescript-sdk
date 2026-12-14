import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import ignorePkg, { type Ignore } from 'ignore';

const execFileAsync = promisify(execFile);

export type IgnoreFn = (relativePath: string) => boolean;

export type IgnoreLogger = (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => void;

export type IgnoreFnOptions = {
  /**
   * User-supplied extra excludes (the CLI's --ignore). Matches override
   * built-in force-includes, but a matching --include still wins.
   */
  additional?: IgnoreFn;
  /**
   * User-supplied force-includes (the CLI's --include): matches sync even when
   * covered by --ignore, a built-in exclude, gitignored, or covered by the
   * default Xcode excludes. The basis cache remains excluded to prevent sync loops. Note:
   * the walk prunes excluded directories, so to rescue files under a
   * wholly-excluded parent the predicate must also match the parent directory
   * paths (probed with a trailing slash), e.g. `^ios/` reaches
   * `ios/GeneratedKit/...` but `GeneratedKit/` alone does not.
   */
  include?: IgnoreFn;
  /**
   * "Xcode project sync mode." Enables the default Xcode/dependency excludes
   * (build/, Pods/, xcuserdata/, …) and nested-.gitignore honoring. When
   * unset (e.g. the app-bundle install sync) only the root .gitignore is
   * read, so a build artifact isn't reshaped by gitignore files embedded
   * in it.
   */
  xcodeDefaults?: boolean;
  /**
   * The caller's own default excludes, such as Gradle's root build/ and
   * local.properties. They stay out of `additional` because its tracked-file
   * warning fires once: a tracked local.properties would use it up and hide a
   * real mistake like `.build`. --include overrides them.
   */
  builtinExcludes?: IgnoreFn;
  /**
   * Honor .gitignore files in nested directories, not just the project root.
   * Defaults to whatever `xcodeDefaults` is, so existing callers are unchanged;
   * a caller can enable it independently (e.g. gradle sync, whose nested module
   * build/ dirs are excluded by their own app/.gitignore) without opting into
   * the Xcode-specific default excludes and force-includes.
   */
  nestedGitignore?: boolean;
  basisCacheDir: string;
  log?: IgnoreLogger;
};

function normalizeRelativePath(relativePath: string): string {
  return relativePath
    .split(path.sep)
    .join('/')
    .replace(/^\.\/+/, '')
    .replace(/\/+/g, '/');
}

// Linear-time replacement for `.replace(/\/+$/, '')`: that regex backtracks
// quadratically on long runs of '/' (flagged by CodeQL as polynomial ReDoS).
function stripTrailingSlashes(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === '/') end--;
  return end === s.length ? s : s.slice(0, end);
}

type GitTrackedSets = {
  tracked: Set<string>;
  prefixes: Set<string>;
};

async function getGitTrackedSets(rootDir: string): Promise<GitTrackedSets | null> {
  try {
    const { stdout } = await execFileAsync('git', ['ls-files', '-z'], {
      cwd: rootDir,
      maxBuffer: 256 * 1024 * 1024,
    });
    const tracked = new Set<string>();
    const prefixes = new Set<string>();
    for (const file of stdout.split('\0')) {
      if (!file) continue;
      tracked.add(file);
      let idx = file.lastIndexOf('/');
      while (idx > 0) {
        prefixes.add(file.substring(0, idx));
        idx = file.lastIndexOf('/', idx - 1);
      }
    }
    return { tracked, prefixes };
  } catch {
    return null;
  }
}

// Root-anchored (top-level only) default excludes; nested build junk is the
// project's own nested .gitignore's job. xcuserdata/.dSYM below are any-depth.
const XCODE_DEFAULT_EXCLUDE_PREFIXES = [
  'build/',
  '.build/',
  'DerivedData/',
  'Index.noindex/',
  'ModuleCache.noindex/',
  '.index-build/',
  '.swiftpm/',
  'Pods/',
  'Carthage/Build/',
];

/**
 * Builds the layered sync ignore predicate. First decisive answer wins:
 *
 *  1. The basis cache: excluded, never overridable.
 *  2. User include (--include): explicit intent beats --ignore and every
 *     overridable exclusion.
 *  3. User ignore (--ignore): explicit exclusion beats built-in force-includes.
 *  4. `.git`, `.DS_Store` and the caller's builtinExcludes.
 *  5. Default Xcode/dependency excludes (when xcodeDefaults is set).
 *  6. Built-in force-include: `*.xcconfig` and `.env` files (gitignored
 *     xcconfigs and env files are still required to reproduce the build
 *     remotely; Expo app configs routinely read `.env`). Gitignored projects
 *     are NOT force-included: limbuild regenerates them from project.yml, and
 *     exact-version holdouts force-sync theirs with `--include`.
 *  7. `.gitignore` chain: the root file, plus nested ones with git semantics
 *     when xcodeDefaults is set (rules bind relative to their containing
 *     directory, deeper files override shallower ones).
 *     Directory pruning in the walk means only layers 2 and 6 can reach a
 *     file whose parent directory is gitignore-excluded, and only when the
 *     predicate matches the pruned parent directory paths too.
 */
export async function createIgnoreFn(rootDir: string, options: IgnoreFnOptions): Promise<IgnoreFn> {
  const rootResolved = path.resolve(rootDir);

  // Per-directory .gitignore instances, lazily loaded; key is the dir path
  // relative to the root ('' = root), value null when the dir has none.
  // ignorecase: false matches git's default semantics. The package defaults to true,
  // which silently drops e.g. `Vendor/` when .gitignore says `vendor/` (Ruby convention).
  // allowRelativePaths: true so a `../`-style path doesn't throw mid-sync — treat it as
  // "not ignored" and let it through, since the cost of dropping a needed file is higher
  // than including an unexpected one.
  const dirIgnores = new Map<string, Ignore | null>();
  const gitignoreFor = (dirRel: string): Ignore | null => {
    let ig = dirIgnores.get(dirRel);
    if (ig !== undefined) return ig;
    try {
      const content = fs.readFileSync(
        path.join(rootResolved, dirRel.split('/').join(path.sep), '.gitignore'),
        'utf-8',
      );
      ig = ignorePkg({ ignorecase: false, allowRelativePaths: true }).add(content);
    } catch {
      ig = null;
    }
    dirIgnores.set(dirRel, ig);
    return ig;
  };

  // xcodeDefaults selects "Xcode project sync mode": besides the default junk
  // excludes it also enables nested-.gitignore honoring and the project-file
  // force-includes below. Callers that don't set it (e.g. the app-bundle
  // install sync) keep the legacy behavior: root-only .gitignore and no
  // project force-includes, so a build artifact isn't reshaped by gitignore
  // files or Xcode-specific rules that happen to sit inside it.
  const nestedGitignore = options.nestedGitignore ?? !!options.xcodeDefaults;

  // Evaluates the .gitignore chain for a path (trailing slash preserved so
  // dir-only rules like `build/` match the directory itself). Files are
  // consulted root-to-deepest; the last decisive match wins, so deeper
  // files naturally override shallower ones. When nestedGitignore is off,
  // only the root .gitignore is consulted.
  const gitignoreDecision = (testPath: string): { ignored: boolean; rule?: string } | undefined => {
    const withoutTrailingSlash = stripTrailingSlashes(testPath);
    const trailingSlash = testPath.endsWith('/') ? '/' : '';
    const parts = withoutTrailingSlash.split('/');
    let decision: { ignored: boolean; rule?: string } | undefined;
    const depth = nestedGitignore ? parts.length : 1;
    for (let i = 0; i < depth; i++) {
      const ig = gitignoreFor(parts.slice(0, i).join('/'));
      if (!ig) continue;
      const result = ig.test(parts.slice(i).join('/') + trailingSlash);
      if (result.ignored || result.unignored) {
        decision = { ignored: result.ignored };
        const rule = (result as { rule?: { pattern?: string } }).rule?.pattern;
        if (rule !== undefined) decision.rule = rule;
      }
    }
    return decision;
  };

  const basisCacheRelative = stripTrailingSlashes(
    normalizeRelativePath(path.relative(rootResolved, options.basisCacheDir)),
  );
  const shouldIgnoreBasisCache =
    basisCacheRelative &&
    basisCacheRelative !== '.' &&
    basisCacheRelative !== '..' &&
    !basisCacheRelative.startsWith('../');

  const trackedSets = await getGitTrackedSets(rootResolved);
  const log = options.log;
  // Dedupe by .gitignore rule so a single bad rule doesn't spam the log per matched file.
  const warnedRules = new Set<string>();
  // The --ignore predicate hides which pattern matched, so only its first tracked drop is reported.
  let warnedAdditional = false;
  const warn = (msg: string) => {
    if (log) {
      log('warn', msg);
    } else {
      console.warn('[FolderSync]', msg);
    }
  };
  const isTracked = (p: string) =>
    !!trackedSets && (trackedSets.tracked.has(p) || trackedSets.prefixes.has(p));

  return (relativePath: string) => {
    const normalized = normalizeRelativePath(relativePath);
    if (!normalized) return false;
    const withoutTrailingSlash = stripTrailingSlashes(normalized);

    // 1. The basis cache must not sync itself, even when --include matches.
    if (
      shouldIgnoreBasisCache &&
      (withoutTrailingSlash === basisCacheRelative ||
        withoutTrailingSlash.startsWith(`${basisCacheRelative}/`))
    ) {
      return true;
    }
    // 2. User include.
    if (options.include?.(normalized)) return false;
    // 3. User ignore. A regex like `.build` also matches `android/build.gradle.kts`,
    // so dropping a tracked path is reported.
    if (options.additional?.(normalized)) {
      if (!warnedAdditional && isTracked(withoutTrailingSlash)) {
        warnedAdditional = true;
        warn(
          `An ignore pattern is dropping '${withoutTrailingSlash}', which is tracked in git, so it will not sync. If that is not intended: ignore patterns are unanchored regular expressions, so '.' matches any character and a match can start anywhere in the path. Escape dots and anchor the pattern, for example '^\\.build/'.`,
        );
      }
      return true;
    }
    // 4. Built-in excludes, including the caller's.
    if (
      withoutTrailingSlash === '.git' ||
      withoutTrailingSlash.startsWith('.git/') ||
      withoutTrailingSlash.endsWith('/.git') ||
      withoutTrailingSlash.includes('/.git/') ||
      withoutTrailingSlash === '.DS_Store' ||
      withoutTrailingSlash.endsWith('/.DS_Store') ||
      options.builtinExcludes?.(normalized)
    ) {
      return true;
    }
    // 5. Default Xcode/dependency excludes.
    if (options.xcodeDefaults) {
      for (const prefix of XCODE_DEFAULT_EXCLUDE_PREFIXES) {
        if (normalized.startsWith(prefix)) return true;
      }
      if (normalized.includes('/xcuserdata/') || normalized.includes('.dSYM/')) return true;
    }
    // 6. Built-in force-include: gitignored xcconfigs and .env files are
    // still required to reproduce the build remotely (Expo app configs read
    // .env / .env.local / .env.production at prebuild time). Gitignored
    // .xcodeproj bundles are NOT force-included: limbuild regenerates them
    // from project.yml, and exact-version holdouts force-sync theirs with
    // --include.
    if (withoutTrailingSlash.endsWith('.xcconfig')) return false;
    const basename = withoutTrailingSlash.slice(withoutTrailingSlash.lastIndexOf('/') + 1);
    if (basename.endsWith('.env') || basename.startsWith('.env.')) return false;
    // 7. The .gitignore chain.
    const decision = gitignoreDecision(normalized);
    if (decision?.ignored) {
      if (isTracked(withoutTrailingSlash)) {
        const rule = decision.rule ?? '<unknown>';
        if (!warnedRules.has(rule)) {
          warnedRules.add(rule);
          warn(
            `.gitignore rule '${rule}' is dropping '${withoutTrailingSlash}', which is tracked in git. The remote build will not see this path. Remove or scope the rule, or pass --include, if you need it synced.`,
          );
        }
      }
      return true;
    }
    return false;
  };
}
