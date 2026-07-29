import { Command } from 'commander';
import { getDb } from '../../db/sqlite';
import { enqueueJob } from '../../queue/queue-service';

export function registerEnqueueCommand(program: Command) {
  program
    .command('enqueue <json...>')
    .description('Enqueue a new job from a JSON string')
    .action((jsonArgs: string[]) => {
      const jsonStr = jsonArgs.join(' ');
      let input;
      try {
        input = JSON.parse(jsonStr);
      } catch (e) {
        console.error('Error: Invalid JSON argument');
        process.exit(1);
      }

      if (!input || typeof input !== 'object' || typeof input.id !== 'string' || typeof input.command !== 'string') {
        console.error('Error: JSON must contain "id" and "command" string fields');
        process.exit(1);
      }

      try {
        const db = getDb();
        enqueueJob(db, input);
        console.error(`Enqueued job ${input.id}`);
        process.exit(0);
      } catch (error: any) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
      }
    });
}
