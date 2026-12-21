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
 * Makes sure a capture's stop reaches the instance as the user quits, since pages can notice a
 * capture that keeps running. It waits a bounded time for the answer and says where the capture
 * stands. stop is undefined while the capture is still starting.
 */
export async function stopBeforeQuitting(
  what: string,
  stop: (() => Promise<unknown>) | undefined,
): Promise<void> {
  if (!stop) {
    process.stderr.write(`Quitting while the ${what} starts; it may keep running until the instance ends.\n`);
    return;
  }
  process.stderr.write(`Stopping the ${what} before quitting...\n`);
  let timer: NodeJS.Timeout | undefined;
  const outcome = await Promise.race([
    stop().then(
      () => 'stopped' as const,
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    ),
    new Promise<'waiting'>((resolve) => (timer = setTimeout(() => resolve('waiting'), quitStopWaitMs))),
  ]);
  clearTimeout(timer);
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
