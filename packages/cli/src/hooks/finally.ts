import type { Hook } from '@oclif/core';
import { commandTelemetryProperties } from '../lib/command-telemetry';
import { captureTelemetryInBackground } from '../lib/telemetry';

// oclif runs this after every command, whether it succeeded or failed, so each invocation sends
// one cli_command_completed event.
const hook: Hook.Finally = async function ({ id, Command, argv, error }) {
  captureTelemetryInBackground(
    'cli_command_completed',
    commandTelemetryProperties({
      id,
      commandFlags: Command?.flags,
      argv,
      error,
      // The whole process lifetime, which is what a caller waiting on the command sees.
      durationMs: performance.now(),
    }),
  );
};

export default hook;
