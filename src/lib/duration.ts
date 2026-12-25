import { Status, type Recording } from './types';
export function elapsed(r: Recording, now = Date.now()): number {
  if (
    ![Status.Recording, Status.Paused].includes(
      r.status as 'recording' | 'paused',
    )
  )
    return r.duration;
  return Math.max(
    0,
    (r.pauseStartedAt ?? now) - r.startedAt - r.accumulatedPausedMs,
  );
}
export function duration(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return s >= 3600
    ? `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
    : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}
export function size(bytes: number): string {
  return bytes < 1_000_000
    ? `${(bytes / 1000).toFixed(1)} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
