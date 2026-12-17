/** Regroupe les mutations sans repousser indéfiniment la prochaine analyse. */
export class ScanScheduler {
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private deadline: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly run: () => void, private readonly delayMs = 80, private readonly maxWaitMs = 400) {}

  schedule(): void {
    clearTimeout(this.debounce);
    const fire = () => { this.cancel(); this.run(); };
    this.debounce = setTimeout(fire, this.delayMs);
    this.deadline ??= setTimeout(fire, this.maxWaitMs);
  }

  cancel(): void {
    clearTimeout(this.debounce);
    clearTimeout(this.deadline);
    this.debounce = undefined;
    this.deadline = undefined;
  }
}
