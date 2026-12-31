import type { Hook } from '@oclif/core';
import { commandTelemetryProperties } from '../lib/command-telemetry';
import { captureTelemetryInBackground } from '../lib/telemetry';

// oclif runs this after every command, whether it succeeded or failed, so each invocation sends at
// most one cli_command_completed event.
const hook: Hook.Finally = async function ({ id, Command, argv, error, config }) {
  // oclif gives an alias a copy of its command with the alias as the ID, so look the command itself up.
  const original = config
    .getPluginsList()
    .flatMap((plugin) => plugin.commands)
    .find((command) => [...command.aliases, ...(command.hiddenAliases ?? [])].includes(Command?.id ?? ''));
  const properties = commandTelemetryProperties({
    id: original?.id ?? id,
    commandFlags: Command?.flags,
    argv,
    error,
    // The whole process lifetime, which is what a caller waiting on the command sees.
    durationMs: performance.now(),
  });
  // Deciding before the spawn means a sampled-out run starts no sender process at all.
  if (Math.random() < properties.sample_rate)
    captureTelemetryInBackground('cli_command_completed', properties);
};

export default hook;
