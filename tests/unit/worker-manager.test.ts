import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob } from '../../src/queue/queue-service';
import { spawnWorkers } from '../../src/worker/worker-manager';
import { ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-manager-${Date.now()}-${Math.random()}.db`);

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('Worker Manager', () => {
  let dbPath: string;
  let db: any;
  let children: ChildProcess[] = [];

  afterEach(() => {
    for (const child of children) {
      if (!child.killed) {
        child.kill('SIGKILL');
      }
    }
    children = [];

    if (db) db.close();
    const filesToCleanup = [dbPath, `${dbPath}-wal`, `${dbPath}-shm`];
    for (const file of filesToCleanup) {
      if (file && fs.existsSync(file)) {
        try { fs.unlinkSync(file); } catch (e) {}
      }
    }
  });

  it('processes jobs concurrently with multiple workers', async () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    // Enqueue 20 jobs
    for (let i = 0; i < 20; i++) {
      enqueueJob(db, { id: `job-${i}`, command: 'node -e "console.log(1)"' });
    }

    // Spawn 4 workers
    children = spawnWorkers(4, dbPath);

    // Assert rows were created in workers table
    const workerRows = db.prepare(`SELECT * FROM workers`).all();
    expect(workerRows.length).toBe(4);

    // Poll until all jobs are completed or dead
    let allDone = false;
    for (let i = 0; i < 30; i++) { // wait up to 15 seconds (30 * 500ms)
      const pendingJobs = db.prepare(`SELECT count(*) as count FROM jobs WHERE state IN ('pending', 'processing', 'failed')`).get() as { count: number };
      if (pendingJobs.count === 0) {
        allDone = true;
        break;
      }
      await sleep(500);
    }

    expect(allDone).toBe(true);

    const completedJobs = db.prepare(`SELECT count(*) as count FROM jobs WHERE state = 'completed'`).get() as { count: number };
    expect(completedJobs.count).toBe(20);

    const allJobs = db.prepare(`SELECT claimed_by FROM jobs`).all() as { claimed_by: number }[];
    const uniqueClaimers = new Set(allJobs.map(j => j.claimed_by));
    
    // We expect jobs to be distributed among the 4 workers, so >1 unique claimers
    expect(uniqueClaimers.size).toBeGreaterThan(1);
    
    for (const job of allJobs) {
      expect(job.claimed_by).not.toBeNull();
    }
  }, 20000); // 20s timeout for this intensive test
});
