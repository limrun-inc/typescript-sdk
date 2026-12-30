import fs from 'node:fs';
import path from 'node:path';
import { projectDependsOn } from './project-detection';
import type { AgentId } from './skills';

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
const BLOCK_PATTERN = /<!-- BEGIN:limrun-sdk-guides -->[\s\S]*?<!-- END:limrun-sdk-guides -->/;
// Claude Code ignores imports in code spans, where a backtick precedes the @.
const AGENTS_IMPORT_PATTERN = /(^|\s)@(\.{1,2}\/)?AGENTS\.md(?=\s|$)/;

/** Points the project's coding agents at the guides inside its installed `@limrun/api`. */
export function addSdkGuidesPointer(projectRoot: string, agents: AgentId[]): InstructionsResult[] {
  // The package can also be here only because another package needs it.
  if (!projectDependsOn(projectRoot, '@limrun/api')) return [];
  if (!fs.existsSync(path.join(projectRoot, GUIDES_INDEX))) {
    return [
      {
        path: path.join(projectRoot, 'AGENTS.md'),
        status: 'skipped',
        reason: `${GUIDES_INDEX} not found; install the latest @limrun/api and run this again`,
      },
    ];
  }
  return instructionFiles(projectRoot, agents).map((file) => writeBlock(projectRoot, file));
}

/**
 * Claude Code reads AGENTS.md only while the project has no CLAUDE.md. Creating a CLAUDE.md would
 * hide the AGENTS.md, so only an existing one that does not lead to AGENTS.md gets the block.
 */
function instructionFiles(projectRoot: string, agents: AgentId[]): string[] {
  const agentsFile = path.join(projectRoot, 'AGENTS.md');
  const claudeFiles = [
    path.join(projectRoot, 'CLAUDE.md'),
    path.join(projectRoot, '.claude', 'CLAUDE.md'),
  ].filter((file) => fs.existsSync(file));
  const leadsToAgentsFile = claudeFiles.some(
    (file) =>
      AGENTS_IMPORT_PATTERN.test(fs.readFileSync(file, 'utf8')) ||
      (fs.existsSync(agentsFile) && fs.realpathSync(file) === fs.realpathSync(agentsFile)),
  );
  const claudeFile = agents.includes('claude') && !leadsToAgentsFile ? claudeFiles[0] : undefined;
  if (!claudeFile) return [agentsFile];
  return agents.length > 1 ? [agentsFile, claudeFile] : [claudeFile];
}

function writeBlock(projectRoot: string, file: string): InstructionsResult {
  if (linksOutside(projectRoot, file)) {
    return { path: file, status: 'skipped', reason: 'it links to a file outside this project' };
  }
  const exists = fs.existsSync(file);
  const text = exists ? fs.readFileSync(file, 'utf8') : '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = BLOCK_LINES.join(eol);

  let next = text;
  let status: InstructionsStatus = 'added';
  if (BLOCK_PATTERN.test(text)) {
    next = text.replace(BLOCK_PATTERN, () => block);
    status = 'updated';
  } else if (!text.includes(GUIDES_INDEX)) {
    // A line that someone pasted from the README already does the job.
    const gap =
      text === '' ? ''
      : text.endsWith('\n') ? eol
      : eol + eol;
    next = text + gap + block + eol;
  }
  if (next === text) return { path: file, status: 'unchanged' };
  fs.writeFileSync(file, next);
  return { path: file, status };
}

/** A link in a cloned project must not make lim write outside it, not even by creating the file it names. */
function linksOutside(projectRoot: string, file: string): boolean {
  if (!fs.existsSync(file)) {
    return fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
  }
  return !fs.realpathSync(file).startsWith(fs.realpathSync(projectRoot) + path.sep);
}
