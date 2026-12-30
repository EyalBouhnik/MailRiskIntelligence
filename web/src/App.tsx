/** OWNER: FE-1. Application shell: overview, inbox pane and detail/ingestion pane. */
import { useEffect, useRef, useState } from 'react';
import type { HealthResponse } from '@mri/contracts';
import { api } from './api/client.js';
import { MailDetail } from './components/detail/MailDetail.js';
import { useMailbox } from './components/hooks/useMailbox.js';
import {
  INBOX_HREF,
  NEW_HREF,
  mailHref,
  navigate,
  useRoute,
} from './components/hooks/useRoute.js';
import { InboxList } from './components/inbox/InboxList.js';
import { bucketOf, Overview, type InboxFilter } from './components/inbox/Overview.js';
import { IngestionPanel } from './components/ingestion/IngestionPanel.js';
import { EmptyState, Notice } from './components/ui/Feedback.js';
import { Icon } from './components/ui/icons.js';
import './styles/tokens.css';
import './components/styles/base.css';
import './components/styles/shell.css';
import './components/styles/inbox.css';
import './components/styles/detail.css';
import './components/styles/ingestion.css';

/** Mirrors --bp-wide, which media queries cannot read. */
const isNarrow = (): boolean =>
  typeof window.matchMedia === 'function' && !window.matchMedia('(min-width: 48rem)').matches;

function useHealth(): HealthResponse | null {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  useEffect(() => {
    let active = true;
    // Informational only: the inbox reports an unreachable server itself.
    api.health().then(
      (response) => active && setHealth(response),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  return health;
}

export default function App() {
  const route = useRoute();
  const mailbox = useMailbox();
  const health = useHealth();
  const [filter, setFilter] = useState<InboxFilter | null>(null);
  const pane = useRef<HTMLElement>(null);

  const selectedId = route.view === 'mail' ? route.id : null;
  const location = selectedId === null ? route.view : mailHref(selectedId);
  const previous = useRef({ location, selectedId });

  useEffect(() => {
    const from = previous.current;
    if (from.location === location) return;
    previous.current = { location, selectedId };
    if (pane.current) pane.current.scrollTop = 0;
    // On one-pane layouts the focused control was just hidden; move focus along.
    if (!isNarrow()) return;
    if (location === 'inbox') {
      const row = [...document.querySelectorAll<HTMLElement>('[data-mail-id]')].find(
        (element) => element.dataset.mailId === from.selectedId,
      );
      (row ?? document.querySelector<HTMLElement>('.tile[aria-pressed="true"]'))?.focus();
    } else {
      pane.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [location, selectedId]);

  function changeFilter(next: InboxFilter | null) {
    setFilter(next);
    if (selectedId && next && !mailbox.mails?.some(m => m.id === selectedId && bucketOf(m) === next)) {
      navigate(INBOX_HREF);
    }
  }

  function onCreated(id: string): void {
    setFilter(null);
    void mailbox.refresh();
    navigate(mailHref(id));
  }

  return (
    <div className="app" data-view={route.view === 'inbox' ? 'list' : 'pane'}>
      <header className="topbar">
        <div className="topbar__brand">
          <Icon name="shield" />
          <h1>Mail Risk Intelligence</h1>
        </div>
        <a className="button button--primary" href={NEW_HREF}>
          <Icon name="plus" />
          Add email
        </a>
      </header>

      {health && !health.llm.configured && (
        <div className="app__notice">
          <Notice icon="unknown" title="AI analysis is not available">
            <p>Emails are still stored and readable, but new ones will not be assessed.</p>
          </Notice>
        </div>
      )}
      {mailbox.mails && mailbox.mails.length > 0 && <Overview mails={mailbox.mails} filter={filter} onFilter={changeFilter} />}

      <main className="panes">
        <InboxList mailbox={mailbox} selectedId={selectedId} filter={filter} onClear={() => setFilter(null)} />
        <section className="pane" ref={pane} tabIndex={-1} aria-label="Selected item">
          {route.view !== 'inbox' && (
            <a className="pane__back" href={INBOX_HREF}>
              <Icon name="back" />
              Inbox
            </a>
          )}
          {route.view === 'new' && <IngestionPanel onCreated={onCreated} />}
          {selectedId !== null && (
            <MailDetail key={selectedId} id={selectedId} mailbox={mailbox} />
          )}
          {route.view === 'inbox' && (
            <EmptyState icon="mail" title="Select an email">
              <p>Its risk assessment, extracted facts and original content will appear here.</p>
            </EmptyState>
          )}
        </section>
      </main>
    </div>
  );
}
