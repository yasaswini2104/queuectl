import { getDb } from '../db/sqlite';
import { runWorkerLoop } from './worker';

async function main() {
  const db = getDb();
  const workerId = process.pid;
  try {
    await runWorkerLoop(db, workerId);
  } catch (error) {
    console.error(`Worker ${workerId} failed:`, error);
    process.exit(1);
  }
}

main();
