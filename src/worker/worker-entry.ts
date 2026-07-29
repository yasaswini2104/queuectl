import { getDb } from '../db/sqlite';
import { runWorkerLoop } from './worker';

async function main() {
  const db = getDb();
  const workerId = process.pid;

  db.prepare(`
    INSERT OR REPLACE INTO workers (id, pid, last_seen, status)
    VALUES (?, ?, datetime('now'), 'active')
  `).run(workerId, workerId);

  try {
    await runWorkerLoop(db, workerId);
  } catch (error) {
    console.error(`Worker ${workerId} failed:`, error);
    process.exit(1);
  }
}

main();
