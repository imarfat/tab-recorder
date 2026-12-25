import { Phase, type RecorderState } from './types';
const allowed: Record<Phase, Phase[]> = {
  idle: [Phase.Starting],
  starting: [Phase.Recording, Phase.Error],
  recording: [Phase.Paused, Phase.Stopping, Phase.Error],
  paused: [Phase.Recording, Phase.Stopping, Phase.Error],
  stopping: [Phase.Finalizing, Phase.Error],
  finalizing: [Phase.Ready, Phase.Error],
  ready: [Phase.Starting, Phase.Idle],
  error: [Phase.Starting, Phase.Idle],
};
export function transition(
  current: RecorderState,
  next: RecorderState,
): RecorderState {
  if (!allowed[current.phase].includes(next.phase))
    throw new Error(`Cannot ${next.phase} while ${current.phase}.`);
  return next;
}
