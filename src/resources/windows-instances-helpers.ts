import { assetSourceFields } from '../internal/asset-source';
import { directInstanceHttpError } from '../internal/direct-instance-errors';
import { nodeProxyTransport } from '../internal/proxy-transport';
import { type ConnectionState, type ConnectionStateCallback } from '../internal/signaling-transport';
import { postTrustedCaCertificate } from '../internal/trusted-ca';
import { type LogLevel } from './daemon-client-shared';
import { connectDesktopClient } from './desktop-client-shared';
import {
  type MacosLaunchAppOptions,
  type MacosLaunchAppResult,
  type MacosLaunchMode,
  type MacosPoint,
} from './macos-instances-helpers';
import { WindowsInstances, type WindowsInstance } from './windows-instances';

export type WindowsCreateClientParams = { logLevel?: LogLevel } & (
  | { instance: WindowsInstance }
  | { apiUrl: string; token: string }
);

/** A point on the screen, in pixels of {@link WindowsClient.screenshot}, from the top-left corner. */
export type WindowsPoint = MacosPoint;
/** What launchApp and installApp do with an app that already runs. */
export type WindowsLaunchMode = MacosLaunchMode;
/**
 * Options of {@link WindowsClient.launchApp}. Arguments and environment reach desktop apps only,
 * and only when the app starts.
 */
export type WindowsLaunchAppOptions = MacosLaunchAppOptions;
/** The app {@link WindowsClient.launchApp} launched or brought to the front. */
export type WindowsLaunchAppResult = MacosLaunchAppResult;

/**
 * Modifier keys held while a key is pressed. `meta` is the Windows key, except with C, V, X, A or
 * Z, where it sends Control, as Command does on a Mac.
 */
export type WindowsModifier = 'shift' | 'control' | 'alt' | 'meta';

/** One app of {@link WindowsClient.listApps}. */
export interface WindowsInstalledApp {
  /**
   * The app's ID, which launchApp and terminateApp take: the executable's path for a desktop app,
   * or the AppUserModelID of a packaged one.
   */
  bundleId: string;
  name: string;
  /** `system` for an app that is part of Windows, `user` for any other. */
  installType: 'system' | 'user';
  /** Present while the app runs. */
  pid?: number;
}

export interface WindowsInstallAppOptions {
  /** The installer's MD5. The instance checks the download against it. */
  md5?: string;
  /** Opens the app the install added once it is installed. Omit it to leave the app closed. */
  launchMode?: WindowsLaunchMode;
  /**
   * Defaults to 35 minutes, past the instance's own 30-minute bound on downloading and running the
   * installer.
   */
  timeoutMs?: number;
}

export interface WindowsInstallAppResult {
  /**
   * The ID of the app the install added, as listApps reports it; the first by name when it added
   * several. Absent when the installer added no app.
   */
  bundleId?: string;
}

/** Options of {@link WindowsClient.exec}. */
export interface WindowsExecOptions {
  /** The shell the command line runs in: `powershell`, the default, or `cmd`. */
  shell?: 'powershell' | 'cmd';
  /**
   * Seconds the command may run before the instance ends it, from 1 to 3590. Defaults to 600. The
   * instance answers up to ten seconds after the command ends, and the client waits an hour at most.
   */
  timeoutSeconds?: number;
}

/** What {@link WindowsClient.exec} ran to. */
export interface WindowsExecResult {
  /** The command's exit code: 124 when it ran past `timeoutSeconds`. */
  exitCode: number;
  stdout: string;
  stderr: string;
  /** True when stdout or stderr passed 4 MiB and the rest was dropped. */
  truncated?: boolean;
}

/**
 * WindowsClient works inside a running Windows instance: it runs commands as the logged-on user,
 * drives the screen with the mouse and keyboard, and installs and runs apps.
 *
 * Commands go over the instance's signaling WebSocket, as on macOS, which the client opens when it
 * is created and keeps open, reconnecting when it drops. Call {@link disconnect} when done.
 */
export interface WindowsClient {
  /** Close the signaling WebSocket. Pending commands fail; an exec already running keeps going. */
  disconnect(): void;

  /** Send an application-level keepAlive message on the signaling WebSocket. */
  keepAlive(): void;

  /** The signaling WebSocket's connection state. */
  getConnectionState(): ConnectionState;

  /** Register a callback for connection state changes. Returns a function that unregisters it. */
  onConnectionStateChange(callback: ConnectionStateCallback): () => void;

  /**
   * Run a command line as the logged-on user, with that user's administrator rights, in the user's
   * profile folder and with no input. Resolves once it exits, with its exit code and output.
   * PowerShell exits with the last native command's exit code.
   */
  exec(command: string, options?: WindowsExecOptions): Promise<WindowsExecResult>;

  /** A JPEG of the screen. Its pixels are the coordinates the input methods take. */
  screenshot(): Promise<Buffer>;

  /** Click at a point. */
  tap(point: WindowsPoint, options?: { button?: 'left' | 'right' }): Promise<void>;

  /** Type text with key presses on the US layout. Text with any other character is refused whole. */
  typeText(text: string): Promise<void>;

  /**
   * Press one key, such as `enter`, `tab`, `escape`, `up`, `f5`, `forwarddelete` or `a`, while
   * holding the given modifiers.
   */
  pressKey(key: string, modifiers?: WindowsModifier[]): Promise<void>;

  /**
   * Scroll by `dy` (positive scrolls down) and `dx` (positive scrolls right) pixels over the point,
   * or wherever the pointer is when none is given. The guest scrolls in wheel notches.
   */
  scroll(options: { dx?: number; dy?: number; at?: WindowsPoint }): Promise<void>;

  /** Press at `from`, move to `to` over `durationMs`, and release. */
  drag(from: WindowsPoint, to: WindowsPoint, options?: { durationMs?: number }): Promise<void>;

  /**
   * The apps the logged-on user can launch: the Start menu's entries and the installed programs
   * whose uninstall entry names their executable. Running apps carry a pid.
   */
  listApps(): Promise<WindowsInstalledApp[]>;

  /**
   * Launch an app by its ID from listApps, its name, or any executable's path, and bring it to the
   * front where Windows allows it. Arguments and environment reach desktop apps only, and only when
   * the app starts.
   */
  launchApp(app: string, options?: WindowsLaunchAppOptions): Promise<WindowsLaunchAppResult>;

  /**
   * Stop every process of an app: each is asked to close its windows, and those still running five
   * seconds later are killed. Succeeds when the app is not running.
   */
  terminateApp(app: string): Promise<void>;

  /**
   * Install an app from the URL of an `.msi` or `.exe` installer. The instance downloads it and runs
   * it as the logged-on user with administrator rights: an `.msi` silently, an `.exe` as is, so it
   * should be one that installs without a prompt.
   */
  installApp(url: string, options?: WindowsInstallAppOptions): Promise<WindowsInstallAppResult>;

  /**
   * Trust a PEM-encoded CA certificate machine-wide in the guest, for example the CA of an
   * intercepting proxy you record traffic with. Resolves with the SHA-256 of its DER encoding.
   */
  addCaCertificate(pem: string): Promise<{ sha256: string }>;
}

declare module './windows-instances' {
  interface WindowsInstances {
    /** Create a client that works inside a running Windows instance. */
    createClient(params: WindowsCreateClientParams): Promise<WindowsClient>;
  }
}

// The method body lives in a subclass and is grafted onto the generated class,
// as for the other instance types, so generated files need no patch.
class WindowsInstancesHelpers extends WindowsInstances {
  override async createClient(params: WindowsCreateClientParams): Promise<WindowsClient> {
    const { apiUrl, token, send, commands } = await connectDesktopClient(params, '[WindowsInstance]');
    return {
      ...commands,

      async exec(command, options) {
        if (!command.trim()) throw new Error('command must not be empty');
        const timeoutSeconds = options?.timeoutSeconds;
        if (
          timeoutSeconds !== undefined &&
          (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > maxExecTimeoutSeconds)
        ) {
          throw new Error(`timeoutSeconds must be an integer between 1 and ${maxExecTimeoutSeconds}`);
        }
        // The instance answers once the command ends, so the request waits as long as it runs.
        const response = await nodeProxyTransport.fetchLongRequest(`${apiUrl}/agent/exec`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            command,
            ...(options?.shell !== undefined && { shell: options.shell }),
            ...(timeoutSeconds !== undefined && { timeoutSeconds }),
          }),
        });
        if (!response.ok) {
          const text = (await response.text()).trim();
          throw directInstanceHttpError('POST /agent/exec', response.status, text, response.headers);
        }
        const result = (await response.json()) as WindowsExecResult;
        return {
          exitCode: result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
          ...(result.truncated && { truncated: true }),
        };
      },

      installApp(url, options) {
        return send(
          'appInstallation',
          {
            ...assetSourceFields(url),
            ...(options?.md5 !== undefined && { md5: options.md5 }),
            ...(options?.launchMode !== undefined && { launchMode: options.launchMode }),
          },
          (msg): WindowsInstallAppResult => ({ ...(msg['bundleId'] && { bundleId: msg['bundleId'] }) }),
          options?.timeoutMs ?? installAppTimeoutMs,
        );
      },

      addCaCertificate(pem) {
        return postTrustedCaCertificate<{ sha256: string }>(`${apiUrl}/trusted-cas`, token, pem);
      },
    };
  }
}

// The instance answers up to ten seconds after an exec's timeout, inside the client's hour.
const maxExecTimeoutSeconds = 3590;

// Waits past the instance's own thirty-minute bound, so its error arrives before the client gives up.
const installAppTimeoutMs = 35 * 60_000;

WindowsInstances.prototype.createClient = WindowsInstancesHelpers.prototype.createClient;
