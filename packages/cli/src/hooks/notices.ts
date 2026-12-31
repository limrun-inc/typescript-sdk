import type { Hook } from '@oclif/core';
import { dueNotices, noticesAllowed } from '../lib/notices';

/** Runs after every command, since agents often read only the end of the output. */
const showNotices: Hook<'finally'> = async function ({ id, argv, config }) {
  if (!noticesAllowed(id, argv)) return;
  try {
    for (const notice of await dueNotices({ version: config.version, installRoot: config.root })) {
      process.stderr.write(`${notice}\n`);
    }
  } catch {
    // A notice must never change the result of the command it follows.
  }
};

export default showNotices;
