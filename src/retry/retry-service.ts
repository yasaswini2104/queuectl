export function computeNextRunAt(backoffBase: number, attempts: number): string {
  const delayMs = Math.pow(backoffBase, attempts) * 1000;
  return new Date(Date.now() + delayMs).toISOString();
}

export function shouldMoveToDeadLetter(attempts: number, maxRetries: number): boolean {
  return attempts >= maxRetries;
}
