import { openDB, type DBSchema } from 'idb';
import { activeStatuses, Status, type Recording } from './types';

interface Chunk {
  recordingId: string;
  sequence: number;
  blob: Blob;
  timestamp: number;
}
interface RecorderDB extends DBSchema {
  recordings: { key: string; value: Recording };
  recordingChunks: {
    key: [string, number];
    value: Chunk;
    indexes: { recordingId: string };
  };
}
const database = () =>
  openDB<RecorderDB>('tab-recorder', 1, {
    upgrade(db) {
      db.createObjectStore('recordings', { keyPath: 'id' });
      db.createObjectStore('recordingChunks', {
        keyPath: ['recordingId', 'sequence'],
      }).createIndex('recordingId', 'recordingId');
    },
  });
export async function listRecordings(): Promise<Recording[]> {
  const db = await database();
  try {
    return (await db.getAll('recordings')).sort(
      (a, b) => b.createdAt - a.createdAt,
    );
  } finally {
    db.close();
  }
}
export async function getRecording(id: string): Promise<Recording | undefined> {
  const db = await database();
  try {
    return await db.get('recordings', id);
  } finally {
    db.close();
  }
}
export async function putRecording(recording: Recording): Promise<void> {
  const db = await database();
  try {
    await db.put('recordings', recording);
  } finally {
    db.close();
  }
}
export async function patchRecording(
  id: string,
  patch: Partial<Recording>,
): Promise<Recording> {
  const db = await database();
  try {
    const tx = db.transaction('recordings', 'readwrite', {
      durability: 'strict',
    });
    void tx.done.catch(() => {}); // Request failure and transaction abort reject separately.
    const r = await tx.store.get(id);
    if (!r) throw new Error('Recording no longer exists.');
    const next = { ...r, ...patch, id };
    await tx.store.put(next);
    await tx.done;
    return next;
  } finally {
    db.close();
  }
}
export async function appendChunk(
  id: string,
  blob: Blob,
  duration: number,
): Promise<Recording> {
  const db = await database();
  try {
    // Blob and metadata commit atomically; sequence numbers never advance on a failed write.
    const tx = db.transaction(['recordings', 'recordingChunks'], 'readwrite', {
      durability: 'strict',
    });
    void tx.done.catch(() => {});
    const store = tx.objectStore('recordings');
    const r = await store.get(id);
    if (!r) throw new Error('Recording metadata is missing.');
    await tx.objectStore('recordingChunks').add({
      recordingId: id,
      sequence: r.chunkCount,
      blob,
      timestamp: Date.now(),
    });
    const next = {
      ...r,
      duration,
      byteSize: r.byteSize + blob.size,
      chunkCount: r.chunkCount + 1,
    };
    await store.put(next);
    await tx.done;
    return next;
  } finally {
    db.close();
  }
}
export async function assembleRecording(id: string): Promise<Blob> {
  const db = await database();
  try {
    const r = await db.get('recordings', id);
    if (!r || r.byteSize === 0)
      throw new Error('No audio was stored for this recording.');
    if (activeStatuses.includes(r.status))
      throw new Error('Stop this recording before saving it.');
    const parts: Blob[] = [];
    const tx = db.transaction('recordingChunks');
    void tx.done.catch(() => {});
    let cursor = await tx.store.openCursor(
      IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]),
    );
    while (cursor) {
      if (cursor.value.sequence !== parts.length)
        throw new Error(
          'Recording chunks are incomplete. The original data has been preserved.',
        );
      parts.push(cursor.value.blob);
      cursor = await cursor.continue();
    }
    await tx.done;
    const blob = new Blob(parts, { type: r.mimeType });
    if (parts.length !== r.chunkCount || blob.size !== r.byteSize)
      throw new Error(
        'Recording integrity check failed. Original data is preserved.',
      );
    // Blob composition references encoded chunks; never decode/copy into a giant ArrayBuffer.
    return blob;
  } finally {
    db.close();
  }
}
export async function deleteRecording(id: string): Promise<void> {
  const db = await database();
  try {
    const tx = db.transaction(['recordings', 'recordingChunks'], 'readwrite');
    void tx.done.catch(() => {});
    const r = await tx.objectStore('recordings').get(id);
    if (r && activeStatuses.includes(r.status))
      throw new Error('Stop this recording before deleting it.');
    await tx
      .objectStore('recordingChunks')
      .delete(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]));
    await tx.objectStore('recordings').delete(id);
    await tx.done;
  } finally {
    db.close();
  }
}
export async function recoverOrphans(): Promise<void> {
  for (const r of await listRecordings()) {
    if (activeStatuses.includes(r.status)) {
      await patchRecording(r.id, {
        status: Status.Interrupted,
        endedAt: r.startedAt + r.duration + r.accumulatedPausedMs,
        pauseStartedAt: undefined,
        warning:
          'Recording was interrupted. Audio committed to this device is available below; the last few seconds may be missing.',
      });
    }
  }
}
export async function cleanupSaved(
  days: number,
  protectedIds: string[] = [],
  now = Date.now(),
): Promise<void> {
  if (!days) return;
  for (const r of await listRecordings()) {
    if (
      r.status === Status.Saved &&
      r.savedAt &&
      r.savedAt < now - days * 86_400_000 &&
      !protectedIds.includes(r.id)
    )
      await deleteRecording(r.id);
  }
}
