import type { MailSummary } from '@mri/contracts';
import { Icon, type IconName } from '../ui/icons.js';
import { describeRisk, type BadgeTone } from '../ui/RiskBadge.js';

export type InboxFilter = Exclude<BadgeTone, 'failed'>;

const TILES: { tone: InboxFilter; label: string; icon: IconName }[] = [
  { tone: 'high', label: 'High risk', icon: 'high' },
  { tone: 'medium', label: 'Medium risk', icon: 'medium' },
  { tone: 'low', label: 'Low risk', icon: 'low' },
  { tone: 'none', label: 'No risk found', icon: 'none' },
  { tone: 'unassessed', label: 'Without assessment', icon: 'unknown' },
  { tone: 'pending', label: 'In progress', icon: 'clock' },
];

// Count and filter with the same rule. A failed analysis has no risk verdict.
export function bucketOf(mail: MailSummary): InboxFilter {
  const { tone } = describeRisk(mail.status, mail.riskLevel);
  return tone === 'failed' ? 'unassessed' : tone;
}

export function Overview({ mails, filter, onFilter }: {
  mails: MailSummary[];
  filter: InboxFilter | null;
  onFilter: (value: InboxFilter | null) => void;
}) {
  const counts = new Map<InboxFilter, number>();
  for (const mail of mails) {
    const bucket = bucketOf(mail);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  return (
    <section className="overview" aria-label="Mailbox overview">
      {TILES.map(({ tone, label, icon }) => (
        <button type="button" key={tone} className="tile" data-tone={tone}
          aria-pressed={filter === tone} aria-controls="inbox"
          title={filter === tone ? 'Show all emails' : 'Filter inbox by ' + label}
          onClick={() => onFilter(filter === tone ? null : tone)}>
          <span className="tile__label"><Icon name={icon} />{label}</span>
          <span className="tile__count">{counts.get(tone) ?? 0}</span>
          {filter === tone && <span className="tile__check" aria-hidden="true">✓</span>}
        </button>
      ))}
    </section>
  );
}
