export const Phase = {
  Idle: 'idle',
  Starting: 'starting',
  Recording: 'recording',
  Paused: 'paused',
  Stopping: 'stopping',
  Finalizing: 'finalizing',
  Ready: 'ready',
  Error: 'error',
} as const;
export type Phase = (typeof Phase)[keyof typeof Phase];
export const Status = {
  Recording: 'recording',
  Paused: 'paused',
  Finalizing: 'finalizing',
  Ready: 'ready',
  Interrupted: 'interrupted',
  Saved: 'saved',
} as const;
export type Status = (typeof Status)[keyof typeof Status];
export interface TabInfo {
  id: number;
  title: string;
  url?: string;
}
export interface Recording {
  id: string;
  tabId: number;
  tabTitle: string;
  tabUrl?: string;
  createdAt: number;
  startedAt: number;
  endedAt?: number;
  pauseStartedAt?: number;
  accumulatedPausedMs: number;
  duration: number;
  mimeType: string;
  status: Status;
  byteSize: number;
  chunkCount: number;
  savedAt?: number;
  warning?: string;
}
export type RecorderState =
  | { phase: 'idle' }
  | { phase: 'starting'; tab: TabInfo }
  | {
      phase: 'recording' | 'paused' | 'stopping' | 'finalizing' | 'ready';
      recording: Recording;
    }
  | { phase: 'error'; message: string; recording?: Recording };
export interface Settings {
  bitrate: 96000 | 128000 | 192000;
  includeTitle: boolean;
  cleanupDays: 0 | 1 | 7 | 30;
}
export const defaultSettings: Settings = {
  bitrate: 128000,
  includeTitle: true,
  cleanupDays: 7,
};
export const activeStatuses: Status[] = [
  Status.Recording,
  Status.Paused,
  Status.Finalizing,
];
export const busyPhases: Phase[] = [
  Phase.Starting,
  Phase.Recording,
  Phase.Paused,
  Phase.Stopping,
  Phase.Finalizing,
];
export interface Snapshot {
  state: RecorderState;
  tab?: TabInfo;
  settings: Settings;
  recent?: Recording;
}
