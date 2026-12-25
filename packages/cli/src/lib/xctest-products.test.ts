import fs from 'fs';
import os from 'os';
import path from 'path';
import { chooseXctestrun, xctestSucceeded } from './xctest-products';

describe('chooseXctestrun', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-xctest-products-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('takes the only manifest in the folder', () => {
    fs.writeFileSync(path.join(dir, 'App_iphonesimulator26.0-arm64.xctestrun'), '');
    fs.mkdirSync(path.join(dir, 'Debug-iphonesimulator'));
    expect(chooseXctestrun(dir, undefined)).toEqual({ name: 'App_iphonesimulator26.0-arm64.xctestrun' });
  });

  it('asks for a choice among several, and explains an empty folder', () => {
    expect(chooseXctestrun(dir, undefined)).toEqual({ error: expect.stringContaining('No .xctestrun') });
    fs.writeFileSync(path.join(dir, 'A.xctestrun'), '');
    fs.writeFileSync(path.join(dir, 'B.xctestrun'), '');
    expect(chooseXctestrun(dir, undefined)).toEqual({ error: expect.stringContaining('--xctestrun') });
  });

  it('accepts a named manifest as a path inside the folder only', () => {
    fs.writeFileSync(path.join(dir, 'A.xctestrun'), '');
    expect(chooseXctestrun(dir, 'A.xctestrun')).toEqual({ name: 'A.xctestrun' });
    expect(chooseXctestrun(dir, path.join(dir, 'A.xctestrun'))).toEqual({ name: 'A.xctestrun' });
    expect(chooseXctestrun(dir, '../A.xctestrun')).toEqual({
      error: expect.stringContaining('must be inside'),
    });
    expect(chooseXctestrun(dir, 'B.xctestrun')).toEqual({ error: expect.stringContaining('No such') });
  });
});

describe('xctestSucceeded', () => {
  it('needs a finished plan without failures', () => {
    expect(xctestSucceeded({ type: 'summary', passed: 3, failed: 0, planFinished: true })).toBe(true);
    expect(xctestSucceeded({ type: 'summary', passed: 3, failed: 1, planFinished: true })).toBe(false);
    expect(xctestSucceeded({ type: 'summary', passed: 3, failed: 0, planFinished: false })).toBe(false);
    expect(xctestSucceeded(undefined)).toBe(false);
  });
});
