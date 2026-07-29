import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob, claimJob } from '../../src/queue/queue-service';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-atomicity-${Date.now()}-${Math.random()}.db`);

describe('Claim Atomicity', () => {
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

  it('claims jobs atomically in order and returns null when empty', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    enqueueJob(db, { id: 'job-1', command: 'node -v' });
    enqueueJob(db, { id: 'job-2', command: 'node -v' });
    enqueueJob(db, { id: 'job-3', command: 'node -v' });

    const job1 = claimJob(db, 101);
    const job2 = claimJob(db, 102);
    const job3 = claimJob(db, 103);

    expect(job1).not.toBeNull();
    expect(job2).not.toBeNull();
    expect(job3).not.toBeNull();

    expect(job1!.id).toBe('job-1');
    expect(job1!.claimed_by).toBe(101);
    expect(job1!.state).toBe('processing');

    expect(job2!.id).toBe('job-2');
    expect(job2!.claimed_by).toBe(102);
    expect(job2!.state).toBe('processing');

    expect(job3!.id).toBe('job-3');
    expect(job3!.claimed_by).toBe(103);
    expect(job3!.state).toBe('processing');

    const job4 = claimJob(db, 104);
    expect(job4).toBeNull();
  });
});
