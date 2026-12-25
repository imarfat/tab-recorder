import type {
  RecorderState,
  Settings,
  Snapshot,
  TabInfo,
  Recording,
} from './types';
export const Msg = {
  Get: 'GET_STATE',
  Start: 'START_RECORDING',
  Pause: 'PAUSE_RECORDING',
  Resume: 'RESUME_RECORDING',
  Stop: 'STOP_RECORDING',
  Reset: 'RESET',
  List: 'LIST_RECORDINGS',
  Delete: 'DELETE_RECORDING',
  Save: 'SAVE_RECORDING',
  Settings: 'SET_SETTINGS',
  State: 'STATE_CHANGED',
  Level: 'AUDIO_LEVEL',
  Export: 'EXPORT',
  Revoke: 'REVOKE',
  Abort: 'ABORT',
} as const;
export type Command =
  | {
      type:
        | typeof Msg.Get
        | typeof Msg.Pause
        | typeof Msg.Resume
        | typeof Msg.Stop
        | typeof Msg.Reset
        | typeof Msg.List;
    }
  | { type: typeof Msg.Start; tabId: number }
  | { type: typeof Msg.Delete; id: string }
  | { type: typeof Msg.Save; id: string; filename: string }
  | { type: typeof Msg.Settings; settings: Settings };
export type OffscreenCommand =
  | {
      type:
        | typeof Msg.Get
        | typeof Msg.Pause
        | typeof Msg.Resume
        | typeof Msg.Stop
        | typeof Msg.Reset;
    }
  | {
      type: typeof Msg.Start;
      streamId: string;
      tab: TabInfo;
      settings: Settings;
    }
  | { type: typeof Msg.Export; id: string }
  | { type: typeof Msg.Revoke; url: string }
  | { type: typeof Msg.Abort; tabId: number };
export type Notice =
  | { type: typeof Msg.State; state: RecorderState }
  | { type: typeof Msg.Level; level: number };
export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };
export type ResponseData = Snapshot | Recording[] | Settings | undefined;
export function isSettings(v: unknown): v is Settings {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  return (
    [96000, 128000, 192000].includes(Number(s.bitrate)) &&
    typeof s.bitrate === 'number' &&
    typeof s.includeTitle === 'boolean' &&
    [0, 1, 7, 30].includes(Number(s.cleanupDays)) &&
    typeof s.cleanupDays === 'number'
  );
}
export function isCommand(v: unknown): v is Command {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  if (
    [Msg.Get, Msg.Pause, Msg.Resume, Msg.Stop, Msg.Reset, Msg.List].some(
      (t) => t === m.type,
    )
  )
    return true;
  if (m.type === Msg.Start)
    return Number.isInteger(m.tabId) && Number(m.tabId) >= 0;
  if (m.type === Msg.Settings) return isSettings(m.settings);
  if (m.type === Msg.Delete || m.type === Msg.Save)
    return (
      typeof m.id === 'string' &&
      m.id.length > 0 &&
      m.id.length <= 64 &&
      (m.type !== Msg.Save ||
        (typeof m.filename === 'string' && m.filename.length <= 250))
    );
  return false;
}
export async function request<T = Snapshot>(
  command: Command = { type: Msg.Get },
): Promise<T> {
  const response = (await chrome.runtime.sendMessage({
    target: 'background',
    ...command,
  })) as Reply<T> | undefined;
  if (!response)
    throw new Error(
      'Tab Recorder could not respond. Close and reopen the popup.',
    );
  if (!response.ok) throw new Error(response.error);
  return response.data;
}
export async function offscreen<T = RecorderState>(
  command: OffscreenCommand,
): Promise<T> {
  const response = (await chrome.runtime.sendMessage({
    target: 'offscreen',
    ...command,
  })) as Reply<T> | undefined;
  if (!response)
    throw new Error(
      'The audio recorder is unavailable. Your stored recordings are preserved.',
    );
  if (!response.ok) throw new Error(response.error);
  return response.data;
}
