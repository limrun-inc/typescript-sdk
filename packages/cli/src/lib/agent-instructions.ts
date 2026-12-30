import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { projectDependsOn } from './project-detection';

export type InstructionsStatus = 'added' | 'updated' | 'unchanged' | 'skipped';

export interface InstructionsResult {
  path: string;
  status: InstructionsStatus;
  reason?: string;
}

const GUIDES_INDEX = 'node_modules/@limrun/api/docs/README.md';
// A start marker that lost its end marker must not pair with a later one, or the text between them is lost.
const BLOCK_PATTERN =
  /<!-- BEGIN:limrun-sdk-guides -->(?:(?!<!-- BEGIN:limrun-sdk-guides -->)[\s\S])*?<!-- END:limrun-sdk-guides -->/;
// Claude Code ignores imports in code blocks and code spans.
const CODE_PATTERN = /^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1|`[^`\n]*`/gm;
const AGENTS_IMPORT_PATTERN = /(?:^|\s)@(\S*AGENTS\.md)(?=\s|$)/g;

/** Points the project's coding agents at the guides inside its installed `@limrun/api`. */
export function addSdkGuidesPointer(projectRoot: string): InstructionsResult[] {
  // A project that has the package only through another one does not write code with it.
  if (!projectDependsOn(projectRoot, '@limrun/api')) return [];
  const guidesIndex = findGuidesIndex(projectRoot);
  if (!guidesIndex) {
    return [
      {
        path: path.join(projectRoot, 'AGENTS.md'),
        status: 'skipped',
        reason: `${GUIDES_INDEX} not found; @limrun/api includes it in versions after 0.110.1`,
      },
    ];
  }
  return instructionFiles(projectRoot).map((file) => writeBlock(projectRoot, file, guidesIndex));
}

/** Workspaces keep a shared package in a parent folder's node_modules, so this looks upwards as Node does. */
function findGuidesIndex(projectRoot: string): string | undefined {
  for (let dir = projectRoot; ; dir = path.dirname(dir)) {
    const file = path.join(dir, GUIDES_INDEX);
    if (fs.existsSync(file)) return path.relative(projectRoot, file).split(path.sep).join('/');
    if (dir === path.dirname(dir)) return undefined;
  }
}

/**
 * Claude Code reads AGENTS.md only while the project has no Claude file. Creating one would hide
 * the AGENTS.md, so only an existing one gets the block, and only when none imports AGENTS.md.
 */
function instructionFiles(projectRoot: string): string[] {
  const agentsFile = path.join(projectRoot, 'AGENTS.md');
  const claudeFiles = ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md']
    .map((name) => path.join(projectRoot, name))
    .filter((file) => fs.existsSync(file));
  const imported = claudeFiles.some((file) => importsFile(file, agentsFile));
  return [agentsFile, ...(imported ? [] : claudeFiles.slice(0, 1))];
}

function importsFile(file: string, imported: string): boolean {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    // Writing the block reports why the file cannot be read.
    return false;
  }
  return [...text.replace(CODE_PATTERN, '').matchAll(AGENTS_IMPORT_PATTERN)].some(
    ([, target]) => path.resolve(path.dirname(file), target!) === imported,
  );
}

function writeBlock(projectRoot: string, file: string, guidesIndex: string): InstructionsResult {
  try {
    if (linksOutside(projectRoot, file)) {
      return { path: file, status: 'skipped', reason: 'it is a broken link or leads outside this project' };
    }
    const content = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
    if (!isUtf8(content)) return { path: file, status: 'skipped', reason: 'it is not UTF-8 text' };
    const text = content.toString('utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const block = [
      '<!-- BEGIN:limrun-sdk-guides -->',
      `Before you write code with \`@limrun/api\`, read \`${guidesIndex}\` and the guide it lists for the task.`,
      '<!-- END:limrun-sdk-guides -->',
    ].join(eol);

    if (BLOCK_PATTERN.test(text)) {
      const next = text.replace(BLOCK_PATTERN, () => block);
      if (next === text) return { path: file, status: 'unchanged' };
      fs.writeFileSync(file, next);
      return { path: file, status: 'updated' };
    }
    // A line that someone pasted from the README already does the job.
    if (text.includes(GUIDES_INDEX)) return { path: file, status: 'unchanged' };
    const gap =
      text === '' ? ''
      : text.endsWith('\n') ? eol
      : eol + eol;
    fs.writeFileSync(file, text + gap + block + eol);
    return { path: file, status: 'added' };
  } catch (err) {
    // The skills are already in place, so the install still reports them.
    return { path: file, status: 'skipped', reason: err instanceof Error ? err.message : String(err) };
  }
}

/** A link in a cloned project must not make lim write outside it, not even by creating the file it names. */
function linksOutside(projectRoot: string, file: string): boolean {
  if (!fs.existsSync(file)) {
    return fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
  }
  return !fs.realpathSync(file).startsWith(fs.realpathSync(projectRoot) + path.sep);
}
