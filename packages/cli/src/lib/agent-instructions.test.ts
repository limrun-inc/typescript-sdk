import fs from 'fs';
import os from 'os';
import path from 'path';
import { addSdkGuidesPointer } from './agent-instructions';

const POINTER = 'node_modules/@limrun/api/docs/README.md';

describe('addSdkGuidesPointer', () => {
  let tempDir: string;
  let project: string;

  const write = (name: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(project, name)), { recursive: true });
    fs.writeFileSync(path.join(project, name), text);
  };
  const read = (name: string) => fs.readFileSync(path.join(project, name), 'utf8');
  const exists = (name: string) => fs.existsSync(path.join(project, name));
  const add = () =>
    addSdkGuidesPointer(project).map(({ path: file, status }) => [path.relative(project, file), status]);

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-instructions-'));
    project = path.join(tempDir, 'project');
    write('package.json', JSON.stringify({ dependencies: { '@limrun/api': '^0.111.0' } }));
    write(POINTER, '# Guides');
  });

  afterEach(() => fs.rmSync(tempDir, { recursive: true, force: true }));

  test('creates only AGENTS.md, because a new CLAUDE.md would hide it from Claude Code', () => {
    expect(add()).toEqual([['AGENTS.md', 'added']]);
    expect(read('AGENTS.md')).toContain(POINTER);
    expect(exists('CLAUDE.md')).toBe(false);
  });

  test.each(['\n', '\r\n'])('keeps the text around the block and settles after one run (%j)', (eol) => {
    write('AGENTS.md', `# Rules${eol}`);
    expect(add()).toEqual([['AGENTS.md', 'added']]);
    const added = read('AGENTS.md');
    expect(added.startsWith(`# Rules${eol}${eol}<!-- BEGIN`)).toBe(true);
    if (eol === '\r\n') expect(added).not.toMatch(/[^\r]\n/);
    expect(add()).toEqual([['AGENTS.md', 'unchanged']]);

    write('AGENTS.md', `${added.replace('Before you write code', 'Old words')}## Mine $&${eol}`);
    expect(add()).toEqual([['AGENTS.md', 'updated']]);
    expect(read('AGENTS.md')).toBe(`${added}## Mine $&${eol}`);
  });

  test('leaves a line that was pasted from the README', () => {
    write('AGENTS.md', `Read \`${POINTER}\` first.\n`);
    expect(add()).toEqual([['AGENTS.md', 'unchanged']]);
  });

  test.each([
    ['CLAUDE.md', '# Claude\n', ['AGENTS.md', 'CLAUDE.md']],
    ['.claude/CLAUDE.md', '# Claude\n', ['AGENTS.md', '.claude/CLAUDE.md']],
    ['CLAUDE.md', 'Do not write `@AGENTS.md`.\n', ['AGENTS.md', 'CLAUDE.md']],
    ['CLAUDE.md', '```md\n@AGENTS.md\n```\n', ['AGENTS.md', 'CLAUDE.md']],
    ['CLAUDE.local.md', '# Mine\n', ['AGENTS.md', 'CLAUDE.local.md']],
    ['CLAUDE.md', '@AGENTS.md\n', ['AGENTS.md']],
    ['.claude/CLAUDE.md', '# Claude\n@../AGENTS.md\n', ['AGENTS.md']],
    ['.claude/CLAUDE.md', '@AGENTS.md\n', ['AGENTS.md', '.claude/CLAUDE.md']],
  ])('with %s holding %j, writes %j', (file, text, expected) => {
    write(file, text);
    expect(add()).toEqual(expected.map((name) => [name, 'added']));
  });

  test('a personal import does not keep the block out of the shared CLAUDE.md', () => {
    write('CLAUDE.md', '# Claude\n');
    write('CLAUDE.local.md', '@AGENTS.md\n');
    expect(add()).toEqual([
      ['AGENTS.md', 'added'],
      ['CLAUDE.md', 'added'],
    ]);
  });

  test('writes once when CLAUDE.md links to AGENTS.md', () => {
    write('AGENTS.md', '# Rules\n');
    fs.symlinkSync('AGENTS.md', path.join(project, 'CLAUDE.md'));
    add();
    expect(read('AGENTS.md').split('BEGIN:limrun-sdk-guides')).toHaveLength(2);
  });

  test('keeps the text after a start marker that lost its end marker', () => {
    write('AGENTS.md', '<!-- BEGIN:limrun-sdk-guides -->\nMy rules\n');
    add();
    add();
    expect(read('AGENTS.md')).toContain('My rules');
  });

  test('leaves a file in another encoding as it is', () => {
    const utf16 = Buffer.from('\ufeff# Règles\n', 'utf16le');
    fs.writeFileSync(path.join(project, 'AGENTS.md'), utf16);
    expect(add()).toEqual([['AGENTS.md', 'skipped']]);
    expect(fs.readFileSync(path.join(project, 'AGENTS.md')).equals(utf16)).toBe(true);
  });

  test('reports a file it cannot write instead of failing the install', () => {
    fs.mkdirSync(path.join(project, 'AGENTS.md'));
    fs.mkdirSync(path.join(project, 'CLAUDE.md'));
    expect(add()).toEqual([
      ['AGENTS.md', 'skipped'],
      ['CLAUDE.md', 'skipped'],
    ]);
  });

  test.each([true, false])(
    'does not follow a link out of the project (target exists: %s)',
    (targetExists) => {
      const outside = path.join(tempDir, 'outside.md');
      if (targetExists) fs.writeFileSync(outside, 'theirs');
      fs.symlinkSync(outside, path.join(project, 'AGENTS.md'));
      expect(add()).toEqual([['AGENTS.md', 'skipped']]);
      expect(fs.existsSync(outside) && fs.readFileSync(outside, 'utf8')).toBe(targetExists && 'theirs');
    },
  );

  test('does nothing when @limrun/api is only there for another package', () => {
    write('package.json', JSON.stringify({ dependencies: { '@limrun/ui': '^1.0.0' } }));
    expect(add()).toEqual([]);
    expect(exists('AGENTS.md')).toBe(false);
  });

  test('finds the guides of a workspace package in a parent node_modules', () => {
    fs.renameSync(path.join(project, 'node_modules'), path.join(tempDir, 'node_modules'));
    expect(add()).toEqual([['AGENTS.md', 'added']]);
    expect(read('AGENTS.md')).toContain(`\`../${POINTER}\``);
  });

  test('says so when the installed @limrun/api has no guides, even if a parent folder has another copy', () => {
    fs.cpSync(path.join(project, 'node_modules'), path.join(tempDir, 'node_modules'), { recursive: true });
    fs.rmSync(path.join(project, POINTER));
    expect(add()).toEqual([['AGENTS.md', 'skipped']]);
    expect(exists('AGENTS.md')).toBe(false);
  });
});
