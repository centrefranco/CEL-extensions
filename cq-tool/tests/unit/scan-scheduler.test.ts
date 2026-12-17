import { afterEach, expect, it, vi } from 'vitest';
import { ScanScheduler } from '../../src/app/scan-scheduler';

afterEach(() => vi.useRealTimers());

it('regroupe une rafale de changements en un seul passage', () => {
  vi.useFakeTimers();
  const run = vi.fn();
  const scheduler = new ScanScheduler(run);
  scheduler.schedule();
  vi.advanceTimersByTime(50);
  scheduler.schedule();
  vi.advanceTimersByTime(79);
  expect(run).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(run).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(500);
  expect(run).toHaveBeenCalledTimes(1);
});

it('garantit un passage malgré des changements continus et annule les deux délais', () => {
  vi.useFakeTimers();
  const run = vi.fn();
  const scheduler = new ScanScheduler(run);
  for (let index = 0; index < 8; index++) {
    scheduler.schedule();
    vi.advanceTimersByTime(50);
  }
  expect(run).toHaveBeenCalledTimes(1);
  scheduler.schedule();
  scheduler.cancel();
  vi.advanceTimersByTime(500);
  expect(run).toHaveBeenCalledTimes(1);
});
