import { interruption } from './interrupted';

/**
 * What a create command with --rm created. Make one before the first instance, add every instance
 * as soon as it exists, and call end when the command is over, however it ended. A Ctrl-C from then
 * on lets the running step finish, so that no instance is left behind; a second one stops at once.
 */
export class DeleteOnExit {
  private readonly deletions = new Map<string, () => Promise<unknown>>();
  private readonly interruption = interruption(() => this.deleteAll());
  private deleting?: Promise<void>;

  constructor(
    private readonly info: (line: string) => void,
    private readonly warn: (line: string) => void,
  ) {}

  add(id: string, deleteInstance: () => Promise<unknown>): void {
    this.deletions.set(id, deleteInstance);
  }

  /** Resolves on Ctrl-C or a stop request, also one that came before this was called. */
  interrupted(): Promise<void> {
    return this.interruption.signalled;
  }

  async end(): Promise<void> {
    await this.deleteAll();
    this.interruption.release();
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
