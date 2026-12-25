import { describe, expect, it } from 'vitest';
import { duration, elapsed } from '../src/lib/duration';
import { exportFilename, filename, sanitize } from '../src/lib/filenames';
import { isCommand, isSettings, Msg } from '../src/lib/messages';
import { transition } from '../src/lib/recorder-state';
import { requireCapturableTab } from '../src/lib/tab-access';
import {
  defaultSettings,
  Phase,
  Status,
  type Recording,
} from '../src/lib/types';
export function fixture(): Recording {
  return {
    id: 'test',
    tabId: 1,
    tabTitle: 'A useful lecture',
    createdAt: 1000,
    startedAt: 1000,
    accumulatedPausedMs: 0,
    duration: 0,
    status: Status.Recording,
    mimeType: 'audio/webm;codecs=opus',
    byteSize: 0,
    chunkCount: 0,
  };
}
describe('tab access with minimal permissions', () => {
  it('accepts a granted regular website', () => {
    expect(
      requireCapturableTab(
        { id: 1, title: 'Tab', url: 'https://example.com' },
        1,
      ).id,
    ).toBe(1);
  });
  it('rejects hidden URLs without adding broad tabs permission', () => {
    expect(() => requireCapturableTab({ id: 1, title: 'Tab' }, 1)).toThrow(
      'Tab access is unavailable',
    );
  });
  it('rejects changed tabs and unsupported origins', () => {
    expect(() =>
      requireCapturableTab(
        { id: 2, title: 'Tab', url: 'https://example.com' },
        1,
      ),
    ).toThrow('active tab changed');
    for (const url of [
      'chrome://settings',
      'chrome-extension://abc/page.html',
      'file:///audio.html',
      'https://chromewebstore.google.com/detail/abc',
      'https://chrome.google.com/webstore/item',
    ]) {
      expect(() =>
        requireCapturableTab({ id: 1, title: 'Tab', url }, 1),
      ).toThrow('Chrome does not allow');
    }
  });
});
describe('timestamp-based duration', () => {
  it('survives delayed ticks and a reopened popup', () => {
    expect(elapsed(fixture(), 3_666_000)).toBe(3_665_000);
  });
  it('freezes while paused and subtracts completed pauses', () => {
    const r = {
      ...fixture(),
      status: Status.Paused,
      pauseStartedAt: 11_000,
      accumulatedPausedMs: 2000,
    };
    expect(elapsed(r, 50_000)).toBe(8000);
    expect(
      elapsed(
        {
          ...r,
          status: Status.Recording,
          pauseStartedAt: undefined,
          accumulatedPausedMs: 7000,
        },
        21_000,
      ),
    ).toBe(13000);
  });
  it('uses durable duration for recovered/finished recordings', () => {
    expect(
      elapsed(
        { ...fixture(), status: Status.Interrupted, duration: 4000 },
        999999,
      ),
    ).toBe(4000);
  });
  it.each([
    [0, '00:00'],
    [74000, '01:14'],
    [3807000, '01:03:27'],
    [-1, '00:00'],
  ])('formats %s', (ms, text) => expect(duration(Number(ms))).toBe(text));
});
describe('safe, honest filenames', () => {
  it('removes separators and Windows reserved characters', () => {
    expect(sanitize('a/b\\c:d*e?f"g<h>i|j')).toBe('a b c d e f g h i j');
  });
  it('handles reserved names, trailing dots, blanks, and long titles', () => {
    expect(sanitize('CON')).toBe('_CON');
    expect(sanitize('NUL.txt')).toBe('_NUL.txt');
    expect(sanitize('abc... ')).toBe('abc');
    expect(sanitize('')).toBe('Tab Recording');
    expect(sanitize('x'.repeat(300)).length).toBe(140);
    expect(
      new TextEncoder().encode(sanitize('音'.repeat(200))).length,
    ).toBeLessThanOrEqual(180);
  });
  it('always exports a WebM extension', () => {
    expect(exportFilename('music.mp3')).toBe('music.mp3.webm');
  });
  it('honors title preference', () => {
    expect(filename({ ...fixture(), tabTitle: '' }, defaultSettings)).toMatch(
      /^Tab Recording - /,
    );
    expect(filename(fixture(), defaultSettings)).toContain('A useful lecture');
    expect(
      filename(fixture(), { ...defaultSettings, includeTitle: false }),
    ).toMatch(/^Tab Recording - .*\.webm$/);
  });
  it('keeps the date suffix when a long default filename is exported', () => {
    const name = filename(
      { ...fixture(), tabTitle: '音'.repeat(200) },
      defaultSettings,
    );
    expect(exportFilename(name)).toBe(name);
  });
});
describe('strict commands and transitions', () => {
  it('rejects double starts and pause from idle', () => {
    expect(() =>
      transition(
        { phase: Phase.Starting, tab: { id: 1, title: 'Tab' } },
        { phase: Phase.Starting, tab: { id: 1, title: 'Tab' } },
      ),
    ).toThrow();
    expect(() =>
      transition(
        { phase: Phase.Idle },
        { phase: Phase.Paused, recording: fixture() },
      ),
    ).toThrow();
  });
  it('allows the normal pause and finalization lifecycle', () => {
    let s = transition(
      { phase: Phase.Idle },
      { phase: Phase.Starting, tab: { id: 1, title: 'Tab' } },
    );
    for (const phase of [
      Phase.Recording,
      Phase.Paused,
      Phase.Recording,
      Phase.Stopping,
      Phase.Finalizing,
      Phase.Ready,
    ])
      s = transition(s, { phase, recording: fixture() });
    expect(s.phase).toBe(Phase.Ready);
  });
  it('validates all command payloads before dispatch', () => {
    expect(isCommand({ type: Msg.Start, tabId: 4 })).toBe(true);
    for (const value of [
      null,
      {},
      { type: 'UNKNOWN' },
      { type: Msg.Start, tabId: -1 },
      { type: Msg.Start, tabId: '4' },
      { type: Msg.Save, id: 'x' },
    ])
      expect(isCommand(value)).toBe(false);
    expect(isSettings(defaultSettings)).toBe(true);
    expect(isSettings({ ...defaultSettings, bitrate: '128000' })).toBe(false);
    expect(isSettings({ ...defaultSettings, cleanupDays: 2 })).toBe(false);
  });
});
