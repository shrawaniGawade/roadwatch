export type QueuedWrite = {
  id: string;
  path: string;
  method: string;
  body: unknown;
  queuedAt: string;
};

const STORAGE_KEY = 'rw-offline-queue';

function readAll(): QueuedWrite[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // Corrupt or blocked storage: treat as an empty queue rather than throwing.
    return [];
  }
}

function writeAll(items: QueuedWrite[]) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: the write is lost from the queue, same as if it
    // had never been queued. Callers should not assume persistence is guaranteed.
  }
}

/**
 * Minimal offline write queue: durable only across a browser session via
 * localStorage, not a server-acknowledged outbox. It never touches evidence
 * bytes or auth tokens — only small JSON write bodies a caller explicitly queues.
 *
 * This is infrastructure, not yet wired into every mutation in the application;
 * see the frontend completion report for which call sites still write directly.
 */
export function enqueueWrite(path: string, method: string, body: unknown): QueuedWrite {
  const entry: QueuedWrite = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    path,
    method,
    body,
    queuedAt: new Date().toISOString(),
  };
  writeAll([...readAll(), entry]);
  return entry;
}

export function listQueuedWrites(): QueuedWrite[] {
  return readAll();
}

export function removeQueuedWrite(id: string) {
  writeAll(readAll().filter((item) => item.id !== id));
}

export function clearQueuedWrites() {
  writeAll([]);
}

/**
 * Replays queued writes in the order they were queued, using the given sender
 * (normally the app's `write()` helper). Stops at the first failure so later
 * writes that may depend on an earlier one are not applied out of order, and
 * returns how many were successfully sent and removed from the queue.
 */
export async function flushQueuedWrites(
  send: (path: string, body: unknown, method: string) => Promise<unknown>,
): Promise<{ sent: number; remaining: number }> {
  const items = readAll();
  let sent = 0;
  for (const item of items) {
    try {
      await send(item.path, item.body, item.method);
      removeQueuedWrite(item.id);
      sent++;
    } catch {
      break;
    }
  }
  return { sent, remaining: readAll().length };
}
