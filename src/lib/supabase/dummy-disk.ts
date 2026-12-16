import fs from 'node:fs';
import path from 'node:path';
import { DUMMY_SEED_VERSION, getDummyState } from './dummy-store';

const DISK_FILE = path.join('/tmp', `wacrm-local-state-v${DUMMY_SEED_VERSION}.json`);

const g = globalThis as unknown as {
  __wacrmDummyDiskLoaded?: boolean;
  __wacrmDummyPersist?: () => void;
};

function canUseDisk(): boolean {
  return (
    typeof window === 'undefined' &&
    process.env.VITEST !== 'true' &&
    process.env.NODE_ENV !== 'test'
  );
}

export function persistDummyStateToDisk(): void {
  if (!canUseDisk()) return;
  try {
    const state = getDummyState();
    const payload = JSON.stringify({
      version: DUMMY_SEED_VERSION,
      seq: state.seq,
      tables: state.tables,
      widgetConfigs: state.widgetConfigs,
    });
    const tmpFile = `${DISK_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, payload, 'utf8');
    fs.renameSync(tmpFile, DISK_FILE);
  } catch {
    // Best-effort local persistence; ignore disk write errors.
  }
}

export function ensureDummyDiskPersistence(): void {
  if (!canUseDisk()) return;

  if (!g.__wacrmDummyPersist) {
    g.__wacrmDummyPersist = persistDummyStateToDisk;
  }

  if (g.__wacrmDummyDiskLoaded) return;
  g.__wacrmDummyDiskLoaded = true;

  try {
    if (!fs.existsSync(DISK_FILE)) return;
    const raw = fs.readFileSync(DISK_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      version?: number;
      seq?: number;
      tables?: Record<string, Record<string, unknown>[]>;
      widgetConfigs?: Record<string, Record<string, unknown>>;
    };
    if (!parsed || parsed.version !== DUMMY_SEED_VERSION || !parsed.tables) return;
    const state = getDummyState();
    for (const [table, rows] of Object.entries(parsed.tables)) {
      if (Array.isArray(rows)) {
        state.tables[table] = rows;
      }
    }
    if (parsed.widgetConfigs && typeof parsed.widgetConfigs === 'object') {
      state.widgetConfigs = { ...state.widgetConfigs, ...parsed.widgetConfigs };
    }
    if (typeof parsed.seq === 'number' && Number.isFinite(parsed.seq)) {
      state.seq = Math.max(state.seq, parsed.seq);
    }
  } catch {
    // Ignore corrupt cache and continue with fresh seed state.
  }
}

ensureDummyDiskPersistence();
