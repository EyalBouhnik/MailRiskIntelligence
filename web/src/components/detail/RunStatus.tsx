/** What is happening to this email, or what went wrong and what can be done. */
import type { ProcessingRunView, ProcessingStatus } from '@mri/contracts';
import type { ReactNode } from 'react';
import { humanize, plural } from '../format.js';
import { Notice } from '../ui/Feedback.js';
import { Icon } from '../ui/icons.js';

const STEPS: { status: ProcessingStatus; label: string }[] = [
  { status: 'queued', label: 'Queued' },
  { status: 'extracting', label: 'Extracting information' },
  { status: 'assessing', label: 'Assessing risk' },
];

function Steps({ status }: { status: ProcessingStatus }) {
  const active = STEPS.findIndex((step) => step.status === status);
  return (
    <ol className="steps" aria-label="Processing progress">
      {STEPS.map((step, index) => {
        const state = index < active ? 'done' : index === active ? 'active' : 'todo';
        return (
          <li key={step.status} data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
            <Icon name={state === 'done' ? 'none' : state === 'active' ? 'spinner' : 'clock'} />
            {step.label}
            {state === 'done' && <span className="visually-hidden"> (done)</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function RunStatus({ run, retryButton }: { run: ProcessingRunView; retryButton: ReactNode }) {
  const { status, error, extraction } = run;
  if (status === 'completed') return null;
  if (status === 'unassessed') {
    return (
      <Notice icon="unknown" title="This email has not been assessed" action={retryButton}>
        <p>{error?.message ?? 'It was stored, but no AI provider produced an assessment.'}</p>
      </Notice>
    );
  }
  if (status === 'failed') {
    return (
      <Notice icon="failed" title="Analysis failed" action={retryButton}>
        <p>{error?.message ?? 'No reason was reported.'}</p>
        {extraction && <p>The extracted information was saved and is shown below.</p>}
        {error && !error.retryable && (
          <p>Retrying is unlikely to help until the cause is fixed.</p>
        )}
        <p className="muted">
          {error && `Stage: ${error.stage}. Reason: ${humanize(error.code)}. `}
          {plural(run.attempts, 'attempt')}.
        </p>
      </Notice>
    );
  }
  return <Steps status={status} />;
}
