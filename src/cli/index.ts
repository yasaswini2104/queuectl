#!/usr/bin/env node
import { Command } from 'commander';

const program = new Command();

program
  .name('queuectl')
  .description('Queue management CLI')
  .version('0.1.0');

program.parse(process.argv);
