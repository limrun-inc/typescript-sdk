import path from 'path';
import { Args } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { formatBytes } from './bytes';
import { desktopIdFlag, desktopLabels, guestPaths, type ScreenPlatform } from './desktop-platform';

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
  chrome: {
    pushFile: [
      '<%= config.bin %> chrome push-file ./invoice.pdf uploads/invoice.pdf',
      '<%= config.bin %> chrome push-file ./avatar.png uploads/avatar.png --json',
    ],
    pull: [
      '<%= config.bin %> chrome pull downloads/report.csv',
      '<%= config.bin %> chrome pull downloads ./downloads',
    ],
    ls: ['<%= config.bin %> chrome ls downloads', '<%= config.bin %> chrome ls --json'],
    deleteFile: [
      '<%= config.bin %> chrome delete-file downloads/report.csv',
      '<%= config.bin %> chrome delete-file uploads/old',
    ],
  },
} as const;

/**
 * How a platform's file help names a path: a VM's are guest paths, while Chrome's are paths in the
 * browser's folder, which `guestPaths` describes.
 */
function guest(platform: ScreenPlatform, noun: string): string {
  return platform === 'chrome' ? noun : `guest ${noun}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** `lim <platform> push-file`: one local file written to a guest path. */
export function desktopPushFileCommand(platform: ScreenPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopPushFile extends BaseCommand {
    static summary = `Push a local file to a ${desktopLabels[platform]} instance`;
    static description =
      `Upload a local file to a ${guest(platform, 'path')}, ${
        paths.form
      }. Parent folders are created and a file already there is replaced. ` +
      (platform === 'chrome' ?
        "The command prints the file's absolute path, which a page's file input takes through DevTools' DOM.setFileInputFiles."
      : (platform === 'macos' ?
          'The file belongs to the guest user. '
        : 'The file inherits the permissions of the folder it lands in. ') +
        `To upload a folder, use \`${platform} sync\`.`);
    static examples = [...fileExamples[platform].pushFile];

    static args = {
      path: Args.string({ description: 'Local file to upload.', required: true }),
      destination: Args.string({
        description: `${capitalize(guest(platform, 'path'))} to write, ${paths.form}.`,
        required: true,
      }),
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
export function desktopPullCommand(platform: ScreenPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopPull extends BaseCommand {
    static summary = `Pull a file or folder from a ${desktopLabels[platform]} instance`;
    static description =
      `Download a ${guest(platform, 'file')} or folder, ${
        paths.form
      }. A folder is unpacked locally, merging with what is already there. When the local path is an existing folder, the file or folder lands inside it under its own name.` +
      (platform === 'chrome' ? ' The browser saves its downloads in downloads.' : '');
    static examples = [...fileExamples[platform].pull];

    static args = {
      remote: Args.string({
        description: `${capitalize(guest(platform, 'file'))} or folder, ${paths.form}.`,
        required: true,
      }),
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
export function desktopLsCommand(platform: ScreenPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopLs extends BaseCommand {
    static summary = `List a folder in a ${desktopLabels[platform]} instance`;
    static description = `List a ${guest(platform, 'folder')}, ${paths.form}; ${
      paths.home
    } when omitted. Links are listed as themselves.`;
    static examples = [...fileExamples[platform].ls];

    static args = {
      path: Args.string({
        description: `${capitalize(guest(platform, 'folder'))} to list. Defaults to ${paths.home}.`,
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
export function desktopDeleteFileCommand(platform: ScreenPlatform): typeof BaseCommand {
  const paths = guestPaths[platform];
  return class DesktopDeleteFile extends BaseCommand {
    static summary = `Delete a file or folder in a ${desktopLabels[platform]} instance`;
    static description =
      `Delete a ${guest(platform, 'file')}, or a folder with everything in it, ${paths.form}. ` +
      (platform === 'chrome' ?
        'The uploads and downloads folders themselves stay.'
      : 'Deleting a synced folder makes the next sync into it send every file.');
    static examples = [...fileExamples[platform].deleteFile];

    static args = {
      path: Args.string({
        description: `${capitalize(guest(platform, 'file'))} or folder, ${paths.form}.`,
        required: true,
      }),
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
