import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob } from '../../src/queue/queue-service';
import { processOneJob } from '../../src/worker/worker';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-retry-flow-${Date.now()}-${Math.random()}.db`);

describe('Retry Flow', () => {
  let dbPath: string;
  let db: any;

  afterEach(() => {
    if (db) db.close();
    const filesToCleanup = [dbPath, `${dbPath}-wal`, `${dbPath}-shm`];
    for (const file of filesToCleanup) {
      if (file && fs.existsSync(file)) {
        try { fs.unlinkSync(file); } catch (e) {}
      }
    }
  });

  it('retries failing jobs up to max_retries then moves to dead letter', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    db.exec(`INSERT INTO config (key, value) VALUES ('max-retries', '2')`);
    
    // Enqueue a job that always fails
    enqueueJob(db, { id: 'job-fail-retry', command: 'node -e "process.exit(1)"' });
    
    // Attempt 1
    const processed1 = processOneJob(db, 1);
    expect(processed1).toBe(true);
    
    let job = db.prepare(`SELECT * FROM jobs WHERE id = 'job-fail-retry'`).get() as any;
    expect(job.state).toBe('failed');
    expect(job.attempts).toBe(1);
    expect(job.next_run_at).not.toBeNull();
    
    // Try to process immediately, should fail because next_run_at is in the future
    const processedEarly = processOneJob(db, 1);
    expect(processedEarly).toBe(false);

    // Manipulate next_run_at to bypass delay
    // We use datetime('now', '-1 minute') to ensure it passes the SQLite check
    db.prepare(`UPDATE jobs SET next_run_at = datetime('now', '-1 minute') WHERE id = 'job-fail-retry'`).run();

    // Attempt 2 (reaches max_retries of 2)
    const processed2 = processOneJob(db, 1);
    expect(processed2).toBe(true);
    
    job = db.prepare(`SELECT * FROM jobs WHERE id = 'job-fail-retry'`).get() as any;
    expect(job.state).toBe('dead');
    expect(job.attempts).toBe(2);
    expect(job.next_run_at).toBeNull();
  });
});
