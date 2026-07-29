import { Database } from 'better-sqlite3';
import { claimJob, completeJob, failJob } from '../queue/queue-service';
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
  while (true) {
    const processed = processOneJob(db, workerId);
    if (!processed) {
      await sleep(pollIntervalMs);
    }
  }
}
