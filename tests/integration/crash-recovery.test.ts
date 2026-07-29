import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob } from '../../src/queue/queue-service';
import { spawnWorkers } from '../../src/worker/worker-manager';
import { ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-crash-${Date.now()}-${Math.random()}.db`);

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('Crash Recovery (Integration)', () => {
  let dbPath: string;
  let db: any;
  let children: ChildProcess[] = [];

  afterEach(() => {
    for (const child of children) {
      if (!child.killed) child.kill('SIGKILL');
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

  it('recovers jobs from a SIGKILLed worker using a second worker', async () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    // Enqueue a job with a command that blocks for 5 seconds
    enqueueJob(db, { id: 'job-crash', command: 'node -e "setTimeout(()=>{}, 5000)"' });

    // Spawn first worker
    const worker1 = spawnWorkers(1, dbPath)[0];
    children.push(worker1);

    // Wait until it claims the job
    let claimed = false;
    for (let i = 0; i < 20; i++) {
      const job = db.prepare(`SELECT * FROM jobs WHERE id = 'job-crash'`).get() as any;
      if (job.state === 'processing') {
        claimed = true;
        break;
      }
      await sleep(100);
    }
    expect(claimed).toBe(true);

    // Wait 1 second to ensure it's mid-execution
    await sleep(1000);

    // Brutally kill the first worker mid-execution (SIGKILL bypasses cleanup handlers)
    worker1.kill('SIGKILL');

    // Spawn a second worker
    const worker2 = spawnWorkers(1, dbPath)[0];
    children.push(worker2);

    // We let time pass naturally.
    // Worker 1 is dead, so it won't heartbeat. After 15 seconds its row becomes stale.
    // Worker 2 runs recovery check every 10 seconds.
    // Once recovered, Worker 2 claims it and executes it (takes 5s).
    // Total wait time should be bounded around 35s.
    let completed = false;
    // We wait up to 40 seconds just to be extremely safe. 80 * 500ms = 40s.
    for (let i = 0; i < 80; i++) {
      const job = db.prepare(`SELECT * FROM jobs WHERE id = 'job-crash'`).get() as any;
      if (job.state === 'completed') {
        completed = true;
        break;
      }
      await sleep(500);
    }
    expect(completed).toBe(true);
  }, 45000); // 45s timeout for this test
});
