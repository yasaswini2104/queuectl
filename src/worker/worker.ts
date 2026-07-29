import { Database } from 'better-sqlite3';
import { claimJob, completeJob, failJob } from '../queue/queue-service';
import { recoverStaleJobs } from '../recovery/recovery-service';
import { execSync } from 'child_process';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function processOneJob(db: Database, workerId: number): boolean {
  const job = claimJob(db, workerId);
  if (!job) {
    return false;
  }

  console.error(`[Worker ${workerId}] Started processing job ${job.id}`);
  try {
    // We use execSync here because it blocks the worker loop until the command finishes,
    // automatically spawns a shell to parse the command string, and throws an Error
    // if the exit code is non-zero, making success/failure handling straightforward.
    execSync(job.command, { stdio: 'ignore' });
    completeJob(db, job.id);
    console.error(`[Worker ${workerId}] Completed job ${job.id}`);
  } catch (error: any) {
    failJob(db, job.id);
    console.error(`[Worker ${workerId}] Failed job ${job.id}: ${error.message}`);
  }

  return true;
}

export async function runWorkerLoop(db: Database, workerId: number, pollIntervalMs = 1000): Promise<void> {
  console.error(`[Worker ${workerId}] Starting worker loop...`);

  // Heartbeat loop
  /*
   * Known Limitation:
   * We use execSync for job execution which blocks the main thread.
   * If a job takes a long time, the event loop is blocked and this heartbeat
   * will NOT fire during that window. If it exceeds the stale threshold, 
   * the worker might be falsely assumed dead and its jobs recovered by others.
   */
  const heartbeatTimer = setInterval(() => {
    db.prepare(`UPDATE workers SET last_seen = datetime('now') WHERE id = ?`).run(workerId);
  }, 5000);

  // Recovery loop
  const recoveryTimer = setInterval(() => {
    try {
      const recovered = recoverStaleJobs(db, 15);
      if (recovered > 0) {
        console.error(`[Worker ${workerId}] Recovered ${recovered} stale jobs`);
      }
    } catch (e) {}
  }, 10000);

  // Synchronous exit handler
  process.on('exit', () => {
    try {
      db.prepare(`UPDATE workers SET status = 'dead' WHERE id = ?`).run(workerId);
    } catch (e) {}
  });

  while (true) {
    const processed = processOneJob(db, workerId);
    if (!processed) {
      await sleep(pollIntervalMs);
    }
  }
}
