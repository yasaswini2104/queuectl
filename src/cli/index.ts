#!/usr/bin/env node
import { Command } from 'commander';
import { registerEnqueueCommand } from './commands/enqueue';
import { registerWorkerCommand } from './commands/worker';
import { registerDlqCommand } from './commands/dlq';

const program = new Command();

program
  .name('queuectl')
  .description('Queue management CLI')
  .version('0.1.0');

registerEnqueueCommand(program);
registerWorkerCommand(program);
registerDlqCommand(program);

program.parse(process.argv);
