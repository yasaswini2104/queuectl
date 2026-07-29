import { Command } from 'commander';
import { getDb } from '../../db/sqlite';
import { runWorkerLoop } from '../../worker/worker';
import { spawnWorkers } from '../../worker/worker-manager';

export function registerWorkerCommand(program: Command) {
  const workerCmd = program
    .command('worker')
    .description('Worker management commands');

  workerCmd
    .command('start')
    .description('Start a worker loop')
    .option('-c, --count <n>', 'Number of worker processes', '1')
    .action(async (options: { count: string }) => {
      const dbPath = process.env.QUEUECTL_DB || './queue.db';
      const count = parseInt(options.count, 10);
      const db = getDb();
      const workerId = process.pid;

      if (count > 1) {
        const children = spawnWorkers(count - 1, dbPath);
        
        const shutdown = () => {
          for (const child of children) {
            child.kill('SIGINT');
          }
          process.exit(0);
        };
        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
      }

      db.prepare(`
        INSERT OR REPLACE INTO workers (id, pid, last_seen, status)
        VALUES (?, ?, datetime('now'), 'active')
      `).run(workerId, workerId);

      try {
        await runWorkerLoop(db, workerId);
      } catch (error: any) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
      }
    });
}
