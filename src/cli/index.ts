#!/usr/bin/env node
import { Command } from 'commander';
import { registerEnqueueCommand } from './commands/enqueue';

const program = new Command();

program
  .name('queuectl')
  .description('Queue management CLI')
  .version('0.1.0');

registerEnqueueCommand(program);

program.parse(process.argv);
