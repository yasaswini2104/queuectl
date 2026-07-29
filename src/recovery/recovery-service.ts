import { Database } from 'better-sqlite3';

/*
 * Worst-case recovery time math:
 * Stale Threshold (15s) + Recovery Poll Interval (10s) + One job poll cycle (~1s)
 * ≈ 26 seconds, which is well under the 60s hard requirement specified in the PDF.
 */
export function recoverStaleJobs(db: Database, staleThresholdSeconds = 15): number {
  const result = db.prepare(`
    UPDATE jobs
    SET state = 'pending', claimed_by = NULL, updated_at = datetime('now')
    WHERE state = 'processing'
      AND claimed_by IN (
        SELECT id FROM workers
        WHERE last_seen <= datetime('now', '-' || ? || ' seconds')
      )
  `).run(staleThresholdSeconds);

  return result.changes;
}
