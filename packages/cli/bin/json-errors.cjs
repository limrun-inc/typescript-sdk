// Keep parser and command errors machine-readable, including failures before flags are parsed.
// A command whose JSON output is on by default marks its errors with jsonOutput, since argv alone
// cannot show that default.
async function handleJsonError(error, argv = process.argv.slice(2)) {
  const delimiter = argv.indexOf('--');
  const jsonFlag = argv.slice(0, delimiter < 0 ? argv.length : delimiter).includes('--json');
  if (!jsonFlag && error?.jsonOutput !== true) return false;
  const exitCode = error?.oclif?.exit ?? error?.exitCode ?? 1;
  process.exitCode = exitCode;
  // Explicit exits follow an already-emitted execution result, or a successful early exit.
  if (error?.code !== 'EEXIT') {
    process.stderr.write(
      JSON.stringify({
        error: {
          code: typeof error?.code === 'string' ? error.code : 'CLI_ERROR',
          message: error instanceof Error ? error.message : String(error),
          ...(error?.status === 422 && error?.error?.reason === 'ProxyFailed' ?
            { reason: 'ProxyFailed' }
          : {}),
          ...(typeof error?.status === 'number' ? { status: error.status } : {}),
          ...(Array.isArray(error?.suggestions) ? { suggestions: error.suggestions } : {}),
          ...(typeof error?.bindingId === 'string' ? { bindingId: error.bindingId } : {}),
          ...(typeof error?.providerId === 'string' ? { providerId: error.providerId } : {}),
          ...(typeof error?.written === 'string' ? { written: error.written } : {}),
        },
      }) + '\n',
    );
  }

  // SDK sockets can outlive a failed command. Flush both streams before forcing exit,
  // with the same ten-second flush budget as oclif for a stalled output consumer.
  const deadline = setTimeout(() => process.exit(exitCode), 10_000);
  deadline.unref();
  try {
    await Promise.all(
      [process.stdout, process.stderr].map((stream) => new Promise((resolve) => stream.write('', resolve))),
    );
  } finally {
    clearTimeout(deadline);
    process.exit(exitCode);
  }
  return true;
}

module.exports = { handleJsonError };
