import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  appendChunk,
  assembleRecording,
  cleanupSaved,
  deleteRecording,
  getRecording,
  listRecordings,
  patchRecording,
  putRecording,
  recoverOrphans,
} from '../src/lib/database';
import { Status, type Recording } from '../src/lib/types';
const fixture = (id = 'test'): Recording => ({
  id,
  tabId: 1,
  tabTitle: 'Tab',
  createdAt: 1000,
  startedAt: 1000,
  accumulatedPausedMs: 0,
  duration: 0,
  status: Status.Recording,
  mimeType: 'audio/webm;codecs=opus',
  byteSize: 0,
  chunkCount: 0,
});
beforeEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('tab-recorder');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
});
describe('durable recording storage', () => {
  it('keeps 1.0.0 records with full URLs readable through recovery and cleanup', async () => {
    const legacy = {
      ...fixture(),
      tabUrl: 'https://example.org/watch?id=123#part',
    };
    await putRecording(legacy);
    await appendChunk(legacy.id, new Blob(['old audio']), 4000);
    await recoverOrphans();
    await cleanupSaved(1);
    expect(await getRecording(legacy.id)).toMatchObject({
      status: Status.Interrupted,
      tabUrl: legacy.tabUrl,
      byteSize: 9,
    });
    expect(await (await assembleRecording(legacy.id)).text()).toBe('old audio');
  });
  it('aborts duplicate chunk writes without changing byte counters', async () => {
    await putRecording(fixture());
    await appendChunk('test', new Blob(['first']), 4000);
    await patchRecording('test', { chunkCount: 0 });
    await expect(
      appendChunk('test', new Blob(['must not replace']), 8000),
    ).rejects.toThrow();
    expect(await getRecording('test')).toMatchObject({
      byteSize: 5,
      duration: 4000,
      chunkCount: 0,
    });
  });
  it('atomically increments metadata and reconstructs ordered chunks', async () => {
    await putRecording(fixture());
    await Promise.all([
      appendChunk('test', new Blob(['one']), 4000),
      appendChunk('test', new Blob(['two']), 8000),
      appendChunk('test', new Blob(['three']), 12000),
    ]);
    expect(await getRecording('test')).toMatchObject({
      chunkCount: 3,
      byteSize: 11,
      duration: 12000,
    });
    await patchRecording('test', { status: Status.Ready });
    const blob = await assembleRecording('test');
    expect(await blob.text()).toBe('onetwothree');
    expect(blob.type).toBe('audio/webm;codecs=opus');
  });
  it('recovers every unfinished lifecycle without inventing lost duration', async () => {
    for (const status of [Status.Recording, Status.Paused, Status.Finalizing])
      await putRecording({ ...fixture(status), status, duration: 4000 });
    await recoverOrphans();
    const rows = await listRecordings();
    expect(rows).toHaveLength(3);
    expect(
      rows.every((r) => r.status === Status.Interrupted && r.duration === 4000),
    ).toBe(true);
  });
  it('never deletes active or unsaved audio during cleanup', async () => {
    for (const status of Object.values(Status))
      await putRecording({ ...fixture(status), status, savedAt: 1000 });
    await cleanupSaved(7, [], 20 * 86400000);
    expect((await listRecordings()).map((r) => r.status)).not.toContain(
      Status.Saved,
    );
    expect(await listRecordings()).toHaveLength(5);
  });
  it('honors Never and protects pending downloads', async () => {
    await putRecording({ ...fixture(), status: Status.Saved, savedAt: 1000 });
    await cleanupSaved(0, [], 99 * 86400000);
    expect(await getRecording('test')).toBeDefined();
    await cleanupSaved(1, ['test'], 99 * 86400000);
    expect(await getRecording('test')).toBeDefined();
  });
  it('rejects deleting or exporting a live recording', async () => {
    await putRecording(fixture());
    await appendChunk('test', new Blob(['audio']), 4000);
    await expect(deleteRecording('test')).rejects.toThrow('Stop');
    await expect(assembleRecording('test')).rejects.toThrow('Stop');
  });
  it('deletes both recording metadata and chunks', async () => {
    await putRecording(fixture());
    await appendChunk('test', new Blob(['audio']), 4000);
    await patchRecording('test', { status: Status.Ready });
    await deleteRecording('test');
    expect(await getRecording('test')).toBeUndefined();
    await putRecording(fixture());
    expect(
      (await appendChunk('test', new Blob(['new']), 1000)).chunkCount,
    ).toBe(1);
  });
  it('preserves data when metadata integrity is inconsistent', async () => {
    await putRecording(fixture());
    await appendChunk('test', new Blob(['audio']), 4000);
    await patchRecording('test', { status: Status.Interrupted, byteSize: 999 });
    await expect(assembleRecording('test')).rejects.toThrow('integrity');
    expect(await getRecording('test')).toBeDefined();
  });
});
