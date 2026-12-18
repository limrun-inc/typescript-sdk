import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';
import { interrupted } from '../../lib/interrupted';
import { createTunnelHarRecorder, formatInspectionSummary } from '../../lib/tunnel-har';
import { tunnelInspectionFlags } from '../../lib/tunnel-inspection-flags';

// After a stop, the stream carries the requests still open and then ends; this bounds the wait.
const drainTimeoutMs = 10_000;

export default class ChromeHar extends BaseCommand {
  static summary = "Capture a Chrome instance's network traffic as HAR";
  static description =
    'Capture every request of every page, frame and worker of a Chrome instance until you stop the ' +
    'command, printing one line per finished request. The browser reports its own traffic, so HTTPS ' +
    'needs no certificate. `--har` writes the capture to a file and `--persist` keeps it as a ' +
    'session artifact; either keeps request and response bodies up to `--har-body-limit`. Pages can ' +
    'notice a capture, so it runs only while the command does.';
  static examples = [
    '<%= config.bin %> chrome har',
    '<%= config.bin %> chrome har --har ./capture.har',
    '<%= config.bin %> chrome har --persist --ttl 86400 --id <instance-ID>',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: desktopIdFlag('chrome'),
    har: tunnelInspectionFlags.har,
    persist: tunnelInspectionFlags.persist,
    ttl: tunnelInspectionFlags.ttl,
    'har-body-limit': tunnelInspectionFlags['har-body-limit'],
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeHar);
    this.setParsedFlags(flags);
    const keepBodies = flags.har !== undefined || flags.persist;
    await this.withAuth(async () => {
      const { client } = await this.resolveChromeClient(flags.id);
      const recorder = flags.har ? createTunnelHarRecorder(flags.har, flags['har-body-limit']) : undefined;
      let captureId: string;
      try {
        captureId = await client.startNetworkCapture({
          ...(flags.persist ? { persist: flags.ttl ? { ttlSeconds: flags.ttl } : true } : {}),
          ...(keepBodies ? { bodyLimit: flags['har-body-limit'] } : {}),
        });
      } catch (e) {
        recorder?.close();
        const message = e instanceof Error ? e.message : String(e);
        this.error(`Could not start a network capture: ${message}`);
      }
      this.info(`Capturing network traffic as ${captureId}; press Ctrl-C to stop.`);

      let stopping = false;
      let drained: () => void = () => {};
      const ended = new Promise<void>((resolve) => (drained = resolve));
      const close = client.streamNetworkCapture({
        onEvent: (event) => {
          recorder?.onEvent(event);
          if (event.type === 'complete') {
            if (flags.json) this.outputEvent(event.data);
            else process.stdout.write(formatInspectionSummary(event.data) + '\n');
          } else if (event.type === 'gap') {
            this.warn(event.data.message);
          }
        },
        onError: (err) => {
          // The stream ends once a stop has flushed the capture.
          if (stopping) drained();
          else this.warn(`Network stream: ${err.message}`);
        },
      });

      await interrupted();
      stopping = true;
      try {
        await client.stopNetworkCapture();
        await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, drainTimeoutMs))]);
      } finally {
        close();
      }
      if (recorder) {
        await recorder.finalize();
        this.info(`Saved HAR to ${flags.har}`);
      }
      if (flags.persist) {
        this.info(`Persisted network capture ${captureId}.`);
      }
    });
  }
}
