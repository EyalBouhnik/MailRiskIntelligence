/**
 * ARCHITECT-OWNED. Verifies the frozen contracts themselves, not application logic.
 *
 * These exist in Phase 0 so the semantic guarantees the pipeline depends on are
 * proven before any agent builds on them. Implementation agents add their own tests
 * in their own files.
 */
import { describe, expect, it } from 'vitest';
import {
  RiskAssessmentSchema,
  normalizeRiskCandidate,
  ProcessingStatusSchema,
  isTerminalStatus,
} from '@mri/contracts';

const baseAssessment = {
  level: 'high',
  rationale: 'Impersonated executive requesting an urgent confidential wire.',
  tags: ['urgency', 'financial-anomaly'],
  entities: [
    { localId: 'p1', type: 'person', label: 'James Harrington', normalizedValue: null, evidence: null },
    { localId: 'o1', type: 'organization', label: 'Arcline', normalizedValue: null, evidence: null },
  ],
  relationships: [
    { sourceId: 'p1', targetId: 'o1', type: 'requests_transfer_to', evidence: null },
  ],
};

describe('RiskAssessmentSchema', () => {
  it('accepts a well-formed assessment', () => {
    expect(RiskAssessmentSchema.safeParse(baseAssessment).success).toBe(true);
  });

  it('rejects a relationship pointing at an undeclared entity', () => {
    const result = RiskAssessmentSchema.safeParse({
      ...baseAssessment,
      relationships: [
        { sourceId: 'p1', targetId: 'ghost', type: 'requests_transfer_to', evidence: null },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rejects duplicate entity local ids', () => {
    const result = RiskAssessmentSchema.safeParse({
      ...baseAssessment,
      entities: [baseAssessment.entities[0], baseAssessment.entities[0]],
      relationships: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown entity type', () => {
    const result = RiskAssessmentSchema.safeParse({
      ...baseAssessment,
      entities: [{ ...baseAssessment.entities[0], type: 'spaceship' }],
      relationships: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a self-referential relationship', () => {
    const result = RiskAssessmentSchema.safeParse({
      ...baseAssessment,
      relationships: [{ sourceId: 'p1', targetId: 'p1', type: 'mentions', evidence: null }],
    });
    expect(result.success).toBe(false);
  });
});

describe('normalizeRiskCandidate', () => {
  it('lowercases a capitalised risk level so it is not a spurious failure', () => {
    const normalized = normalizeRiskCandidate({ ...baseAssessment, level: ' High ' });
    expect(RiskAssessmentSchema.safeParse(normalized).success).toBe(true);
  });

  it('does not invent a missing level', () => {
    const { level: _dropped, ...withoutLevel } = baseAssessment;
    const normalized = normalizeRiskCandidate(withoutLevel) as Record<string, unknown>;
    expect(normalized.level).toBeUndefined();
    expect(RiskAssessmentSchema.safeParse(normalized).success).toBe(false);
  });
});

describe('processing status', () => {
  it('treats unassessed as terminal and distinct from a risk level', () => {
    expect(ProcessingStatusSchema.safeParse('unassessed').success).toBe(true);
    expect(isTerminalStatus('unassessed')).toBe(true);
    expect(isTerminalStatus('queued')).toBe(false);
  });
});
