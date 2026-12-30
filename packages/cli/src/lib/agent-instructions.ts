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
const BLOCK_LINES = [
  '<!-- BEGIN:limrun-sdk-guides -->',
  `Before you write code with \`@limrun/api\`, read \`${GUIDES_INDEX}\` and the guide it lists for the task.`,
  '<!-- END:limrun-sdk-guides -->',
];
// A start marker that lost its end marker must not pair with a later one, or the text between them is lost.
const BLOCK_PATTERN =
  /<!-- BEGIN:limrun-sdk-guides -->(?:(?!<!-- BEGIN:limrun-sdk-guides -->)[\s\S])*?<!-- END:limrun-sdk-guides -->/;
// Claude Code ignores imports in code spans, where a backtick precedes the @.
const AGENTS_IMPORT_PATTERN = /(?:^|\s)@(\S*AGENTS\.md)(?=\s|$)/g;

/** Points the project's coding agents at the guides inside its installed `@limrun/api`. */
export function addSdkGuidesPointer(projectRoot: string): InstructionsResult[] {
  // A project that has the package only through another one does not write code with it.
  if (!projectDependsOn(projectRoot, '@limrun/api')) return [];
  if (!fs.existsSync(path.join(projectRoot, GUIDES_INDEX))) {
    return [
      {
        path: path.join(projectRoot, 'AGENTS.md'),
        status: 'skipped',
        reason: `${GUIDES_INDEX} not found; @limrun/api includes it in versions after 0.110.1`,
      },
    ];
  }
  return instructionFiles(projectRoot).map((file) => writeBlock(projectRoot, file));
}

/**
 * Claude Code reads AGENTS.md only while the project has no CLAUDE.md. Creating a CLAUDE.md would
 * hide the AGENTS.md, so only an existing one that does not import AGENTS.md gets the block.
 */
function instructionFiles(projectRoot: string): string[] {
  const agentsFile = path.join(projectRoot, 'AGENTS.md');
  const claudeFiles = [
    path.join(projectRoot, 'CLAUDE.md'),
    path.join(projectRoot, '.claude', 'CLAUDE.md'),
  ].filter((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  const imported = claudeFiles.some((file) =>
    [...fs.readFileSync(file, 'utf8').matchAll(AGENTS_IMPORT_PATTERN)].some(
      ([, target]) => path.resolve(path.dirname(file), target!) === agentsFile,
    ),
  );
  return [agentsFile, ...(imported ? [] : claudeFiles.slice(0, 1))];
}

function writeBlock(projectRoot: string, file: string): InstructionsResult {
  if (linksOutside(projectRoot, file)) {
    return { path: file, status: 'skipped', reason: 'it is a broken link or leads outside this project' };
  }
  try {
    const content = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
    if (!isUtf8(content)) return { path: file, status: 'skipped', reason: 'it is not UTF-8 text' };
    const text = content.toString('utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const block = BLOCK_LINES.join(eol);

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
