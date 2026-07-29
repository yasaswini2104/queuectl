import { Command } from 'commander';
import { getDb } from '../../db/sqlite';
import { listJobsByState, retryDeadJob } from '../../queue/queue-service';

export function registerDlqCommand(program: Command) {
  const dlqCmd = program
    .command('dlq')
    .description('Manage the Dead Letter Queue (DLQ)');

  dlqCmd
    .command('list')
    .description('List jobs in the DLQ')
    .option('--json', 'Output as JSON')
    .action((options: { json?: boolean }) => {
      const db = getDb();
      try {
        const deadJobs = listJobsByState(db, 'dead');
        
        if (options.json) {
          console.log(JSON.stringify(deadJobs, null, 2));
        } else {
          console.error(
            'ID'.padEnd(20) + ' | ' + 
            'Command'.padEnd(30) + ' | ' + 
            'Attempts'.padEnd(10) + ' | ' + 
            'Updated At'
          );
          console.error(''.padEnd(80, '-'));
          for (const job of deadJobs) {
            console.error(
              job.id.padEnd(20) + ' | ' + 
              (job.command.length > 30 ? job.command.substring(0, 27) + '...' : job.command).padEnd(30) + ' | ' + 
              job.attempts.toString().padEnd(10) + ' | ' + 
              job.updated_at
            );
          }
        }
      } catch (error: any) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
      }
    });

  dlqCmd
    .command('retry <id>')
    .description('Retry a specific dead job')
    .action((id: string) => {
      const db = getDb();
      try {
        retryDeadJob(db, id);
        console.error(`Job ${id} re-queued`);
        process.exit(0);
      } catch (error: any) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
      }
    });
}
