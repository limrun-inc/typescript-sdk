import { BuildFailureHints, printBuildHints, type BuildPlatform } from './build-failure-hints';
import { Errors } from '@oclif/core';
import type { GradleClient } from '@limrun/api/resources/gradle-instances-helpers';
import type { ExecChildProcess } from '@limrun/api/exec-client';
import { formatDurationMs } from './duration';
import { formatBytes } from './bytes';

type BuildClient = Pick<GradleClient, 'sync' | 'run'>;
type ReportError = (message: string, options: { exit: number }) => never;

export async function syncBuildProject(
  client: BuildClient,
  options: Parameters<BuildClient['sync']>[1],
  info: (message: string) => void,
): Promise<void> {
  const directory = process.cwd();
  info(`Syncing ${directory}...`);
  const started = Date.now();
  const result = await client.sync(directory, options);
  const size = result.bytesSent === undefined ? '' : ` (${formatBytes(result.bytesSent)} sent)`;
  info(`Sync completed in ${formatDurationMs(Date.now() - started)}${size}.`);
}

export async function streamBuildCommand(
  proc: ExecChildProcess,
  // Hints suggest lim xcode and lim gradle commands, so commands outside a build sandbox pass none.
  platform: BuildPlatform | undefined,
  error: ReportError,
  failure = 'Command failed',
  outputJson?: (
    result: Awaited<ExecChildProcess> & { stdout: string; stderr: string; hints?: string[] },
  ) => void,
): Promise<void> {
  const failureHints = platform && new BuildFailureHints(platform, proc);
  let stdout = '';
  let stderr = '';
  proc.stdout.on('data', (line: string) => {
    if (outputJson) stdout += line + '\n';
    else process.stdout.write(line + '\n');
  });
  proc.stderr.on('data', (line: string) => {
    if (outputJson) stderr += line + '\n';
    else process.stderr.write(line + '\n');
  });
  const result = await proc;
  // A process here exits with the low 8 bits of its code, and a Windows exit code has 32, so a
  // failure whose low byte is zero exits with 1 instead of reading as success. The -1 of a killed
  // process stays, since withAuth goes by it. It exits with the same 255.
  const exit = result.exitCode === -1 ? -1 : result.exitCode & 0xff || 1;
  const hints = failureHints?.getHints(result) ?? [];
  if (outputJson) {
    outputJson({ ...result, stdout, stderr, ...(hints.length && { hints }) });
    if (result.exitCode !== 0) Errors.exit(exit);
    return;
  }
  printBuildHints(hints);
  if (result.exitCode === 0) return;
  if (result.timedOut) {
    error(
      result.incomplete && result.incomplete.reason !== 'timeout' ?
        `${result.incomplete.message}.`
      : 'Timed out waiting for the command to finish; the remote command may still be running.',
      { exit },
    );
  }
  error(`${failure} with exit code ${result.exitCode}.`, { exit });
}
