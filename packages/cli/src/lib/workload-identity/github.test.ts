import { execFile } from 'node:child_process';
import { repository } from './github';
jest.mock('node:child_process', () => ({ execFile: jest.fn() }));
const mock = execFile as unknown as jest.Mock;
beforeEach(() => mock.mockReset());
function output(text: string) {
  mock.mockImplementationOnce((_cmd, _args, _opts, cb) => cb(null, { stdout: text }));
}
test('reads only local Git metadata and follows the tracked default branch', async () => {
  output('git@github.com:Team/Mobile.git');
  output('refs/remotes/origin/release/stable');
  expect(await repository()).toEqual({ repo: 'Team/Mobile', branch: 'release/stable' });
  expect(mock.mock.calls.map(([exe, args]) => [exe, args])).toEqual([
    ['git', ['config', '--get', 'remote.origin.url']],
    ['git', ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']],
  ]);
});
test('accepts explicit inputs outside a checkout without invoking any command', async () => {
  expect(await repository('Team/app', 'main')).toEqual({ repo: 'Team/app', branch: 'main' });
  expect(mock).not.toHaveBeenCalled();
});
test('requires an explicit branch when origin/HEAD is missing or belongs to another repo', async () => {
  output('https://github.com/team/mobile.git');
  output('');
  await expect(repository()).rejects.toMatchObject({ code: 'MISSING_BRANCH' });
  output('https://github.com/other/mobile.git');
  await expect(repository('team/mobile')).rejects.toMatchObject({ code: 'MISSING_BRANCH' });
});
test('rejects invalid repositories and full refs', async () => {
  await expect(repository('Team/app;echo', 'main')).rejects.toMatchObject({ code: 'MISSING_REPOSITORY' });
  await expect(repository('team/mobile', 'refs/heads/main')).rejects.toMatchObject({
    code: 'INVALID_BRANCH',
  });
});
