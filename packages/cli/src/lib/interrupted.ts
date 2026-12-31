import type { InstanceClient } from '@limrun/api';
import { InstanceConnectionLostError } from './instance-connection-lost';

/** How long a second Ctrl-C waits for the instance to answer a capture's stop. */
export const quitStopWaitMs = 5_000;

export type Interruption = {
  /** Resolves on the first Ctrl-C or stop request. */
  signalled: Promise<void>;
  /** Stops listening and lets the process exit once its work is done. */
  release: () => void;
};

/**
 * Listens for Ctrl-C or a stop request and keeps the process alive until one arrives or the
 * caller releases it. Listening before a capture starts lets an early Ctrl-C still stop it.
 * A second signal quits, as in the other commands, after onQuit has done what must not be cut
 * short; without onQuit it quits at once.
 */
export function interruption(onQuit?: () => Promise<void>): Interruption {
  let resolveSignalled = (): void => {};
  const signalled = new Promise<void>((resolve) => (resolveSignalled = resolve));
  const keepAlive = setInterval(() => {}, 1 << 30);
  let signals = 0;
  const onSignal = (signal: NodeJS.Signals): void => {
    signals++;
    if (signals === 1) {
      resolveSignalled();
      return;
    }
    if (signals > 2) return;
    if (!onQuit) {
      release();
      process.kill(process.pid, signal);
      return;
    }
    void onQuit().finally(() => process.exit(130));
  };
  const release = (): void => {
    clearInterval(keepAlive);
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  return { signalled, release };
}

/**
 * Waits for Ctrl-C or a stop request, or for what `watch` follows to end: `end()` returns, and
 * `end(reason)` throws, because the connection is gone for good. `watch` can return a function that
 * stops the watching, so that the command's own cleanup does not look like a loss.
 */
export function untilInterrupted(
  watch: (end: (reason?: string) => void) => (() => void) | void,
): Promise<void> {
  const { signalled, release } = interruption();
  let unwatch: (() => void) | void;
  return new Promise<void>((resolve, reject) => {
    void signalled.then(resolve);
    unwatch = watch((reason) => (reason ? reject(new InstanceConnectionLostError(reason)) : resolve()));
  }).finally(() => {
    unwatch?.();
    release();
  });
}

/** Keeps a `sync --watch` running until Ctrl-C or a stop request, and then stops its watcher. */
export async function watchUntilInterrupted(
  stopWatching: () => void | Promise<void>,
  warn: (line: string) => void,
): Promise<void> {
  await untilInterrupted(() => {});
  try {
    await stopWatching();
  } catch (error) {
    warn(`Failed to stop the watcher cleanly: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Calls `lost` once the client has given up reconnecting, until the returned function is called. A
 * client also reports `disconnected` right before it schedules its next try, so this looks again
 * after that.
 */
export function onConnectionLost(
  client: Pick<InstanceClient, 'getConnectionState' | 'onConnectionStateChange'>,
  lost: () => void,
): () => void {
  const look = () =>
    setImmediate(() => {
      if (client.getConnectionState() === 'disconnected') lost();
    });
  look();
  return client.onConnectionStateChange(look);
}

/** Resolves when promise settles or after ms, whichever comes first. */
export async function waitAtMost(promise: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    promise.catch(() => {}),
    new Promise<void>((resolve) => (timer = setTimeout(resolve, ms))),
  ]);
  clearTimeout(timer);
}

/**
 * Makes sure a capture's stop reaches the instance as the user quits, since pages can notice a
 * capture that keeps running. It waits a bounded time for the answer and says where the capture
 * stands. stop resolves to false when there was no capture of this command's to stop.
 */
export async function stopBeforeQuitting(what: string, stop: () => Promise<boolean>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const outcome = await Promise.race([
    stop().then(
      (stopped) => (stopped ? ('stopped' as const) : ('none' as const)),
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    ),
    new Promise<'waiting'>((resolve) => (timer = setTimeout(() => resolve('waiting'), quitStopWaitMs))),
  ]);
  clearTimeout(timer);
  if (outcome === 'none') return;
  if (outcome === 'stopped') {
    process.stderr.write(`Stopped the ${what}.\n`);
  } else if (outcome === 'waiting') {
    process.stderr.write(
      `The instance did not confirm the stop within ${
        quitStopWaitMs / 1000
      } seconds, so the ${what} may still be running.\n`,
    );
  } else {
    process.stderr.write(
      `Could not stop the ${what}: ${outcome}. It may keep running until the instance ends.\n`,
    );
  }
}
