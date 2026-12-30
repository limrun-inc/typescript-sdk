import { downloadFileToLocalPath } from '../internal/download-file';
import { persistFields, type PersistOption } from '../internal/persist-option';
import { type DesktopSend } from './desktop-client-shared';
import { type TokenSource } from '../token-source';

/** Options of a desktop client's `startRecording`. */
export interface DesktopRecordingOptions {
  /** The recording's ID, `[a-z0-9][a-z0-9_-]{0,63}`. Generated when omitted; never reused. */
  recordingId?: string;
  /** Encoder quality from 5 to 10; the server default is 5. */
  quality?: number;
  /** Upload the recording to Limrun's bucket when it stops; list it with `listRecordings`. */
  persist?: PersistOption;
  /** Record the guest's speaker beside the screen. Defaults to true. */
  audio?: boolean;
}

/** Where a stopped recording goes, besides the instance's own download URL. */
export interface DesktopRecordingDestination {
  /** An HTTPS presigned PUT URL the instance uploads the MP4 to before the stop resolves. */
  presignedUrl?: string;
  /** A local path this client downloads the MP4 to. */
  localPath?: string;
}

// The instance finishes the file and any upload before it answers a stop.
const recordingStopTimeoutMs = 180_000;

/**
 * desktopRecording implements screen recordings for a macOS, Windows or Chrome instance, which take
 * the same commands and serve the finished MP4 at `GET /files?name=`.
 */
export function desktopRecording({
  apiUrl,
  token,
  send,
}: {
  apiUrl: string;
  token: string | TokenSource;
  send: DesktopSend;
}) {
  return {
    async startRecording(options?: DesktopRecordingOptions): Promise<string> {
      if (options?.recordingId !== undefined) validateRecordingId(options.recordingId);
      return send(
        'startVideoRecordingSession',
        {
          ...(options?.recordingId !== undefined && { recordingId: options.recordingId }),
          ...(options?.quality !== undefined && { quality: options.quality }),
          ...(options?.audio !== undefined && { audio: options.audio }),
          ...persistFields(options?.persist),
        },
        (msg) => msg['recordingId'] as string,
      );
    },

    async stopRecording(recordingId?: string, saveTo: DesktopRecordingDestination = {}): Promise<string> {
      if (recordingId !== undefined) validateRecordingId(recordingId);
      const stoppedId = await send(
        'stopVideoRecordingSession',
        {
          ...(recordingId !== undefined && { recordingId }),
          ...(saveTo.presignedUrl && { upload: { presignedUrl: saveTo.presignedUrl } }),
        },
        (msg) => msg['recordingId'] as string | undefined,
        recordingStopTimeoutMs,
      );
      const stopped = stoppedId || recordingId;
      if (!stopped) throw new Error('the instance did not say which recording stopped');
      const downloadUrl = `${apiUrl}/files?name=${encodeURIComponent(`recording_${stopped}.mp4`)}`;
      if (saveTo.localPath) await downloadFileToLocalPath(downloadUrl, token, saveTo.localPath);
      return downloadUrl;
    },
  };
}

/** validateRecordingId refuses an ID the instance would refuse, before anything is sent. */
export function validateRecordingId(recordingId: string): void {
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(recordingId)) {
    throw new Error('recordingId must match ^[a-z0-9][a-z0-9_-]{0,63}$');
  }
}
