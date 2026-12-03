import type { Hook } from '@oclif/core';
import { commandTelemetryProperties } from '../lib/command-telemetry';
import { DETACHED_CHILD_ENV } from '../lib/detached';
import { captureTelemetryInBackground } from '../lib/telemetry';

// oclif runs this after every command, whether it succeeded or failed, so each invocation sends
// one cli_command_completed event.
const hook: Hook.Finally = async function ({ id, Command, argv, error }) {
  // A detached background run continues a command that already sent its event.
  if (process.env[DETACHED_CHILD_ENV]) return;
  captureTelemetryInBackground(
    'cli_command_completed',
    commandTelemetryProperties({
      commandId: Command ? id : undefined,
      commandFlags: Command?.flags as Record<string, { char?: string }> | undefined,
      argv,
      error,
      // The whole process lifetime, which is what a caller waiting on the command sees.
      durationMs: performance.now(),
    }),
  );
};

export default hook;
