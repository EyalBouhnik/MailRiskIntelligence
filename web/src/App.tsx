/**
 * OWNER: FE-1. PHASE 0 PLACEHOLDER - replace with the real application shell.
 *
 * Intended structure (mobile-first, single breakpoint at --bp-wide):
 *   <AppShell>
 *     <IngestionPanel/>   paste textarea + file picker, POST /api/mails
 *     <InboxList/>        sender, subject, date, risk badge, status; polls while processing
 *     <MailDetail/>       original content, extraction, risk rationale, entities/relationships
 *     <GraphView/>        FE-2, bonus, gated
 *   </AppShell>
 */
import './styles/tokens.css';

export default function App() {
  return (
    <main style={{ padding: 'var(--s-5)', maxWidth: '40rem', margin: '0 auto' }}>
      <h1 style={{ fontSize: 'var(--t-xl)', marginBottom: 'var(--s-2)' }}>
        Mail Risk Intelligence
      </h1>
      <p style={{ color: 'var(--c-text-muted)', fontSize: 'var(--t-sm)' }}>
        Phase 0 scaffold. Contracts are frozen and the API skeleton is wired; the inbox,
        detail view, ingestion form and graph are not implemented yet.
      </p>
    </main>
  );
}
