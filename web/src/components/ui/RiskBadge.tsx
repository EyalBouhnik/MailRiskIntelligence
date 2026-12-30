import type { ProcessingStatus, RiskLevel } from '@mri/contracts';
import { Icon, type IconName } from './icons.js';

export type BadgeTone = RiskLevel | 'unassessed' | 'failed' | 'pending';

interface BadgeView {
  tone: BadgeTone;
  label: string;
  icon: IconName;
}

const LEVELS: Record<RiskLevel, BadgeView> = {
  high: { tone: 'high', label: 'High risk', icon: 'high' },
  medium: { tone: 'medium', label: 'Medium risk', icon: 'medium' },
  low: { tone: 'low', label: 'Low risk', icon: 'low' },
  none: { tone: 'none', label: 'No risk found', icon: 'none' },
};

const NOT_ASSESSED: BadgeView = { tone: 'unassessed', label: 'Not assessed', icon: 'unknown' };

/**
 * The only place status + level become a label. A level is shown solely for a
 * completed run that has one, so a missing assessment can never look like a safe one.
 */
export function describeRisk(status: ProcessingStatus, level: RiskLevel | null): BadgeView {
  switch (status) {
    case 'queued':
      return { tone: 'pending', label: 'Queued', icon: 'clock' };
    case 'extracting':
      return { tone: 'pending', label: 'Extracting', icon: 'spinner' };
    case 'assessing':
      return { tone: 'pending', label: 'Assessing', icon: 'spinner' };
    case 'failed':
      return { tone: 'failed', label: 'Analysis failed', icon: 'failed' };
    case 'unassessed':
      return NOT_ASSESSED;
    case 'completed':
      return level ? LEVELS[level] : NOT_ASSESSED;
  }
}

export function RiskBadge({
  status,
  level,
}: {
  status: ProcessingStatus;
  level: RiskLevel | null;
}) {
  const view = describeRisk(status, level);
  return (
    <span className="badge" data-tone={view.tone}>
      <Icon name={view.icon} />
      {view.label}
    </span>
  );
}
