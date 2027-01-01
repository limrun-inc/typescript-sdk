import { execFile } from 'node:child_process';
import { repository, setVariable } from './github';
jest.mock('node:child_process', () => ({ execFile: jest.fn() }));
const mock = execFile as unknown as jest.Mock;
beforeEach(() => mock.mockReset());
function output(text: string) {
  mock.mockImplementationOnce((_cmd, _args, _opts, cb) => cb(null, { stdout: text }));
}
test('resolves GitHub repository, numeric IDs and default branch without prompting', async () => {
  output('git@github.com:Team/Mobile.git\n');
  output('Team/Mobile\ttrunk\t12\t34\n');
  expect(await repository()).toEqual({ repo: 'Team/Mobile', branch: 'trunk', ownerId: '12', repoId: '34' });
  expect(mock.mock.calls[1][1]).toContain('repos/Team/Mobile');
});
test('uses exact names if gh is unavailable and refuses to invent a branch', async () => {
  const unavailable = (_cmd: unknown, _args: unknown, _opts: unknown, cb: (e: Error) => void) =>
    cb(new Error('not found'));
  mock.mockImplementation(unavailable);
  expect(await repository('Team/app', 'main')).toEqual({ repo: 'Team/app', branch: 'main' });
  await expect(repository('Team/app')).rejects.toMatchObject({ code: 'MISSING_BRANCH' });
  await expect(setVariable('Team/app', 'binding_example')).rejects.toMatchObject({
    code: 'GITHUB_VARIABLE_FAILED',
    bindingId: 'binding_example',
    suggestions: expect.arrayContaining([expect.stringContaining('gh variable set LIMRUN_BINDING_ID')]),
  });
});
test('refuses to bind a redirected repository or an invalid branch', async () => {
  output('other/mobile\tmain\t12\t34');
  await expect(repository('team/mobile', 'main')).rejects.toMatchObject({ code: 'REPOSITORY_CHANGED' });
  output('team/mobile\tmain\t12\t34');
  await expect(repository('team/mobile', 'refs/heads/main')).rejects.toMatchObject({
    code: 'INVALID_BRANCH',
  });
});
