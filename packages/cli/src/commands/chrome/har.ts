import { BaseCommand } from '../../base-command';
import { desktopIdFlag } from '../../lib/desktop-platform';
import { interruption, stopBeforeQuitting, waitAtMost } from '../../lib/interrupted';
import { createTunnelHarRecorder, formatInspectionSummary } from '../../lib/tunnel-har';
import { tunnelInspectionFlags } from '../../lib/tunnel-inspection-flags';

// After a stop, the stream carries the requests still open and then ends; this bounds the wait.
const drainTimeoutMs = 10_000;
// A second Ctrl-C waits less: the instance has sent those requests by the time it confirms the stop.
const quitDrainMs = 2_000;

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
    // dependsOn misses --ttl alone, because --persist defaults to false.
    if (flags.ttl !== undefined && !flags.persist) {
      this.error('--ttl is only valid with --persist.');
    }
    const keepBodies = flags.har !== undefined || flags.persist;
    await this.withAuth(async () => {
      const { client } = await this.resolveChromeClient(flags.id);
      const recorder = flags.har ? createTunnelHarRecorder(flags.har, flags['har-body-limit']) : undefined;
      const started = client.startNetworkCapture({
        ...(flags.persist ? { persist: flags.ttl ? { ttlSeconds: flags.ttl } : true } : {}),
        ...(keepBodies ? { bodyLimit: flags['har-body-limit'] } : {}),
      });
      // The stop waits for the start, so a quit while the capture starts still stops it. It runs
      // once, whether the command ends on its own or the user quits during it.
      let stopRequest: Promise<boolean> | undefined;
      const stop = () =>
        (stopRequest ??= started.then(
          () => client.stopNetworkCapture().then(() => true),
          () => false,
        ));
      let saving: Promise<void> | undefined;
      const saveHar = () =>
        (saving ??=
          recorder ?
            recorder.finalize().then(() => this.info(`Saved HAR to ${flags.har}`))
          : Promise.resolve());
      let streaming = false;
      let stopping = false;
      let quitting = false;
      let drained: () => void = () => {};
      const ended = new Promise<void>((resolve) => (drained = resolve));
      const interrupt = interruption(async () => {
        quitting = true;
        stopping = true;
        await stopBeforeQuitting('network capture', stop);
        if (!streaming) {
          // Nothing was recorded, so an existing file at --har stays as it is.
          recorder?.close();
          return;
        }
        // The stream carries the requests the stop ended, which the HAR keeps.
        await waitAtMost(ended, quitDrainMs);
        await saveHar();
      });
      let captureId: string;
      try {
        captureId = await started;
      } catch (e) {
        interrupt.release();
        recorder?.close();
        const message = e instanceof Error ? e.message : String(e);
        this.error(`Could not start a network capture: ${message}`);
      }
      if (quitting) {
        // The user quit while the capture started. The quit stops it and exits; the client stays
        // connected until that stop is answered.
        await stop().catch(() => {});
        interrupt.release();
        return;
      }
      this.info(`Capturing network traffic as ${captureId}; press Ctrl-C to stop.`);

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
      streaming = true;

      let stopError: unknown;
      try {
        await interrupt.signalled;
        stopping = true;
        try {
          await stop();
          await waitAtMost(ended, drainTimeoutMs);
        } catch (e) {
          stopError = e;
        } finally {
          close();
        }
        // The requests streamed so far are worth keeping even when the stop failed.
        await saveHar();
      } finally {
        interrupt.release();
      }
      if (stopError !== undefined) {
        const message = stopError instanceof Error ? stopError.message : String(stopError);
        this.error(`Could not stop the network capture: ${message}`);
      }
      if (flags.persist) {
        this.info(`Persisted network capture ${captureId}.`);
      }
    });
  }
}
