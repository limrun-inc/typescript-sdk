import path from 'path';
import { Args } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { formatBytes } from './bytes';
import { desktopIdFlag, desktopLabels, guestPaths, type DesktopPlatform } from './desktop-platform';

const fileExamples = {
  macos: {
    pushFile: [
      '<%= config.bin %> macos push-file ./config.json Desktop/config.json',
      '<%= config.bin %> macos push-file ./fixture.db /tmp/fixture.db --json',
    ],
    pull: [
      '<%= config.bin %> macos pull Library/Logs/app.log',
      '<%= config.bin %> macos pull MyApp/.build/release ./release',
      '<%= config.bin %> macos pull /tmp/report.json ./out/ --json',
    ],
    ls: ['<%= config.bin %> macos ls', '<%= config.bin %> macos ls MyApp --json'],
    deleteFile: [
      '<%= config.bin %> macos delete-file Desktop/old.txt',
      '<%= config.bin %> macos delete-file MyApp',
    ],
  },
  windows: {
    pushFile: [
      "<%= config.bin %> windows push-file ./config.json 'Desktop\\config.json'",
      "<%= config.bin %> windows push-file ./fixture.db 'C:\\work\\fixture.db' --json",
    ],
    pull: [
      "<%= config.bin %> windows pull 'AppData\\Local\\MyApp\\app.log'",
      "<%= config.bin %> windows pull 'C:\\work\\MyApp\\bin' ./bin",
      "<%= config.bin %> windows pull 'C:\\work\\report.json' ./out/ --json",
    ],
    ls: ['<%= config.bin %> windows ls', "<%= config.bin %> windows ls 'C:\\work' --json"],
    deleteFile: [
      "<%= config.bin %> windows delete-file 'Desktop\\old.txt'",
      "<%= config.bin %> windows delete-file 'C:\\work\\MyApp'",
    ],
  },
} as const;

/** `lim <platform> push-file`: one local file written to a guest path. */
export function desktopPushFileCommand(platform: DesktopPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopPushFile extends BaseCommand {
    static summary = `Push a local file to a ${desktopLabels[platform]} instance`;
    static description =
      `Upload a local file to a guest path, ${paths.form}. Parent folders are created and a file already there is replaced. ` +
      (platform === 'macos' ?
        'The file belongs to the guest user. '
      : 'The file inherits the permissions of the folder it lands in. ') +
      `To upload a folder, use \`${platform} sync\`.`;
    static examples = [...fileExamples[platform].pushFile];

    static args = {
      path: Args.string({ description: 'Local file to upload.', required: true }),
      destination: Args.string({ description: `Guest path to write, ${paths.form}.`, required: true }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopPushFile);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        try {
          const remotePath = await client.pushFile(path.resolve(args.path), args.destination);
          this.outputResult({ remotePath }, remotePath);
        } finally {
          client.disconnect();
        }
      });
    }
  };
}

/** `lim <platform> pull`: a guest file or folder downloaded to a local path. */
export function desktopPullCommand(platform: DesktopPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopPull extends BaseCommand {
    static summary = `Pull a file or folder from a ${desktopLabels[platform]} instance`;
    static description = `Download a guest file or folder, ${paths.form}. A folder is unpacked locally, merging with what is already there. When the local path is an existing folder, the file or folder lands inside it under its own name.`;
    static examples = [...fileExamples[platform].pull];

    static args = {
      remote: Args.string({ description: `Guest file or folder, ${paths.form}.`, required: true }),
      path: Args.string({
        description: "Local path to write. Defaults to the remote's name in the current directory.",
        required: false,
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopPull);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        try {
          const result = await client.pull(args.remote, args.path);
          this.outputResult({ localPath: result.path, isDirectory: result.isDirectory }, result.path);
        } finally {
          client.disconnect();
        }
      });
    }
  };
}

/** `lim <platform> ls`: a guest folder's entries. */
export function desktopLsCommand(platform: DesktopPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopLs extends BaseCommand {
    static summary = `List a folder in a ${desktopLabels[platform]} instance`;
    static description = `List a guest folder, ${paths.form}; ${paths.home} when omitted. Links are listed as themselves.`;
    static examples = [...fileExamples[platform].ls];

    static args = {
      path: Args.string({
        description: `Guest folder to list. Defaults to ${paths.home}.`,
        required: false,
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopLs);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        try {
          const entries = await client.listFiles(args.path);
          if (flags.json) {
            this.outputJson(entries);
            return;
          }
          this.outputTable(
            ['Type', 'Size', 'Path'],
            entries.map((entry) => [
              entry.isDirectory ? 'directory' : 'file',
              entry.size === undefined ? '' : formatBytes(entry.size),
              entry.path,
            ]),
          );
        } finally {
          client.disconnect();
        }
      });
    }
  };
}

/** `lim <platform> delete-file`: a guest file, or a folder with everything in it, removed. */
export function desktopDeleteFileCommand(platform: DesktopPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopDeleteFile extends BaseCommand {
    static summary = `Delete a file or folder in a ${desktopLabels[platform]} instance`;
    static description = `Delete a guest file, or a folder with everything in it, ${paths.form}. Deleting a synced folder makes the next sync into it send every file.`;
    static examples = [...fileExamples[platform].deleteFile];

    static args = {
      path: Args.string({ description: `Guest file or folder, ${paths.form}.`, required: true }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopDeleteFile);
      this.setParsedFlags(flags);
      await this.withAuth(async () => {
        const { client } = await this.resolvePlatformClient(platform, flags.id);
        try {
          await client.deleteFile(args.path);
          this.outputResult({ deleted: args.path }, `Deleted ${args.path}`);
        } finally {
          client.disconnect();
        }
      });
    }
  };
}
