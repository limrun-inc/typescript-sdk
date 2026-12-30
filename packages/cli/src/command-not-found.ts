import type { Hook } from '@oclif/core';
import leven from 'leven';

/**
 * Names the closest command in the error for an unknown one. oclif's own not-found plugin asks
 * for confirmation in a terminal and suggests nothing without one, where agents and CI run.
 */
const commandNotFound: Hook<'command_not_found'> = async function ({ id, config }) {
  // oclif joins the arguments after an unknown command to its ID. The first word that no topic has
  // is the unknown one.
  const words = id.split(':');
  let depth = 0;
  while (depth < words.length - 1 && config.findTopic(words.slice(0, depth + 1).join(':'))) depth += 1;
  const topic = words.slice(0, depth);
  const unknown = words[depth]!;

  const prefix = topic.map((word) => `${word}:`).join('');
  const siblings = config.commands
    .filter((command) => !command.hidden && command.id.startsWith(prefix))
    .map((command) => command.id.split(':')[depth]!);
  // One typo per three letters. A looser match would answer `ios describe` with `ios delete`.
  const closest = siblings
    .map((name) => ({ name, distance: leven(unknown, name) }))
    .filter(({ distance }) => distance <= Math.max(1, Math.floor(unknown.length / 3)))
    .sort((a, b) => a.distance - b.distance)[0];

  const commandLine = (...parts: string[]) => [config.bin, ...topic, ...parts].join(' ');
  this.error(
    `\`${commandLine(unknown)}\` is not a command. ${
      closest ? `Did you mean \`${commandLine(closest.name)}\`? ` : ''
    }See \`${commandLine('--help')}\`.`,
  );
};

export default commandNotFound;
