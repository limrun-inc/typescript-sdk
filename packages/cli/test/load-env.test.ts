import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseEnv as nodeParseEnv } from 'node:util';
import ts from 'typescript';

import { parseEnv } from '../src/lib/load-env';

const loader = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/load-env.ts'), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;

function loadEnv(contents?: string, existingValue?: string, customPath = false): Record<string, string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'limrun-cli-env-test-'));
  const env = { ...process.env };
  delete env['LIM_ENV_TEST_VALUE'];
  delete env['LIM_ENV_TEST_EMPTY'];
  delete env['DOTENV_CONFIG_PATH'];
  if (existingValue !== undefined) env['LIM_ENV_TEST_VALUE'] = existingValue;
  if (customPath) env['DOTENV_CONFIG_PATH'] = path.join(dir, '.env.custom');
  try {
    if (contents !== undefined)
      fs.writeFileSync(path.join(dir, customPath ? '.env.custom' : '.env'), contents);
    const output = execFileSync(
      process.execPath,
      [
        '-e',
        `${loader}\nprocess.stdout.write(JSON.stringify({value: process.env.LIM_ENV_TEST_VALUE, empty: process.env.LIM_ENV_TEST_EMPTY}));`,
      ],
      { cwd: dir, env, encoding: 'utf8' },
    );
    return JSON.parse(output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('CLI starts without a project .env file', () => {
  expect(loadEnv()).toEqual({});
});

test('CLI loads quoted values, comments, exports, and empty values', () => {
  expect(loadEnv('export LIM_ENV_TEST_VALUE="quoted # value" # comment\r\nLIM_ENV_TEST_EMPTY=\r\n')).toEqual({
    value: 'quoted # value',
    empty: '',
  });
});

test.each(['from-shell', ''])('CLI preserves a shell value of %j', (value) => {
  expect(loadEnv('LIM_ENV_TEST_VALUE=from-file\n', value)).toEqual({ value });
});

test('CLI honors a custom .env path', () => {
  expect(loadEnv('LIM_ENV_TEST_VALUE=custom-file\n', undefined, true)).toEqual({ value: 'custom-file' });
});

// The CLI parses .env files itself so it runs on Node before 20.12. Every file must read the
// same as with Node's own parser, which the CLI used before and which older Node lacks.
(typeof nodeParseEnv === 'function' ? test.each : test.skip.each)([
  'A=1\nB=two words\n',
  'export A=1',
  'A="quoted # value" # comment',
  "A='single \\n stays'",
  'A="double \\n expands"',
  'A=`back tick`',
  'A="multi\nline"\nB=2',
  "A='multi\nline'\nB=2",
  'A=value # comment\nB=#hash',
  '# comment only\n\n  A = spaced  \n',
  'A=1\r\nB=2\r\n',
  'A=\nB=',
  'A=1\nA=2',
  'A="unclosed\nB=2',
  'A=x=y',
  '  INDENTED=1',
  'NO_EQUALS\nA=1',
  'A="a"b\nC=3',
  'A="trailing   \nnext"\nB=2',
  "A='trailing   \nnext'\nB=2",
  'A="unclosed   \nB=2',
  'A=unquoted   \nB=2',
])('parses %j like Node', (content) => {
  expect(parseEnv(content)).toEqual({ ...nodeParseEnv(content) });
});
