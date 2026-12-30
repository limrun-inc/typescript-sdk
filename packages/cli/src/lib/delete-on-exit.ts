import { interruption } from './interrupted';

type Created = { metadata: { id: string } };

/**
 * Deletes what a create command with --rm creates, however the command ends. Ctrl-C deletes and
 * quits at once. Only a create request that is under way is waited for, since the instance has no
 * ID to delete before it; a second Ctrl-C does not wait for it.
 */
export class DeleteOnExit {
  private readonly deletions = new Map<string, () => Promise<unknown>>();
  private readonly interruption = interruption(() => this.deleteAll());
  private creating?: Promise<unknown>;
  private waiting = false;
  private quitting?: Promise<never>;
  private deleting?: Promise<void>;

  constructor(
    private readonly info: (line: string) => void,
    private readonly warn: (line: string) => void,
  ) {
    void this.interruption.signalled.then(() => {
      if (!this.waiting) this.quitting = this.quit();
    });
  }

  /** Runs a create request and remembers its instance. */
  async create<T extends Created>(
    request: () => Promise<T>,
    deleteInstance: (id: string) => Promise<unknown>,
  ): Promise<T> {
    if (this.quitting) return this.quitting;
    const creating = request().then((instance) => {
      const { id } = instance.metadata;
      this.deletions.set(id, () => deleteInstance(id));
      return instance;
    });
    this.creating = creating;
    try {
      return await creating;
    } finally {
      this.creating = undefined;
    }
  }

  /** Resolves on Ctrl-C or a stop request. The command then ends as usual, and calls end. */
  async interrupted(): Promise<void> {
    if (this.quitting) return this.quitting;
    this.waiting = true;
    await this.interruption.signalled;
  }

  async end(): Promise<void> {
    if (this.quitting) return this.quitting;
    await this.deleteAll();
    this.interruption.release();
  }

  private async quit(): Promise<never> {
    if (this.creating) {
      this.warn(
        'Waiting for the instance that is being created, to delete it. Press Ctrl+C again to quit now and leave it running.',
      );
      await this.creating.catch(() => {});
    }
    await this.deleteAll();
    process.exit(130);
  }

  private deleteAll(): Promise<void> {
    this.deleting ??= Promise.all(
      [...this.deletions].map(async ([id, deleteInstance]) => {
        try {
          await deleteInstance();
          this.info(`${id} is deleted`);
        } catch (error) {
          this.warn(`Failed to delete instance ${id}: ${error}`);
        }
      }),
    ).then(() => {});
    return this.deleting;
  }
}
