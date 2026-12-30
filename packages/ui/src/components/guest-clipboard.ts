import { debugWarn } from '../core/stream-utils';

// How long a copy or cut key press waits for the guest's text. A press with nothing selected copies
// nothing, so the guest reports nothing.
const COPY_TIMEOUT_MS = 2000;

// Safari, and every browser on iOS, since all of them are WebKit.
const isWebKit = () => navigator.vendor === 'Apple Computer, Inc.';

/**
 * Puts the text a guest copies on the viewer's clipboard.
 *
 * The text arrives after the input that copied it, and is written then. Chrome takes that write
 * while the page has focus, and Firefox and Safari for a few seconds after a click or key press.
 * WebKit ties a clipboard write to a user gesture, so there a copy key press also starts the write,
 * with a promise of the text, and the write does not depend on how long a WebKit version lets a
 * gesture count. A refused write only warns: the stream goes on.
 */
export class GuestClipboard {
  private pending: { resolve: (text: string) => void; restart: () => void; cancel: () => void } | null = null;

  /**
   * Call inside the key press that copies or cuts in a guest that reports its clipboard. It does
   * nothing outside WebKit, where the write on arrival already works.
   */
  expectCopy(): void {
    // A second press before the first one's text arrives waits on the same write.
    if (this.pending) {
      this.pending.restart();
      return;
    }
    if (!isWebKit() || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return;

    let resolve!: (blob: Blob) => void;
    let reject!: (reason: Error) => void;
    const blob = new Promise<Blob>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    // A browser that refuses the write may never read the promise.
    blob.catch(() => {});

    let timer: ReturnType<typeof setTimeout> | undefined;
    let nothingCopied = false;
    const forget = () => {
      clearTimeout(timer);
      if (this.pending === pending) this.pending = null;
    };
    const pending = {
      resolve: (text: string) => {
        forget();
        resolve(new Blob([text], { type: 'text/plain' }));
      },
      restart: () => {
        clearTimeout(timer);
        timer = setTimeout(pending.cancel, COPY_TIMEOUT_MS);
      },
      // Rejecting the promise makes the browser drop the write, so the clipboard stays as it was.
      cancel: () => {
        forget();
        nothingCopied = true;
        reject(new Error('The guest copied nothing'));
      },
    };
    try {
      navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]).catch((err) => {
        if (nothingCopied) return;
        // Text that arrives after a refusal is written on arrival instead.
        forget();
        debugWarn("The browser refused the guest's copied text:", err);
      });
    } catch (err) {
      // A browser whose ClipboardItem takes no promise.
      debugWarn('The browser cannot wait for the text a guest copies:', err);
      return;
    }
    this.pending = pending;
    pending.restart();
  }

  /** The guest copied or cut this text. */
  receive(text: string): void {
    if (!text) return;
    if (this.pending) {
      this.pending.resolve(text);
      return;
    }
    // navigator.clipboard is missing outside a secure context.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .catch((err) => debugWarn("The browser refused the guest's copied text:", err));
  }

  /** Drops the write a key press is waiting on, as when its stream goes away. */
  cancel(): void {
    this.pending?.cancel();
  }
}
