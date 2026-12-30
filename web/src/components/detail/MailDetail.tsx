import { useState } from 'react';
import { isTerminalStatus } from '@mri/contracts';
import { api } from '../../api/client.js';
import { formatDateTime, toDisplayError, type DisplayError } from '../format.js';
import { useMailDetail } from '../hooks/useMailDetail.js';
import type { Mailbox } from '../hooks/useMailbox.js';
import { INBOX_HREF } from '../hooks/useRoute.js';
import { EmptyState, ErrorNotice, Notice, Skeleton } from '../ui/Feedback.js';
import { Icon } from '../ui/icons.js';
import { RiskBadge } from '../ui/RiskBadge.js';
import { EntitiesCard } from './EntitiesCard.js';
import { ExtractionCard } from './ExtractionCard.js';
import { OriginalCard } from './OriginalCard.js';
import { RiskCard } from './RiskCard.js';
import { RunStatus } from './RunStatus.js';

const SOURCE_LABELS = { seed: 'Seed mailbox', paste: 'Pasted text', upload: 'Uploaded file' };

/** Mount with key={id}. */
export function MailDetail({ id, mailbox }: { id: string; mailbox: Mailbox }) {
  const listStatus = mailbox.mails?.find((mail) => mail.id === id)?.status;
  const { detail, error, notFound, loading, reload } = useMailDetail(
    id,
    mailbox.version,
    listStatus,
  );
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<DisplayError | null>(null);

  async function retry(): Promise<void> {
    setRetrying(true);
    setRetryError(null);
    try {
      await api.retry(id);
    } catch (cause) {
      setRetryError(toDisplayError(cause));
    }
    // Also after a rejection: a 409 means another run is already active.
    await mailbox.refresh();
    await reload();
    setRetrying(false);
  }

  if (!detail) {
    if (notFound) {
      return (
        <EmptyState icon="mail" title="Email not found">
          <p>It may have been removed, or the link is incorrect.</p>
          <a className="button" href={INBOX_HREF}>
            Go to inbox
          </a>
        </EmptyState>
      );
    }
    return error ? (
      <ErrorNotice
        title="Email could not be loaded"
        error={error}
        action={
          <button type="button" className="button" onClick={() => void reload()} disabled={loading}>
            {loading ? 'Loading…' : 'Try again'}
          </button>
        }
      />
    ) : (
      <Skeleton label="Loading email" rows={4} />
    );
  }

  const { mail, run } = detail;
  const retryButton = (
    <button
      type="button"
      className="button button--primary"
      onClick={() => void retry()}
      disabled={retrying}
    >
      <Icon name="retry" />
      {retrying ? 'Retrying…' : 'Retry analysis'}
    </button>
  );
  const fields: [string, string | null][] = [
    ['From', mail.sender],
    ['To', mail.recipients.join(', ') || null],
    ['Sent', mail.sentAt && formatDateTime(mail.sentAt)],
    ['Received', formatDateTime(mail.receivedAt)],
    ['Source', SOURCE_LABELS[mail.source]],
  ];

  return (
    <article className="detail" aria-labelledby="mail-title">
      <header className="detail__header">
        <div className="detail__badges">
          <span role="status">
            <RiskBadge status={run.status} level={run.risk?.level ?? null} />
          </span>
          {run.provenance?.mode === 'fixture' && <span className="chip">Recorded response</span>}
        </div>
        <h2 id="mail-title" className="untrusted">
          {mail.subject ?? '(No subject)'}
        </h2>
        <dl className="fields">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={value ? 'untrusted' : 'muted'}>{value ?? 'Not stated'}</dd>
            </div>
          ))}
        </dl>
      </header>

      {error && (
        <ErrorNotice
          title="This email may be out of date"
          error={error}
          action={
            <button type="button" className="button" onClick={() => void reload()} disabled={loading}>
              Refresh
            </button>
          }
        />
      )}
      {retryError && <ErrorNotice title="Retry was not started" error={retryError} />}
      <RunStatus run={run} retryButton={retryButton} />
      {run.provenance?.mode === 'fixture' && (
        <Notice icon="clock" title="Recorded AI response">
          <p>These results were replayed from an earlier model run, not generated live.</p>
        </Notice>
      )}
      {mail.truncated && (
        <Notice icon="medium" title="Only part of this email is sent for analysis">
          <p>It exceeds the length limit. The full text is shown under Original content.</p>
        </Notice>
      )}

      <div className="detail__grid" aria-busy={!isTerminalStatus(run.status)}>
        <div className="detail__column">
          <RiskCard run={run} />
          <ExtractionCard run={run} />
          <EntitiesCard run={run} />
        </div>
        <div className="detail__column">
          <OriginalCard mail={mail} />
        </div>
      </div>
    </article>
  );
}
