import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

/** The agent every Limrun macOS instance runs. Its presence marks this machine as one. */
export const MACOS_GUEST_AGENT = '/usr/local/libexec/limacvm-agent';

/** The agent's exit status when the instance cannot read secrets at all. */
const UNAVAILABLE = 3;
const MAX_SECRET_BYTES = 64 * 1024;
/** Beyond the agent's own 40-second bound on the host, so a stuck agent fails the read. */
const TIMEOUT_MS = 60_000;

/**
 * Returns the agent's path inside a Limrun macOS instance, where a secret read goes through
 * the instance's role instead of an API key. An explicit key (--api-key, LIM_API_KEY) keeps
 * the usual path, so a customer can still read as themselves.
 */
export function macosGuestAgent(apiKey: unknown, agent = MACOS_GUEST_AGENT): string | undefined {
  if (apiKey || process.env['LIM_API_KEY']) return undefined;
  return existsSync(agent) ? agent : undefined;
}

/** Reads a secret's exact bytes through the instance's role. target is a secret ID or name/<name>. */
export function readMacosGuestSecret(agent: string, target: string, timeoutMs = TIMEOUT_MS): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(agent, ['read-secret', target], { stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let length = 0;
    let errorLength = 0;
    let stopped = false;
    const stop = (message: string) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      out.forEach((chunk) => chunk.fill(0));
      // Descendants may keep the pipes open after the agent exits.
      child.stdout.destroy();
      child.stderr.destroy();
      child.kill('SIGKILL');
      reject(new Error(message));
    };
    const timer = setTimeout(() => stop("The instance's agent did not answer. Try again."), timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => {
      length += chunk.length;
      if (length > MAX_SECRET_BYTES || stopped) {
        chunk.fill(0);
        stop('Secret values must be at most 64 KiB.');
      } else out.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      errorLength += chunk.length;
      if (errorLength <= MAX_SECRET_BYTES) err.push(chunk);
    });
    child.on('error', (error) => stop(`Could not run the instance's agent: ${error.message}`));
    child.on('close', (code) => {
      if (stopped) return;
      clearTimeout(timer);
      const value = code === 0 ? Buffer.concat(out) : undefined;
      out.forEach((chunk) => chunk.fill(0));
      if (value) return resolve(value);
      if (code === UNAVAILABLE)
        return reject(
          new Error(
            "This macOS instance cannot read your organization's secrets. Pass --api-key to read as yourself.",
          ),
        );
      const reason = Buffer.concat(err)
        .toString()
        .trim()
        .replace(/^limrun: /, '');
      reject(new Error(`Failed to read secret: ${reason || `the instance's agent exited with ${code}`}`));
    });
  });
}
