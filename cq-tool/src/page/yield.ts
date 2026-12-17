/** scheduler.yield évite le délai minimal des timers imbriqués sur les longues analyses. */
export function yieldToPage(document: Document): Promise<void> {
  const scheduler = (document.defaultView as (Window & { scheduler?: { yield?: () => Promise<void> } }) | null)?.scheduler;
  return scheduler?.yield ? scheduler.yield() : new Promise(resolve => setTimeout(resolve, 0));
}
