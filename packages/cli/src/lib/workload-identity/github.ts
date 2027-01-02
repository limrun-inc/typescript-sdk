import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fail } from '../permissions';

const execute = promisify(execFile);
async function git(...args: string[]) {
  try {
    const { stdout } = await execute('git', args, { timeout: 15000 });
    return stdout.trim();
  } catch {
    return '';
  }
}

const repoPattern = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/;
export async function repository(input?: string, branch?: string) {
  const remote = input && branch ? '' : await git('config', '--get', 'remote.origin.url');
  const origin = /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([^/]+\/[^/]+?)\/?$/i
    .exec(remote)?.[1]
    ?.replace(/\.git$/, '');
  const repo = input ?? origin;
  if (!repo || !repoPattern.test(repo) || /\/\.{1,2}$/.test(repo))
    fail('MISSING_REPOSITORY', 'Expected a GitHub repository.', [
      'Pass --repo OWNER/REPO or run inside a repository with a github.com origin.',
    ]);

  // Never infer a trusted branch from the current checkout or an unrelated remote.
  if (branch === undefined && repo === origin) {
    const head = await git('symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD');
    const prefix = 'refs/remotes/origin/';
    if (head.startsWith(prefix)) branch = head.slice(prefix.length);
  }
  if (!branch?.trim())
    fail('MISSING_BRANCH', 'Could not determine the branch from origin/HEAD.', [
      'Pass the trusted branch explicitly, for example --branch main.',
    ]);
  if (/[\p{Cc} ~^:?*\[\\]/u.test(branch) || branch.startsWith('refs/heads/'))
    fail('INVALID_BRANCH', 'Expected a short branch name.', [
      'Pass --branch main without the refs/heads/ prefix.',
    ]);
  return { repo, branch };
}
