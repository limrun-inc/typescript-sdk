import path from 'path';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { desktopIdFlag, desktopLabels, type ScreenPlatform } from './desktop-platform';
import { recordPersist, recordPersistFlags, recordStarted } from './record-persist';

/** How many recordings each daemon runs at once. Chrome keeps one encoder inside its memory limit. */
const concurrency: Record<ScreenPlatform, string> = {
  macos: 'Up to eight recordings can run at once.',
  windows: 'Up to eight recordings can run at once.',
  chrome: 'One recording runs at a time; start the next after the last one stops.',
};

/** What each platform records besides the screen. */
const sound: Record<ScreenPlatform, string> = {
  macos: "Recordings include the guest's speaker as an audio track; use --no-audio to leave it out.",
  windows: 'Recordings have no sound.',
  chrome: 'Recordings have no sound.',
};

/** `lim <platform> record`: start or stop a screen recording on a macOS, Windows or Chrome instance. */
export function desktopRecordCommand(platform: ScreenPlatform): typeof BaseCommand {
  const label = desktopLabels[platform];
  const hasAudio = platform === 'macos';
  return class DesktopRecord extends BaseCommand {
    static summary = `Start or stop a screen recording on a ${label} instance`;
    static description =
      `Record the screen of a running ${label} instance. Start returns a recording ID; stop takes one, or stops ` +
      'the most recently started recording that is still active. ' +
      `${concurrency[platform]} ${sound[platform]} Stop downloads the MP4 to a local file, and with \`--presigned-url\` the instance ` +
      'also uploads it there.';
    static examples = [
      `<%= config.bin %> ${platform} record start`,
      `<%= config.bin %> ${platform} record stop -o recording.mp4`,
      `<%= config.bin %> ${platform} record start run-1 --quality 8`,
      `<%= config.bin %> ${platform} record stop run-1 --presigned-url https://example.com/upload`,
      `<%= config.bin %> ${platform} record start --persist --persist-ttl 24h`,
      ...(hasAudio ? [`<%= config.bin %> ${platform} record start --no-audio`] : []),
    ];

    static args = {
      action: Args.string({
        description: '`start` begins recording and `stop` finishes the MP4',
        required: true,
        options: ['start', 'stop'],
      }),
      recordingId: Args.string({
        description:
          'Recording ID. Generated on start when omitted; stop selects the latest active recording when omitted.',
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      ...(hasAudio && {
        audio: Flags.boolean({
          description:
            "Record the instance's speaker as the video's audio track. Enabled by default. Applies to start.",
          default: true,
          allowNo: true,
        }),
      }),
      quality: Flags.integer({
        description:
          'Recording quality from 5 to 10. Higher values increase quality and file size. Applies to start.',
        default: 5,
      }),
      output: Flags.string({
        char: 'o',
        description:
          'Local file path for the finished recording. Applies to stop. Defaults to a timestamped mp4 in the current directory.',
      }),
      'presigned-url': Flags.string({
        description: 'Presigned upload URL the instance uploads the finished recording to. Applies to stop.',
      }),
      ...recordPersistFlags(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopRecord);
      this.setParsedFlags(flags);
      const persist = recordPersist(flags, args.action);

      await this.withAuth(async () => {
        const { id, client } = await this.resolvePlatformClient(platform, flags.id);
        if (args.action === 'start') {
          const recordingId = await client.startRecording({
            ...(args.recordingId !== undefined && { recordingId: args.recordingId }),
            quality: flags.quality,
            ...(hasAudio && { audio: flags.audio }),
            ...(persist !== undefined && { persist }),
          });
          const started = recordStarted(recordingId, persist, flags['persist-ttl']);
          this.outputResult(
            {
              ok: true,
              instanceId: id,
              recording: true,
              recordingId,
              quality: flags.quality,
              ...started.fields,
              ...(hasAudio && { audio: flags.audio }),
            },
            started.message,
          );
          return;
        }
        const localPath = flags.output ? path.resolve(flags.output) : defaultRecordingPath();
        await client.stopRecording(args.recordingId, {
          localPath,
          ...(flags['presigned-url'] && { presignedUrl: flags['presigned-url'] }),
        });
        this.outputResult(
          {
            ok: true,
            instanceId: id,
            recording: false,
            localPath,
            uploaded: Boolean(flags['presigned-url']),
          },
          `Recording saved to ${localPath}`,
        );
      });
    }
  };
}

function defaultRecordingPath(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(process.cwd(), `video_${timestamp}.mp4`);
}
