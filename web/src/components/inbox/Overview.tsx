import type { MailSummary } from '@mri/contracts';
import { Icon, type IconName } from '../ui/icons.js';
import { describeRisk, type BadgeTone } from '../ui/RiskBadge.js';

const TILES: { tone: BadgeTone; label: string; icon: IconName }[] = [
  { tone: 'high', label: 'High risk', icon: 'high' },
  { tone: 'medium', label: 'Medium risk', icon: 'medium' },
  { tone: 'low', label: 'Low risk', icon: 'low' },
  { tone: 'none', label: 'No risk found', icon: 'none' },
  { tone: 'unassessed', label: 'Without assessment', icon: 'unknown' },
  { tone: 'pending', label: 'In progress', icon: 'clock' },
];

/** Counts of what is actually in the list. Failed and unassessed are never "safe". */
export function Overview({ mails }: { mails: MailSummary[] }) {
  const counts = new Map<BadgeTone, number>();
  for (const mail of mails) {
    const { tone } = describeRisk(mail.status, mail.riskLevel);
    const bucket = tone === 'failed' ? 'unassessed' : tone;
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  return (
    <section className="overview" aria-label="Mailbox overview">
      <dl>
        {TILES.map(({ tone, label, icon }) => (
          <div key={tone} className="tile" data-tone={tone}>
            <dt>
              <Icon name={icon} />
              {label}
            </dt>
            <dd>{counts.get(tone) ?? 0}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
