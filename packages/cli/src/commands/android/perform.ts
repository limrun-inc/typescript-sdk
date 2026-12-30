import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import {
  getAndroidInstanceClient,
  ensureDaemonSession,
  sendSessionCommand,
} from '../../lib/instance-client-factory';
import {
  IPC_TIMEOUT_BUFFER_MS,
  PerformActionsResult,
  estimateTimeoutMs,
  readActions,
} from '../../lib/perform-actions';

export default class AndroidPerform extends BaseCommand {
  static summary = 'Perform multiple Android actions in a single batch';
  static description =
    'Run a batch of Android actions using repeated --action flags or a JSON/YAML file. Raw touches build drags, swipes, long presses and two-finger gestures. Coordinates are screen pixels, like android tap.';
  static examples = [
    '<%= config.bin %> android perform --action type=tap,x=540,y=1200 --action "type=setText,text=Hello World"',
    '<%= config.bin %> android perform --action type=touchDown,x=540,y=1600 --action type=wait,durationMs=100 --action type=touchMove,x=540,y=600 --action type=touchUp,x=540,y=600',
    '<%= config.bin %> android perform --file ./actions.yaml',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({
      description: 'Android instance ID to target. Defaults to the last created Android instance.',
    }),
    action: Flags.string({
      description: `Action definition as comma-separated key=value pairs; repeat for multiple actions.

Available action types:
- Tap on coordinate: type=tap,x=540,y=1200
- Tap on element by using a selector: type=tap,selector={"text":"Sign in"}
- Set text, tapping a matched element first: type=setText,text=Hello,selector={"resourceId":"com.example:id/email"}
- Press a key with optional modifiers: type=pressKey,key=ENTER,modifiers=["shift"]
- Scroll the screen: type=scrollScreen,direction=down,amount=6
- Scroll inside an element: type=scrollElement,direction=down,selector={"resourceId":"com.example:id/list"}
- Open a URL or deep link: type=openUrl,url=https://example.com
- Wait before the next action: type=wait,durationMs=1000
- Start a touch gesture: type=touchDown,x=540,y=1600
- Move a touch gesture: type=touchMove,x=540,y=1200
- End a touch gesture: type=touchUp,x=540,y=600
- Add x2 and y2 to every touch step of a gesture for a second finger: type=touchDown,x=400,y=1000,x2=700,y2=1000

Use JSON values for complex fields like selector and modifiers.
Taps, scrolls and a setText that taps its target are refused while a touch is down.`,
      multiple: true,
    }),
    file: Flags.string({
      char: 'f',
      description: `Path to a YAML or JSON file containing an array of action objects.

JSON example:
[
  { "type": "touchDown", "x": 540, "y": 1600 },
  { "type": "touchMove", "x": 540, "y": 600 },
  { "type": "touchUp", "x": 540, "y": 600 }
]

YAML example:
- type: tap
  selector:
    text: Sign in
- type: setText
  text: "Hello World"`,
    }),
    timeout: Flags.integer({
      description:
        'Override the total batch timeout in milliseconds. By default the CLI grows the timeout based on waits and action count.',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(AndroidPerform);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveAndroidInstance(flags.id);
      const id = resolvedInstance.id;

      const actions = await readActions(flags);
      const timeoutMs = estimateTimeoutMs(actions, flags.timeout);
      const ipcTimeoutMs = timeoutMs + IPC_TIMEOUT_BUFFER_MS;

      let result: PerformActionsResult;
      if (await ensureDaemonSession(resolvedInstance)) {
        result = (await sendSessionCommand(
          id,
          'perform-actions',
          [actions, flags.timeout],
          ipcTimeoutMs,
        )) as PerformActionsResult;
      } else {
        const { client, disconnect } = await getAndroidInstanceClient(this.client, resolvedInstance);
        try {
          result = (await client.performActions(
            actions as Parameters<typeof client.performActions>[0],
            flags.timeout !== undefined ? { timeoutMs: flags.timeout } : undefined,
          )) as PerformActionsResult;
        } finally {
          disconnect();
        }
      }

      if (flags.json) {
        this.outputJson(result);
      } else {
        this.log(`Performed ${result.results.length} action${result.results.length === 1 ? '' : 's'}`);
      }
    });
  }
}
