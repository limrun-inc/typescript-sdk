import type { Hook } from '@oclif/core';
import { commandTelemetryProperties } from '../lib/command-telemetry';
import { captureTelemetryInBackground } from '../lib/telemetry';

// oclif runs this after every command, whether it succeeded or failed, so each invocation sends at
// most one cli_command_completed event.
const hook: Hook.Finally = async function ({ id, Command, argv, error, config }) {
  const properties = commandTelemetryProperties({
    // An alias has the alias as its ID; the class it loads has the command's own.
    id: Command ? (await Command.load()).id : id,
    commandFlags: Command?.flags,
    argv,
    error,
    // The whole process lifetime, which is what a caller waiting on the command sees.
    durationMs: performance.now(),
    shell: config.shell,
  });
  // Deciding before the spawn means a sampled-out run starts no sender process at all.
  if (Math.random() < properties.sample_rate)
    captureTelemetryInBackground('cli_command_completed', properties);
};

export default hook;
