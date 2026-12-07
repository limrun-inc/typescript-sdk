import { Flags } from '@oclif/core';
import { Ios } from '@limrun/api';
import { BaseCommand } from '../../../base-command';
import { iosSelectorFlags, iosSelectorFromFlags } from '../../../lib/ios-selector-flags';
import {
  getIosInstanceClient,
  ensureDaemonSession,
  sendSessionCommand,
} from '../../../lib/instance-client-factory';

export default class IosTapElement extends BaseCommand {
  static summary = 'Tap an iOS element by accessibility selector';
  static hiddenAliases = ['ios:tap-element'];
  static description =
    'Find an element on the current iOS screen and tap it using the native iOS accessibility selector fields.';
  static examples = [
    '<%= config.bin %> ios ax tap --ax-label "Submit"',
    '<%= config.bin %> ios ax tap --ax-unique-id login_button --id <instance-ID>',
    '<%= config.bin %> ios ax tap --type Button --title "Continue"',
  ];

  static args = {};

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
    ...iosSelectorFlags,
    activate: Flags.string({
      description:
        'How to activate the element: `touch` (default) scrolls it into view and taps with a real touch; `ax` performs an accessibility press without touch events.',
      options: ['touch', 'ax'],
    }),
    'scroll-search': Flags.boolean({
      description:
        'Page the screen client-side to find elements absent from the accessibility tree (virtualized lists ' +
        'materialize rows only on scroll). Without this, a selector matching nothing fails fast; elements ' +
        'already in the tree are scrolled into view automatically.',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosTapElement);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(flags.id);
      const id = resolvedInstance.id;

      const selector = iosSelectorFromFlags(flags);

      if (Object.keys(selector).length === 0) {
        this.error(
          'Provide at least one iOS selector flag such as --ax-label, --ax-unique-id, --type, or --title.',
        );
      }

      const options: Ios.TapElementOptions = {
        activate: flags.activate as Ios.TapElementActivation | undefined,
        scrollSearch: flags['scroll-search'],
      };
      if (await ensureDaemonSession(resolvedInstance)) {
        // timeoutMs is the SDK's total budget for the call (scroll search
        // included); the IPC socket must not give up first.
        const ipcTimeoutMs = Ios.TAP_ELEMENT_TIMEOUT_MS + 15_000;
        const result = await sendSessionCommand(id, 'tap-element', [selector, options], ipcTimeoutMs);
        if (flags.json) this.outputJson(result);
        else this.log('Element tapped');
        return;
      }

      const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
      try {
        const result = await client.tapElement(selector, options);
        if (flags.json) this.outputJson(result);
        else this.log('Element tapped');
      } finally {
        disconnect();
      }
    });
  }
}
