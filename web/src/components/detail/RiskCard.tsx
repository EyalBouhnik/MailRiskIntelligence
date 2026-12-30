import type { ProcessingRunView } from '@mri/contracts';
import { formatDateTime, humanize } from '../format.js';
import { Card } from '../ui/Card.js';
import { describeRisk } from '../ui/RiskBadge.js';

const NO_ASSESSMENT = {
  pending: 'The assessment will appear here when processing finishes.',
  failed: 'The analysis did not finish, so there is no risk level. Review this email manually.',
  unassessed: 'No AI assessment exists for this email. That says nothing about whether it is safe.',
};

export function RiskCard({ run }: { run: ProcessingRunView }) {
  const risk = run.status === 'completed' ? run.risk : null;
  const { tone, label } = describeRisk(run.status, risk?.level ?? null);

  if (!risk) {
    const reason = tone === 'pending' || tone === 'failed' ? tone : 'unassessed';
    return (
      <Card title="Risk assessment">
        <div className="verdict" data-tone={tone}>
          <p className="verdict__level">
            {tone === 'pending' ? 'Assessment pending' : 'Not assessed'}
          </p>
          <p>{NO_ASSESSMENT[reason]}</p>
        </div>
      </Card>
    );
  }

  const source = [run.provenance?.provider, run.provenance?.model].filter(Boolean).join(' · ');
  return (
    <Card title="Risk assessment">
      <div className="verdict" data-tone={tone}>
        <p className="verdict__level">{label}</p>
        <p className="untrusted">{risk.rationale}</p>
      </div>
      {risk.tags.length > 0 && (
        <ul className="tags" aria-label="Risk tags">
          {risk.tags.map((tag) => (
            <li key={tag} className="chip">
              {humanize(tag)}
            </li>
          ))}
        </ul>
      )}
      <p className="card__note">
        AI-generated. Check it against the original content.
        {source && ` Model: ${source}.`}
        {run.finishedAt && ` Assessed ${formatDateTime(run.finishedAt)}.`}
      </p>
    </Card>
  );
}
