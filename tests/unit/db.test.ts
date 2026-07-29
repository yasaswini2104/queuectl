import { describe, it, expect, afterEach } from 'vitest';
import { getDb } from '../../src/db/sqlite';
import fs from 'fs';
import path from 'path';
import os from 'os';

const tempDbPath = path.join(os.tmpdir(), `queuectl-test-${Date.now()}.db`);

describe('Database Setup', () => {
  afterEach(() => {
    const filesToCleanup = [
      tempDbPath,
      `${tempDbPath}-wal`,
      `${tempDbPath}-shm`
    ];
    for (const file of filesToCleanup) {
      if (fs.existsSync(file)) {
        try {
          fs.unlinkSync(file);
        } catch (e) {
          // ignore cleanup errors
        }
      }
    }
  });

  it('should initialize the database with correct schema and PRAGMAs', () => {
    const db = getDb(tempDbPath);

    // Verify WAL mode
    const journalMode = db.pragma('journal_mode', { simple: true });
    expect(journalMode).toBe('wal');

    // Verify tables exist
    const tables = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name IN ('jobs', 'workers', 'config');
    `).all() as { name: string }[];
    
    const tableNames = tables.map(t => t.name);
    expect(tableNames).toContain('jobs');
    expect(tableNames).toContain('workers');
    expect(tableNames).toContain('config');
    expect(tableNames.length).toBe(3);

    db.close();
  });
});
