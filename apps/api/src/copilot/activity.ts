import { type Activity, type ActivityStep, stepDetail, stepLabel } from '@one-inbox/shared';
import type { ProcessProgress } from '../inbox/inbox.service.js';

/** The activity after one more progress event. */
export function applyProgress(activity: Activity, progress: ProcessProgress): Activity {
  if (progress.phase === 'reading') {
    const audio = progress.kind === 'audio';
    return withStep(activity, {
      id: `read-${progress.kind}`,
      label: audio ? 'Listen to the voice note' : 'Read the photo',
      detail: null,
      status: progress.done ? 'done' : 'running',
    });
  }
  if (progress.tool === 'finish') return activity;
  if (progress.phase === 'start') {
    return withStep(activity, { id: progress.id, label: stepLabel(progress.tool, progress.input), detail: null, status: 'running' });
  }
  const { entry } = progress;
  return withStep(activity, {
    id: progress.id,
    label: stepLabel(entry.tool, entry.input),
    detail: stepDetail(entry),
    status: entry.error ? 'failed' : 'done',
  });
}

function withStep(activity: Activity, step: ActivityStep): Activity {
  const known = activity.steps.some((s) => s.id === step.id);
  return { ...activity, steps: known ? activity.steps.map((s) => (s.id === step.id ? step : s)) : [...activity.steps, step] };
}
