import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob } from '../../src/queue/queue-service';
import { recoverStaleJobs } from '../../src/recovery/recovery-service';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-recovery-${Date.now()}-${Math.random()}.db`);

describe('Recovery Service', () => {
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

  it('recovers jobs from stale workers, leaves recent workers alone', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    enqueueJob(db, { id: 'job-stale', command: 'echo 1' });
    enqueueJob(db, { id: 'job-recent', command: 'echo 2' });

    // Manually claim both jobs
    db.prepare(`UPDATE jobs SET state='processing', claimed_by=999 WHERE id='job-stale'`).run();
    db.prepare(`UPDATE jobs SET state='processing', claimed_by=888 WHERE id='job-recent'`).run();

    // Insert workers: 999 is stale, 888 is recent
    db.prepare(`INSERT INTO workers (id, pid, last_seen, status) VALUES (999, 999, datetime('now', '-20 seconds'), 'active')`).run();
    db.prepare(`INSERT INTO workers (id, pid, last_seen, status) VALUES (888, 888, datetime('now'), 'active')`).run();

    const recoveredCount = recoverStaleJobs(db, 15);
    expect(recoveredCount).toBe(1);

    const staleJob = db.prepare(`SELECT * FROM jobs WHERE id = 'job-stale'`).get() as any;
    expect(staleJob.state).toBe('pending');
    expect(staleJob.claimed_by).toBeNull();

    const recentJob = db.prepare(`SELECT * FROM jobs WHERE id = 'job-recent'`).get() as any;
    expect(recentJob.state).toBe('processing');
    expect(recentJob.claimed_by).toBe(888);
  });
});
