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

const PACKAGE_DIR = 'node_modules/@limrun/api';
const GUIDES_INDEX = `${PACKAGE_DIR}/docs/README.md`;
// A start marker that lost its end marker must not pair with a later one, or the text between them is lost.
const BLOCK_PATTERN =
  /<!-- BEGIN:limrun-sdk-guides -->(?:(?!<!-- BEGIN:limrun-sdk-guides -->)[\s\S])*?<!-- END:limrun-sdk-guides -->/;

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
  let dir = projectRoot;
  while (!fs.existsSync(path.join(dir, PACKAGE_DIR))) {
    if (dir === path.dirname(dir)) return undefined;
    dir = path.dirname(dir);
  }
  const file = path.join(dir, GUIDES_INDEX);
  return fs.existsSync(file) ? path.relative(projectRoot, file).split(path.sep).join('/') : undefined;
}

/**
 * Claude Code reads AGENTS.md only while the project has no Claude file. Creating one would hide
 * the AGENTS.md, so only an existing one gets the block, unless it imports AGENTS.md.
 */
function instructionFiles(projectRoot: string): string[] {
  const agentsFile = path.join(projectRoot, 'AGENTS.md');
  const claudeFile = ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md']
    .map((name) => path.join(projectRoot, name))
    .find((file) => fs.existsSync(file));
  return claudeFile && !importsFile(claudeFile, agentsFile) ? [agentsFile, claudeFile] : [agentsFile];
}

/**
 * Counts only an import on a line of its own before any code block. A missed import repeats a line,
 * but an example taken for an import would leave Claude Code without the guides.
 */
function importsFile(file: string, imported: string): boolean {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    // Writing the block reports why the file cannot be read.
    return false;
  }
  const [beforeCode] = text.split(/^\s*(?:```|~~~)/m);
  return [...beforeCode!.matchAll(/^@(\S+)\s*$/gm)].some(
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
    if (text.includes(guidesIndex)) return { path: file, status: 'unchanged' };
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
