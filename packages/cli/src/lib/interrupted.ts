/**
 * Listens for Ctrl-C or a stop request and keeps the process alive until one arrives or the
 * caller releases it. Listening before a capture starts lets an early Ctrl-C still stop it.
 */
export function interruption(): { signalled: Promise<void>; release: () => void } {
  let release = (): void => {};
  const signalled = new Promise<void>((resolve) => {
    const keepAlive = setInterval(() => {}, 1 << 30);
    const stop = (): void => {
      release();
      resolve();
    };
    release = () => {
      clearInterval(keepAlive);
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  return { signalled, release };
}
