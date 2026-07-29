import { describe, it, expect } from 'vitest';
import { computeNextRunAt, shouldMoveToDeadLetter } from '../../src/retry/retry-service';

describe('Retry Service', () => {
  it('computes next run at with exponential backoff', () => {
    const now = Date.now();
    const t1 = new Date(computeNextRunAt(2, 1)).getTime();
    const t2 = new Date(computeNextRunAt(2, 2)).getTime();
    const t3 = new Date(computeNextRunAt(2, 3)).getTime();

    expect(t1 - now).toBeCloseTo(2000, -2);
    expect(t2 - now).toBeCloseTo(4000, -2);
    expect(t3 - now).toBeCloseTo(8000, -2);
  });

  it('determines when to move to dead letter queue', () => {
    expect(shouldMoveToDeadLetter(1, 3)).toBe(false);
    expect(shouldMoveToDeadLetter(2, 3)).toBe(false);
    expect(shouldMoveToDeadLetter(3, 3)).toBe(true);
    expect(shouldMoveToDeadLetter(4, 3)).toBe(true);
  });
});
