import { Database } from 'better-sqlite3';
import { Job } from '../types/job';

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
