import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';

export default class MacosAcceptAuthDialog extends BaseCommand {
  static summary = 'Answer the password prompt on a macOS instance';
  static description =
    "Answer the prompt in front of the guest that asks for an administrator's or the keychain's password, in " +
    "its own window or as a sheet such as System Settings shows. The instance types the guest user's name and " +
    'password, limrun, presses Return, and waits for the prompt to close. Drive the guest up to the prompt first. ' +
    'It fails when no prompt is on the screen or the prompt refuses the password.';
  static examples = [
    '<%= config.bin %> macos accept-auth-dialog',
    '<%= config.bin %> macos accept-auth-dialog --id <instance-ID> --json',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(MacosAcceptAuthDialog);
    this.setParsedFlags(flags);
    await this.withAuth(async () => {
      const { client } = await this.resolveMacosClient(flags.id);
      const dialog = await client.acceptAuthDialog();
      this.outputResult(dialog, `Answered the ${dialog.app} prompt: ${dialog.message}`);
    });
  }
}
