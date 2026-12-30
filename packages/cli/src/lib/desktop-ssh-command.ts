import { Args, Flags } from '@oclif/core';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BaseCommand } from '../base-command';
import { inheritedFlags, startDetached } from './detached';
import { desktopIdFlag, desktopLabels, type DesktopPlatform } from './desktop-platform';
import { InstanceConnectionLostError } from './instance-connection-lost';

const sshHelp = {
  macos:
    'Turn on SSH inside the macOS guest, authorize your public key, and forward a local port to it. The forward runs in the background and the command returns once it listens; stop it with kill <pid>. With --no-detach it runs in the foreground until you press Ctrl-C. Then connect with ssh -p <port> limrun@localhost, or point scp, rsync or your editor at it.',
  windows:
    "Turn on the Windows guest's OpenSSH server, authorize your public key for the logged-on user, and forward a local port to it. The forward runs in the background and the command returns once it listens; stop it with kill <pid>. With --no-detach it runs in the foreground until you press Ctrl-C. Then connect with the ssh command it prints, or point scp or your editor at it. The session runs PowerShell.",
} as const;

/** `lim <platform> ssh`: the guest's SSH server, reached through a local port. */
export function desktopSshCommand(platform: DesktopPlatform): typeof BaseCommand {
  const disconnected = `SSH tunnel disconnected. Run lim ${platform} ssh again to reconnect.`;
  return class DesktopSsh extends BaseCommand {
    static summary = `Open an SSH tunnel to a ${desktopLabels[platform]} instance`;
    static description = `${sshHelp[platform]} Without --public-key, the first of ~/.ssh/id_ed25519.pub, id_ecdsa.pub and id_rsa.pub is used, or a key is created in ~/.lim/ssh.`;
    static examples = [
      `<%= config.bin %> ${platform} ssh 8080`,
      `<%= config.bin %> ${platform} ssh 2222 --public-key ~/.ssh/work.pub`,
      `<%= config.bin %> ${platform} ssh 2222 --no-detach`,
    ];

    static args = {
      port: Args.integer({ description: 'Local port to listen on.', default: 2222, min: 1, max: 65535 }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: desktopIdFlag(platform),
      'public-key': Flags.string({ description: 'OpenSSH public key file to authorize.' }),
      detach: Flags.boolean({
        description:
          'Run the forward in a background process and return once it listens. Use --no-detach to stay in the foreground.',
        default: true,
        allowNo: true,
      }),
    };

    async run(): Promise<void> {
      const { args, flags } = await this.parse(DesktopSsh);
      this.setParsedFlags(flags);
      const { publicKey, publicKeyFile, identity } = this.loadPublicKey(flags['public-key']);

      if (flags.detach) {
        const id = this.resolvePlatformTarget(platform, flags.id).id;
        const { pid, logPath, ready } = await startDetached({
          name: `${platform}-ssh-${id}-${args.port}`,
          args: [
            platform,
            'ssh',
            String(args.port),
            '--id',
            id,
            '--public-key',
            publicKeyFile,
            ...inheritedFlags(flags),
          ],
        });
        // The child names the key file explicitly, so its command would add -i for a default key.
        const command = sshCommand(args.port, identity, String(ready['user']));
        if (this.isJsonEnabled()) {
          this.outputJson({ ...ready, command, pid, logPath });
        } else {
          this.info(
            `Forwarding localhost:${args.port} to SSH on ${id} in the background. Stop it with kill ${pid}.`,
          );
          this.output(command);
        }
        return;
      }

      await this.withAuth(async () => {
        const { id, client } = await this.resolvePlatformClient(platform, flags.id);
        const access = await client.enableSsh(publicKey);
        const tunnel = await client.startPortForward(args.port, access.port, { logLevel: 'none' });
        const command = sshCommand(args.port, identity, access.user);
        try {
          // A forward that is already down never reports a change, so it would wait on a dead port.
          if (tunnel.getConnectionState() === 'disconnected')
            throw new InstanceConnectionLostError(disconnected);
          if (this.isJsonEnabled()) {
            this.outputJson({ id, user: access.user, port: args.port, command });
          } else {
            this.info(`Forwarding localhost:${args.port} to SSH on ${id}. Press Ctrl-C to stop.`);
            this.output(command);
          }
          await new Promise<void>((resolve, reject) => {
            const cleanup = () => {
              unsubscribe();
              process.off('SIGINT', stop);
              process.off('SIGTERM', stop);
            };
            const stop = () => {
              cleanup();
              resolve();
            };
            const unsubscribe = tunnel.onConnectionStateChange((state) => {
              if (state === 'reconnecting') this.info('SSH tunnel reconnecting...');
              if (state === 'disconnected') {
                cleanup();
                reject(new InstanceConnectionLostError(disconnected));
              }
            });
            process.once('SIGINT', stop);
            process.once('SIGTERM', stop);
          });
        } finally {
          tunnel.close();
        }
      });
    }

    /** The key to authorize, its file, and the private key ssh needs -i for when it is not a default one. */
    private loadPublicKey(file: string | undefined): {
      publicKey: string;
      publicKeyFile: string;
      identity?: string;
    } {
      if (file) {
        const resolved = file.replace(/^~(?=$|[\\/])/, os.homedir());
        return {
          publicKey: fs.readFileSync(resolved, 'utf8').trim(),
          publicKeyFile: resolved,
          identity: resolved.replace(/\.pub$/, ''),
        };
      }
      for (const name of ['id_ed25519', 'id_ecdsa', 'id_rsa']) {
        const candidate = path.join(os.homedir(), '.ssh', `${name}.pub`);
        if (fs.existsSync(candidate))
          return { publicKey: fs.readFileSync(candidate, 'utf8').trim(), publicKeyFile: candidate };
      }
      const directory = path.join(os.homedir(), '.lim', 'ssh');
      const key = path.join(directory, 'id_ed25519');
      if (!fs.existsSync(`${key}.pub`)) {
        fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
        execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `lim ${platform}`, '-f', key], {
          stdio: 'ignore',
        });
        this.info(`Created an SSH key at ${key}.`);
      }
      return {
        publicKey: fs.readFileSync(`${key}.pub`, 'utf8').trim(),
        publicKeyFile: `${key}.pub`,
        identity: key,
      };
    }
  };
}

/**
 * The ssh command to connect with. It is for the user's own shell, a POSIX shell, PowerShell or cmd,
 * and only double quotes keep a key path with spaces whole in all three.
 */
function sshCommand(port: number, identity: string | undefined, user: string): string {
  const key = identity && (/^[\w@%+=:,./\\~-]+$/.test(identity) ? identity : `"${identity}"`);
  return `ssh -p ${port}${key ? ` -i ${key}` : ''} ${user}@localhost`;
}
