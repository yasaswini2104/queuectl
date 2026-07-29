import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import { enqueueJob } from '../../src/queue/queue-service';
import fs from 'fs';
import path from 'path';
import os from 'os';

const getTempDbPath = () => path.join(os.tmpdir(), `queuectl-test-${Date.now()}-${Math.random()}.db`);

describe('Queue Service - enqueueJob', () => {
  let dbPath: string;
  let db: any;

  afterEach(() => {
    if (db) {
      db.close();
    }
    const filesToCleanup = [dbPath, `${dbPath}-wal`, `${dbPath}-shm`];
    for (const file of filesToCleanup) {
      if (file && fs.existsSync(file)) {
        try {
          fs.unlinkSync(file);
        } catch (e) {}
      }
    }
  });

  it('inserts a row with correct defaults when config table is empty', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    const job = enqueueJob(db, { id: 'job-1', command: 'echo hello' });
    expect(job.id).toBe('job-1');
    expect(job.command).toBe('echo hello');
    expect(job.state).toBe('pending');
    expect(job.attempts).toBe(0);
    expect(job.max_retries).toBe(3);
    expect(job.backoff_base).toBe(2);
    expect(job.next_run_at).toBeNull();
    expect(job.claimed_by).toBeNull();
    expect(job.created_at).toBeDefined();
    expect(job.updated_at).toBeDefined();
    expect(typeof job.created_at).toBe('string');
  });

  it('picks up custom config values when config table has max-retries and backoff-base rows', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    db.exec(`
      INSERT INTO config (key, value) VALUES ('max-retries', '5');
      INSERT INTO config (key, value) VALUES ('backoff-base', '10');
    `);

    const job = enqueueJob(db, { id: 'job-2', command: 'echo custom' });
    expect(job.max_retries).toBe(5);
    expect(job.backoff_base).toBe(10);
  });

  it('throws when calling enqueueJob twice with the same id', () => {
    dbPath = getTempDbPath();
    db = getDb(dbPath);

    enqueueJob(db, { id: 'job-dup', command: 'echo 1' });
    
    expect(() => {
      enqueueJob(db, { id: 'job-dup', command: 'echo 2' });
    }).toThrow('Job with id job-dup already exists');
  });
});
