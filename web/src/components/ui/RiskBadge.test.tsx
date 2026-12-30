import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ProcessingStatus, RiskLevel } from '@mri/contracts';
import { RiskBadge } from './RiskBadge.js';

describe('RiskBadge', () => {
  it.each<[RiskLevel, string]>([
    ['high', 'High risk'],
    ['medium', 'Medium risk'],
    ['low', 'Low risk'],
    ['none', 'No risk found'],
  ])('shows level %s as text and tone', (level, label) => {
    render(<RiskBadge status="completed" level={level} />);
    expect(screen.getByText(label)).toHaveAttribute('data-tone', level);
  });

  it.each<[ProcessingStatus, string, string]>([
    ['unassessed', 'Not assessed', 'unassessed'],
    ['failed', 'Analysis failed', 'failed'],
    ['queued', 'Queued', 'pending'],
    ['completed', 'Not assessed', 'unassessed'],
  ])('never presents %s without a level as safe', (status, label, tone) => {
    render(<RiskBadge status={status} level={null} />);
    expect(screen.getByText(label)).toHaveAttribute('data-tone', tone);
    expect(screen.queryByText(/none|no risk/i)).not.toBeInTheDocument();
  });

  it('does not show a stale level while an email is being reprocessed', () => {
    render(<RiskBadge status="assessing" level="none" />);
    expect(screen.getByText('Assessing')).toHaveAttribute('data-tone', 'pending');
  });
});
