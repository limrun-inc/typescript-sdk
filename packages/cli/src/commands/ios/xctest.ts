import fs from 'fs';
import path from 'path';
import { Args, Flags } from '@oclif/core';
import type { XctestSummaryEvent } from '@limrun/api';
import type { IosInstance } from '@limrun/api/resources/ios-instances';
import { BaseCommand } from '../../base-command';
import { getIosInstanceClient } from '../../lib/instance-client-factory';
import type { LastIosInstance } from '../../lib/config';
import { findByUdid } from '../../lib/simulator-udid';
import { loadGivenDevices } from '../../lib/simctl-compat-runner';
import { formatCaseLine, formatSummaryLine } from '../../lib/xctest-render';
import { formatDurationMs } from '../../lib/duration';
import { formatBytes } from '../../lib/bytes';
import { TEST_FAILED_EXIT, chooseXctestrun, xctestSucceeded } from '../../lib/xctest-products';

export default class IosXctest extends BaseCommand {
  static summary = 'Run built XCTest products on an iOS instance';
  static description =
    'Sync the products folder of `xcodebuild build-for-testing` (the folder holding the `.xctestrun`, the test bundles and their host apps) to an iOS instance and run its tests on the simulator, the way `xcodebuild test-without-building` would. ' +
    'Each finished test prints as it completes, then the run ends with `** TEST SUCCEEDED **` or `** TEST FAILED **`. ' +
    'The command exits 0 only when every test ran and passed, and 65, as xcodebuild does, otherwise. ' +
    'Later runs of the same folder send only what changed.';

  static examples = [
    '<%= config.bin %> ios xctest ./DerivedData/Build/Products',
    '<%= config.bin %> ios xctest ./Build/Products --xctestrun MyApp_iphonesimulator26.0-arm64.xctestrun',
    '<%= config.bin %> ios xctest ./Build/Products --only-testing MyAppTests/LoginTests',
    '<%= config.bin %> ios xctest ./Build/Products --udid <UDID> --json',
  ];

  static args = {
    productsDir: Args.string({
      description: 'Products folder written by `xcodebuild build-for-testing`, holding the `.xctestrun`.',
      required: true,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'iOS instance ID to run on. Defaults to the last created iOS instance.',
      exclusive: ['udid'],
    }),
    udid: Flags.string({
      description: 'UDID of the instance to run on, as `lim ios simctl --compat -- list devices` shows it.',
      exclusive: ['id'],
    }),
    xctestrun: Flags.string({
      description:
        'The `.xctestrun` to run, relative to the products folder. Needed only when the folder holds several.',
    }),
    'only-testing': Flags.string({
      description: 'Run only this test, as Target[/Class[/method]]. Repeat for more.',
      multiple: true,
      exclusive: ['skip-testing'],
    }),
    'skip-testing': Flags.string({
      description: 'Skip this test, as Target[/Class[/method]]. Repeat for more.',
      multiple: true,
      exclusive: ['only-testing'],
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosXctest);
    this.setParsedFlags(flags);
    const productsDir = path.resolve(args.productsDir);
    if (!fs.existsSync(productsDir) || !fs.statSync(productsDir).isDirectory()) {
      this.error(`No such products folder: ${productsDir}`);
    }
    const xctestrun = chooseXctestrun(productsDir, flags.xctestrun);
    if ('error' in xctestrun) this.error(xctestrun.error);

    await this.withAuth(async () => {
      const target = flags.udid ? await this.instanceByUdid(flags.udid) : this.resolveIosInstance(flags.id);
      const { client, disconnect } = await getIosInstanceClient(this.client, target);
      const json = this.isJsonEnabled();
      const abort = new AbortController();
      const stop = () => abort.abort();
      let summary: XctestSummaryEvent | undefined;
      try {
        this.info(`Syncing ${productsDir} to instance ${target.id}...`);
        const syncStart = Date.now();
        const { root, bytesSent } = await client.syncTestProducts(productsDir);
        this.info(
          `Sync completed in ${formatDurationMs(Date.now() - syncStart)} (${formatBytes(bytesSent)} sent).`,
        );
        // Only the run stops cleanly on a signal; until it starts, a signal ends the process.
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
        this.info(`Running ${xctestrun.name}...`);
        if (!json) this.output('');
        const events = client.runXctest(
          {
            root,
            xctestrun: xctestrun.name,
            ...(flags['only-testing'] ? { onlyTesting: flags['only-testing'] } : {}),
            ...(flags['skip-testing'] ? { skipTesting: flags['skip-testing'] } : {}),
          },
          { signal: abort.signal },
        );
        for await (const event of events) {
          if (json) this.outputEvent(event);
          else if (event.type === 'case') this.output(formatCaseLine(event));
          if (event.type === 'summary') summary = event;
        }
      } catch (err) {
        if (!abort.signal.aborted) throw err;
      } finally {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        disconnect();
      }
      const succeeded = xctestSucceeded(summary);
      if (!json) {
        this.output('');
        this.output(formatSummaryLine(summary));
        this.output('');
        this.output(succeeded ? '** TEST SUCCEEDED **' : '** TEST FAILED **');
      }
      if (!succeeded) this.exit(TEST_FAILED_EXIT);
    });
  }

  /**
   * The running instance whose UDID, as compat simctl derives it, is the given one. A device given
   * in LIM_SIMCTL_DEVICES_FILE comes with its credentials, which work where the API key or
   * workload token cannot list it.
   */
  private async instanceByUdid(udid: string): Promise<LastIosInstance> {
    const given = findByUdid(
      loadGivenDevices().map((device) => ({ metadata: { id: device.id }, device })),
      udid,
    );
    if (given)
      return { id: given.device.id, type: 'ios', apiUrl: given.device.apiUrl, token: given.device.token };
    const instances: IosInstance[] = [];
    for await (const instance of this.client.iosInstances.list({ state: 'ready' })) instances.push(instance);
    const instance = findByUdid(instances, udid);
    if (!instance) this.error(`No ready iOS instance has UDID ${udid}.`);
    return {
      id: instance.metadata.id,
      type: 'ios',
      ...(instance.status.apiUrl ? { apiUrl: instance.status.apiUrl } : {}),
      ...(instance.status.token ? { token: instance.status.token } : {}),
    };
  }
}
