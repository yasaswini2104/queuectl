import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob, listJobsByState, retryDeadJob } from '../../src/queue/queue-service';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-dlq-${Date.now()}-${Math.random()}.db`);

describe('DLQ Commands', () => {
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

  it('lists dead jobs and retries them correctly', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    // Enqueue 2 jobs
    enqueueJob(db, { id: 'job-pending', command: 'echo pending' });
    enqueueJob(db, { id: 'job-dead', command: 'echo dead' });

    // Manually force one to state='dead'
    db.prepare(`UPDATE jobs SET state = 'dead', attempts = 3 WHERE id = 'job-dead'`).run();

    // Assert listJobsByState
    const deadJobs = listJobsByState(db, 'dead');
    expect(deadJobs.length).toBe(1);
    expect(deadJobs[0].id).toBe('job-dead');

    // Assert retryDeadJob resets it
    const retriedJob = retryDeadJob(db, 'job-dead');
    expect(retriedJob.id).toBe('job-dead');
    expect(retriedJob.state).toBe('pending');
    expect(retriedJob.attempts).toBe(0);
    expect(retriedJob.next_run_at).toBeNull();

    // Assert calling retryDeadJob on non-dead throws
    expect(() => {
      retryDeadJob(db, 'job-pending');
    }).toThrow("Job with id job-pending is not in 'dead' state. Current state: pending");

    // Assert calling retryDeadJob on nonexistent throws
    expect(() => {
      retryDeadJob(db, 'job-not-exists');
    }).toThrow("Job with id job-not-exists not found");
  });
});
