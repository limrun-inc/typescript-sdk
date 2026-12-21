import { SingleBar } from 'cli-progress';
import { formatBytes } from './bytes';

// Start lazily so a matching asset never shows a transfer. Pipes and limited
// terminals get plain updates at most every five seconds plus completion.
export class ByteProgressBar {
  private bar?: SingleBar;
  private nextUpdate = 0;

  constructor(
    private readonly label: string,
    private readonly suppressed: boolean,
  ) {}

  update(transferredBytes: number, totalBytes: number): void {
    if (this.suppressed || totalBytes <= 0 || transferredBytes > totalBytes) {
      return;
    }
    if (!process.stderr.isTTY || process.env['TERM'] === 'dumb') {
      const now = Date.now();
      if (now < this.nextUpdate && transferredBytes < totalBytes) return;
      this.nextUpdate = now + 5000;
      const percent = Math.floor((transferredBytes / totalBytes) * 100);
      process.stderr.write(
        `${this.label} ${percent}% (${formatBytes(transferredBytes)} / ${formatBytes(totalBytes)})\n`,
      );
      return;
    }
    const payload = { transferred: formatBytes(transferredBytes), size: formatBytes(totalBytes) };
    if (!this.bar) {
      this.bar = new SingleBar({
        format:
          process.stderr.columns < 64 ?
            `${this.label} {percentage}% {transferred}/{size}`
          : `${this.label} {percentage}% [{bar}] {transferred} / {size}`,
        barsize: 24,
        stream: process.stderr,
        // Ctrl-C can exit before stop() runs. Leave cursor visibility and wrapping alone.
        linewrap: true,
        barCompleteChar: '\u2588',
        barIncompleteChar: '\u2591',
      });
      this.bar.start(totalBytes, transferredBytes, payload);
    } else {
      this.bar.update(transferredBytes, payload);
    }
  }

  stop(): void {
    this.bar?.stop();
    this.bar = undefined;
    this.nextUpdate = 0;
  }
}
