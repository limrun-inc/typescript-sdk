import path from 'path';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { parseDurationSeconds } from '../../lib/duration';
import { getAndroidInstanceClient } from '../../lib/instance-client-factory';

export default class AndroidRecord extends BaseCommand {
  static summary = 'Start or stop video recording on a running Android instance';
  static description =
    'Control screen recording on a running Android instance. Speaker audio is included by default; use --no-audio to leave it out. Start returns a recording ID. Stop accepts an ID or selects the most recently started recording that is still active. Other recordings continue. Stop recording to download the file locally or upload it directly with `--presigned-url`.';
  static examples = [
    '<%= config.bin %> android record start',
    '<%= config.bin %> android record stop',
    '<%= config.bin %> android record start run-1',
    '<%= config.bin %> android record stop run-1 -o recording.mp4',
    '<%= config.bin %> android record stop -o recording.mp4 --id <instance-ID>',
    '<%= config.bin %> android record stop --presigned-url https://example.com/upload --id <instance-ID>',
    '<%= config.bin %> android record start --persist --persist-ttl 24h',
  ];

  static args = {
    action: Args.string({
      description:
        'Recording action to perform: `start` begins capturing and `stop` finalizes the video file',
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
    id: Flags.string({
      description: 'Android instance ID to record. Defaults to the last created Android instance.',
    }),
    audio: Flags.boolean({
      description: 'Include device speaker audio. Enabled by default. Applies to start.',
      default: true,
      allowNo: true,
    }),
    quality: Flags.integer({
      description:
        'Recording quality from 5 to 10. Higher values increase quality and file size when starting a recording.',
      default: 5,
    }),
    output: Flags.string({
      char: 'o',
      description:
        'Local file path for the finished recording when using the `stop` action. Defaults to a timestamped mp4 in the current directory.',
    }),
    'presigned-url': Flags.string({
      description:
        'Presigned upload URL to receive the recording when using the `stop` action. Use this if you will upload the recording to a bucket.',
    }),
    persist: Flags.boolean({
      description:
        'Persist the recording to Limrun storage when it stops or the instance terminates, when using the `start` action. List results with `lim android recordings`.',
      default: false,
    }),
    'persist-ttl': Flags.string({
      description:
        'How long the persisted recording is kept, as a duration like 72h or 90m. Requires --persist. Defaults to 72h.',
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(AndroidRecord);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveAndroidInstance(flags.id);
      const id = resolvedInstance.id;

      if (flags['persist-ttl'] && !flags.persist) {
        this.error('--persist-ttl requires --persist.');
      }
      if (flags.persist && args.action !== 'start') {
        this.error('--persist only applies to the `start` action.');
      }

      if (args.action === 'start') {
        const persist =
          flags.persist ?
            flags['persist-ttl'] ?
              { ttlSeconds: parseDurationSeconds(flags['persist-ttl']) }
            : true
          : undefined;
        const { client, disconnect } = await getAndroidInstanceClient(this.client, resolvedInstance);
        let recordingId: string;
        try {
          recordingId = await client.startRecordingSession({
            recordingId: args.recordingId,
            quality: flags.quality,
            audio: flags.audio,
            persist,
          });
        } finally {
          disconnect();
        }
        this.outputResult(
          {
            ok: true,
            instanceId: id,
            recording: true,
            recordingId,
            quality: flags.quality,
            audio: flags.audio,
            persist: Boolean(persist),
            persistTtlSeconds: typeof persist === 'object' ? persist.ttlSeconds : undefined,
          },
          persist ?
            `Recording ${recordingId} started; it will be persisted for ${
              flags['persist-ttl'] ?? '72h'
            } when it stops.`
          : `Recording started: ${recordingId}`,
        );
        return;
      }

      const outputPath = flags.output ? path.resolve(flags.output) : this.defaultRecordingPath();
      const saveTo = {
        localPath: outputPath,
        presignedUrl: flags['presigned-url'],
      };

      const { client, disconnect } = await getAndroidInstanceClient(this.client, resolvedInstance);
      try {
        await client.stopRecordingSession(args.recordingId, saveTo);
        this.outputResult(
          {
            ok: true,
            instanceId: id,
            recording: false,
            localPath: outputPath,
            uploaded: Boolean(flags['presigned-url']),
          },
          `Recording saved to ${outputPath}`,
        );
        if (flags['presigned-url']) {
          if (!flags.json) this.log('Recording uploaded using the provided presigned URL');
        }
      } finally {
        disconnect();
      }
    });
  }

  private defaultRecordingPath(): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    return path.join(process.cwd(), `video_${timestamp}.mp4`);
  }
}
