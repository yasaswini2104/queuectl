import { fork, ChildProcess } from 'child_process';
import path from 'path';
import { getDb } from '../db/sqlite';

export function spawnWorkers(count: number, dbPath: string): ChildProcess[] {
  const children: ChildProcess[] = [];
  const db = getDb(dbPath);
  
  const ext = __filename.endsWith('.ts') ? '.ts' : '.js';
  const entryFile = path.join(__dirname, `worker-entry${ext}`);
  
  const execArgv = ext === '.ts' ? ['--import', 'tsx'] : [];
  
  for (let i = 0; i < count; i++) {
    const child = fork(entryFile, [], {
      env: { ...process.env, QUEUECTL_DB: dbPath },
      execArgv
    });
    
    if (child.pid) {
      db.prepare(`
        INSERT OR REPLACE INTO workers (id, pid, last_seen, status)
        VALUES (?, ?, datetime('now'), 'active')
      `).run(child.pid, child.pid);
    }
    
    children.push(child);
  }
  
  return children;
}
