import { Database } from 'better-sqlite3';
import { Job } from '../types/job';
import { computeNextRunAt, shouldMoveToDeadLetter } from '../retry/retry-service';

export function enqueueJob(db: Database, input: { id: string, command: string }): Job {
  const maxRetriesRow = db.prepare(`SELECT value FROM config WHERE key = 'max-retries'`).get() as { value: string } | undefined;
  const backoffBaseRow = db.prepare(`SELECT value FROM config WHERE key = 'backoff-base'`).get() as { value: string } | undefined;
  
  const maxRetries = maxRetriesRow ? parseInt(maxRetriesRow.value, 10) : 3;
  const backoffBase = backoffBaseRow ? parseInt(backoffBaseRow.value, 10) : 2;

  const now = new Date().toISOString();

  const insert = db.prepare(`
    INSERT INTO jobs (
      id, command, state, attempts, max_retries, backoff_base, next_run_at, claimed_by, created_at, updated_at
    ) VALUES (
      ?, ?, 'pending', 0, ?, ?, NULL, NULL, ?, ?
    )
  `);

  try {
    insert.run(input.id, input.command, maxRetries, backoffBase, now, now);
  } catch (error: any) {
    if (error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      throw new Error(`Job with id ${input.id} already exists`);
    }
    throw error;
  }

  const job = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(input.id) as Job;
  return job;
}

/*
 * Atomicity Explanation:
 * This single-statement UPDATE-with-subquery is atomic across separate OS processes
 * because SQLite serializes writers at the file level. A write transaction is acquired
 * automatically before the UPDATE runs. This means there is no gap between the 
 * subquery (reading the candidate row) and the outer UPDATE (marking it claimed) 
 * where a second process could interleave and claim the same job.
 */
export function claimJob(db: Database, workerId: number): Job | null {
  const claim = db.prepare(`
    UPDATE jobs
    SET state = 'processing', claimed_by = ?, updated_at = datetime('now')
    WHERE id = (
      SELECT id FROM jobs
      WHERE (state = 'pending')
         OR (state = 'failed' AND next_run_at <= datetime('now'))
      ORDER BY 
        CASE WHEN state = 'pending' THEN 0 ELSE 1 END, 
        created_at
      LIMIT 1
    )
    RETURNING *
  `);

  const job = claim.get(workerId) as Job | undefined;
  return job || null;
}

export function completeJob(db: Database, id: string): void {
  db.prepare(`
    UPDATE jobs
    SET state = 'completed', updated_at = datetime('now')
    WHERE id = ?
  `).run(id);
}

export function failJob(db: Database, id: string): void {
  const job = db.prepare(`SELECT attempts, max_retries, backoff_base FROM jobs WHERE id = ?`).get(id) as any;
  if (!job) return;

  const newAttempts = job.attempts + 1;
  const isDead = shouldMoveToDeadLetter(newAttempts, job.max_retries);

  if (isDead) {
    db.prepare(`
      UPDATE jobs
      SET state = 'dead', attempts = ?, next_run_at = NULL, updated_at = datetime('now')
      WHERE id = ?
    `).run(newAttempts, id);
  } else {
    const nextRunAt = computeNextRunAt(job.backoff_base, newAttempts);
    db.prepare(`
      UPDATE jobs
      SET state = 'failed', attempts = ?, next_run_at = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(newAttempts, nextRunAt, id);
  }
}

export function listJobsByState(db: Database, state: string): Job[] {
  return db.prepare(`SELECT * FROM jobs WHERE state = ? ORDER BY created_at`).all(state) as Job[];
}

/*
 * We reset attempts to 0 because a DLQ retry represents a deliberate,
 * fresh manual intervention distinct from automatic retries. If the job
 * fails again after manual retry, we want it to go through the full 
 * automatic retry cycle again.
 */
export function retryDeadJob(db: Database, id: string): Job {
  const job = db.prepare(`SELECT state FROM jobs WHERE id = ?`).get(id) as { state: string } | undefined;
  if (!job) {
    throw new Error(`Job with id ${id} not found`);
  }
  if (job.state !== 'dead') {
    throw new Error(`Job with id ${id} is not in 'dead' state. Current state: ${job.state}`);
  }

  db.prepare(`
    UPDATE jobs
    SET state = 'pending', attempts = 0, next_run_at = NULL, claimed_by = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(id);

  return db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as Job;
}
