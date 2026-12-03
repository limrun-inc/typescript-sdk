import type { Hook } from '@oclif/core';
import { captureTelemetryInBackground, commandTelemetryProperties } from '../lib/telemetry';

// oclif runs this after every command, whether it succeeded or failed, so each invocation sends
// exactly one cli_command_completed event.
const hook: Hook.Finally = async function ({ id, Command, argv, error }) {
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
