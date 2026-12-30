import { DeleteOnExit } from './delete-on-exit';

const settle = () => new Promise(setImmediate);

describe('Ctrl-C before the command waits', () => {
  let exit: jest.SpyInstance;
  let before: NodeJS.SignalsListener[];
  const ctrlC = () =>
    process
      .listeners('SIGINT')
      .filter((listener) => !before.includes(listener as NodeJS.SignalsListener))
      .forEach((listener) => (listener as NodeJS.SignalsListener)('SIGINT', 2));

  beforeEach(() => {
    before = process.listeners('SIGINT') as NodeJS.SignalsListener[];
    // The real one never returns either.
    exit = jest.spyOn(process, 'exit').mockImplementation((() => new Promise(() => {})) as never);
  });
  const made: DeleteOnExit[] = [];
  const start = () => {
    const removal = new DeleteOnExit(jest.fn(), jest.fn());
    made.push(removal);
    return removal;
  };
  afterEach(() => {
    exit.mockRestore();
    // A command that quits keeps its listeners and timer until the process ends.
    for (const removal of made.splice(0)) removal['interruption'].release();
  });

  test('quits at once while nothing exists yet', async () => {
    start();
    ctrlC();
    await settle();
    expect(exit).toHaveBeenCalledWith(130);
  });

  test('deletes an instance whose create request was under way, and creates no other', async () => {
    const removal = start();
    const remove = jest.fn().mockResolvedValue(undefined);
    let created = (_: { metadata: { id: string } }) => {};
    void removal.create(
      () => new Promise<{ metadata: { id: string } }>((resolve) => (created = resolve)),
      remove,
    );
    ctrlC();
    await settle();
    expect(exit).not.toHaveBeenCalled();

    created({ metadata: { id: 'ios_test' } });
    await settle();
    expect(remove).toHaveBeenCalledWith('ios_test');
    expect(exit).toHaveBeenCalledWith(130);

    const another = jest.fn();
    void removal.create(another, remove);
    await settle();
    expect(another).not.toHaveBeenCalled();
  });

  test('a second one deletes what exists without waiting for the request', async () => {
    const removal = start();
    const remove = jest.fn().mockResolvedValue(undefined);
    await removal.create(async () => ({ metadata: { id: 'ios_test' } }), remove);
    void removal.create(() => new Promise<never>(() => {}), remove);
    ctrlC();
    ctrlC();
    await settle();
    expect(remove).toHaveBeenCalledWith('ios_test');
    expect(exit).toHaveBeenCalledWith(130);
  });
});
