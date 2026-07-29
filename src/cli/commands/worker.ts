import { Command } from 'commander';
import { getDb } from '../../db/sqlite';
import { runWorkerLoop } from '../../worker/worker';

export function registerWorkerCommand(program: Command) {
  const workerCmd = program
    .command('worker')
    .description('Worker management commands');

  workerCmd
    .command('start')
    .description('Start a worker loop')
    .action(async () => {
      const db = getDb();
      const workerId = process.pid;
      try {
        await runWorkerLoop(db, workerId);
      } catch (error: any) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
      }
    });
}
