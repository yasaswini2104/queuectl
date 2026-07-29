import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob } from '../../src/queue/queue-service';
import { processOneJob } from '../../src/worker/worker';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-worker-${Date.now()}-${Math.random()}.db`);

describe('Worker Execution', () => {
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

  it('executes a successful job and marks it completed', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    enqueueJob(db, { id: 'job-success', command: 'node -e "console.log(1)"' });
    
    const processed = processOneJob(db, 1);
    expect(processed).toBe(true);

    const job = db.prepare(`SELECT * FROM jobs WHERE id = 'job-success'`).get() as any;
    expect(job.state).toBe('completed');
  });

  it('executes a failing job, catches error, and marks it failed with attempts incremented', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    enqueueJob(db, { id: 'job-fail', command: 'node -e "process.exit(1)"' });
    
    const processed = processOneJob(db, 2);
    expect(processed).toBe(true);

    const job = db.prepare(`SELECT * FROM jobs WHERE id = 'job-fail'`).get() as any;
    expect(job.state).toBe('failed');
    expect(job.attempts).toBe(1);
  });
});
