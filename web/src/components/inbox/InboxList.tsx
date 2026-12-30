import type { KeyboardEvent } from 'react';
import type { MailSummary } from '@mri/contracts';
import { formatDay, humanize, plural } from '../format.js';
import { mailHref } from '../hooks/useRoute.js';
import type { Mailbox } from '../hooks/useMailbox.js';
import { EmptyState, ErrorNotice, Skeleton } from '../ui/Feedback.js';
import { Icon } from '../ui/icons.js';
import { bucketOf, type InboxFilter } from './Overview.js';
import { RiskBadge } from '../ui/RiskBadge.js';

const TAGS_SHOWN = 2;

/** Rows are real links, so Tab and Enter work natively; arrows are a shortcut. */
function moveFocus(event: KeyboardEvent<HTMLUListElement>): void {
  const rows = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>('a')];
  const current = rows.indexOf(document.activeElement as HTMLAnchorElement);
  const target = {
    ArrowDown: Math.min(current + 1, rows.length - 1),
    ArrowUp: Math.max(current - 1, 0),
    Home: 0,
    End: rows.length - 1,
  }[event.key];
  if (target === undefined || current === -1) return;
  event.preventDefault();
  rows[target]?.focus();
}

function InboxRow({ mail, selected }: { mail: MailSummary; selected: boolean }) {
  const hiddenTags = mail.riskTags.length - TAGS_SHOWN;
  return (
    <li>
      <a
        className="row"
        href={mailHref(mail.id)}
        data-mail-id={mail.id}
        aria-current={selected ? 'true' : undefined}
      >
        <span className="row__top">
          <span className="row__sender untrusted">{mail.sender ?? 'Unknown sender'}</span>
          {mail.sentAt ? (
            <time dateTime={mail.sentAt}>{formatDay(mail.sentAt)}</time>
          ) : (
            <span className="row__date">No date</span>
          )}
        </span>
        <span className="row__subject untrusted">{mail.subject ?? '(No subject)'}</span>
        <span className="row__meta">
          <RiskBadge status={mail.status} level={mail.riskLevel} />
          {mail.riskTags.slice(0, TAGS_SHOWN).map((tag) => (
            <span key={tag} className="row__tag">
              {humanize(tag)}
            </span>
          ))}
          {hiddenTags > 0 && <span className="row__tag">+{hiddenTags} more</span>}
          {mail.provenanceMode === 'fixture' && <span className="chip">Recorded</span>}
          {mail.attachmentCount > 0 && (
            <span className="row__clip">
              <Icon name="clip" />
              <span aria-hidden="true">{mail.attachmentCount}</span>
              <span className="visually-hidden">{plural(mail.attachmentCount, 'attachment')}</span>
            </span>
          )}
        </span>
      </a>
    </li>
  );
}

export function InboxList({
  mailbox,
  selectedId,
  filter,
  onClear,
}: {
  mailbox: Mailbox;
  selectedId: string | null;
  filter: InboxFilter | null;
  onClear: () => void;
}) {
  const { mails, processing, error, loading, refresh } = mailbox;
  const visible = filter ? mails?.filter(mail => bucketOf(mail) === filter) : mails;
  const pending = mails?.filter((mail) =>
    ['queued', 'extracting', 'assessing'].includes(mail.status),
  ).length;

  const retryButton = (
    <button type="button" className="button" onClick={() => void refresh()} disabled={loading}>
      <Icon name="retry" />
      {loading ? 'Retrying…' : 'Try again'}
    </button>
  );

  return (
    <section id="inbox" className="inbox" aria-labelledby="inbox-title">
      <header className="inbox__header">
        <h2 id="inbox-title">Inbox</h2>
        {mails && (
          <p role="status">
            {filter && (visible?.length ?? 0) + ' of '}
            {plural(mails.length, 'email')}
            {!filter && processing && ` · ${pending} in progress`}
          </p>
        )}
        {filter && (
          <button type="button" className="inbox__clear" onClick={() => {
            document.querySelector<HTMLElement>('.tile[aria-pressed="true"]')?.focus();
            onClear();
          }}>Clear filter</button>
        )}
      </header>
      {processing && mails && (
        <progress
          className="inbox__progress"
          aria-label="Emails processed"
          max={mails.length}
          value={mails.length - (pending ?? 0)}
        />
      )}
      {error && (
        <div className="inbox__notice">
          <ErrorNotice
            title={mails ? 'Inbox may be out of date' : 'Inbox could not be loaded'}
            error={error}
            action={retryButton}
          />
        </div>
      )}
      {!mails && !error && <Skeleton label="Loading inbox" rows={6} />}
      {mails?.length === 0 && (
        <EmptyState icon="mail" title="No emails yet">
          <p>Use “Add email” to paste a message or upload a file.</p>
        </EmptyState>
      )}
      {mails && mails.length > 0 && visible?.length === 0 && (
        <EmptyState icon="mail" title="No matching emails">
          <p>Clear the filter or choose another category.</p>
        </EmptyState>
      )}
      {visible && visible.length > 0 && (
        <ul key={filter ?? 'all'} className="inbox__list" onKeyDown={moveFocus}>
          {visible.map((mail) => (
            <InboxRow key={mail.id} mail={mail} selected={mail.id === selectedId} />
          ))}
        </ul>
      )}
    </section>
  );
}
