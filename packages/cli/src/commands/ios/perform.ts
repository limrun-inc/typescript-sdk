import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import {
  getIosInstanceClient,
  ensureDaemonSession,
  sendSessionCommand,
} from '../../lib/instance-client-factory';
import {
  IPC_TIMEOUT_BUFFER_MS,
  PerformActionsResult,
  estimateTimeoutMs,
  readActions,
} from '../../lib/perform-actions';

export default class IosPerform extends BaseCommand {
  static summary = 'Perform multiple iOS actions in a single batch';
  static description =
    'Run a batch of iOS actions using repeated --action flags or a JSON/YAML file. Coordinate gestures use the active Duo panel; --display overrides it for the batch.';
  static examples = [
    '<%= config.bin %> ios perform --action type=tap,x=100,y=200 --action "type=typeText,text=Hello World"',
    '<%= config.bin %> ios perform --action type=wait,durationMs=1000 --action type=pressKey,key=enter',
    '<%= config.bin %> ios perform --file ./actions.yaml',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    display: Flags.string({
      options: ['inner', 'outer'],
      description: 'Override the active iPhone Duo display.',
    }),
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
    action: Flags.string({
      description: `Action definition as comma-separated key=value pairs; repeat for multiple actions.

Available action types:
- Tap on coordinate: type=tap,x=100,y=200
- Tap on element by using a selector: type=tapElement,selector={"AXLabel":"Submit"}
- Increment an element by using a selector: type=incrementElement,selector={"AXLabel":"Volume"}
- Decrement an element by using a selector: type=decrementElement,selector={"AXLabel":"Volume"}
- Set an element value by using a selector: type=setElementValue,text=42,selector={"AXLabel":"Counter"}
- Type text into the focused field: type=typeText,text=Hello World,pressEnter=true
- Press a key with optional modifiers: type=pressKey,key=a,modifiers=["shift"]
- Scroll the screen: type=scroll,direction=down,pixels=300,coordinate=[200,400],momentum=0.2
- Toggle the software keyboard: type=toggleKeyboard
- Open a URL or deep link: type=openUrl,url=https://example.com
- Set device orientation: type=setOrientation,orientation=LandscapeRight (or Portrait, PortraitUpsideDown, LandscapeLeft)
- Wait before the next action: type=wait,durationMs=1000
- Start a touch gesture: type=touchDown,x=100,y=200
- Move a touch gesture: type=touchMove,x=120,y=220
- End a touch gesture: type=touchUp,x=120,y=220
- Press a raw key code down: type=keyDown,keyCode=4
- Release a raw key code: type=keyUp,keyCode=4
- Press a hardware button down: type=buttonDown,button=home
- Release a hardware button: type=buttonUp,button=home
- Press any HID usage down, e.g. Brightness Increment: type=usageDown,usagePage=12,usage=111
- Release a HID usage: type=usageUp,usagePage=12,usage=111

Use JSON values for complex fields like selector, modifiers, and coordinate.`,
      multiple: true,
    }),
    file: Flags.string({
      char: 'f',
      description: `Path to a YAML or JSON file containing an array of action objects.

JSON example:
[
  { "type": "tap", "x": 100, "y": 200 },
  { "type": "typeText", "text": "Hello World" }
]

YAML example:
- type: tap
  x: 100
  y: 200
- type: typeText
  text: "Hello World"`,
    }),
    timeout: Flags.integer({
      description:
        'Override the total batch timeout in milliseconds. By default the CLI grows the timeout based on waits and action count.',
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(IosPerform);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const resolvedInstance = this.resolveIosInstance(flags.id);
      const id = resolvedInstance.id;
      if (false) {
        this.error('ios perform only supports iOS instances');
      }

      const actions = await readActions(flags);
      const timeoutMs = estimateTimeoutMs(actions, flags.timeout);
      const ipcTimeoutMs = timeoutMs + IPC_TIMEOUT_BUFFER_MS;

      let result: PerformActionsResult;
      if (!flags.display && (await ensureDaemonSession(resolvedInstance))) {
        result = (await sendSessionCommand(
          id,
          'perform-actions',
          [actions, flags.timeout],
          ipcTimeoutMs,
        )) as PerformActionsResult;
      } else {
        const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);
        try {
          result = (await client.performActions(
            actions as Parameters<typeof client.performActions>[0],
            flags.timeout !== undefined || flags.display !== undefined ?
              { timeoutMs: flags.timeout, display: flags.display as 'inner' | 'outer' | undefined }
            : undefined,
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
