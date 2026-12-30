import { Help } from '@oclif/core';

/** Answers `--help` on an unknown command with the same error as the command without it. */
export default class LimHelp extends Help {
  override async showHelp(argv: string[]): Promise<void> {
    try {
      await super.showHelp(argv);
    } catch (error) {
      // oclif does not run the command_not_found hook here, and only its message carries the ID.
      const id = /^Command (.+) not found\.$/s.exec((error as Error).message)?.[1];
      if (id) await this.config.runHook('command_not_found', { id });
      throw error;
    }
  }
}
