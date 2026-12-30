/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 *
 * Agent B (Risk & Graph Agent) output: a risk assessment plus the entity and
 * relationship graph for one mail.
 *
 * Tag and relationship vocabularies are intentionally OPEN but shape-validated:
 * a fixed enum would make the model fail on reasonable new categories, while an
 * unconstrained string would let junk into the graph. Agents are prompted with the
 * suggested vocabularies below and may extend them in the same normalised form.
 */
import { z } from 'zod';

export const RiskLevelSchema = z.enum(['none', 'low', 'medium', 'high']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const RISK_LEVEL_ORDER: Record<RiskLevel, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
};

export const EntityTypeSchema = z.enum([
  'person',
  'organization',
  'amount',
  'account',
  'location',
]);
export type EntityType = z.infer<typeof EntityTypeSchema>;

/** lower-kebab-case, e.g. "financial-anomaly". */
export const RISK_TAG_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** lower_snake_case verb phrase, e.g. "requests_transfer_to". */
export const RELATIONSHIP_TYPE_PATTERN = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

/** Prompted to Agent B as a starting vocabulary. Not an allow-list. */
export const SUGGESTED_RISK_TAGS = [
  'urgency',
  'financial-anomaly',
  'threat-language',
  'mnpi-risk',
  'credential-phishing',
  'impersonation',
  'data-exfiltration',
  'payment-detail-change',
  'confidentiality-pressure',
  'whistleblower-report',
  'routine-notice',
] as const;

/** Prompted to Agent B as a starting vocabulary. Not an allow-list. */
export const SUGGESTED_RELATIONSHIP_TYPES = [
  'requests_transfer_to',
  'employed_by',
  'sent_to',
  'mentions',
  'references_account',
  'invoices',
  'impersonates',
  'located_in',
  'shares_information_with',
] as const;

export const EntitySchema = z.object({
  /** Unique within this mail only. Agent B invents these; storage maps them to row ids. */
  localId: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  type: EntityTypeSchema,
  label: z.string().min(1).max(200),
  /**
   * Machine-comparable form when one exists: lowercased email address, digits-only
   * account number, ISO currency + decimal amount. Null when the agent cannot
   * normalise confidently. Aggregation never guesses - see CANONICAL KEY RULES.
   */
  normalizedValue: z.string().max(200).nullable(),
  evidence: z.string().max(1000).nullable(),
});
export type Entity = z.infer<typeof EntitySchema>;

export const RelationshipSchema = z.object({
  sourceId: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  targetId: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  type: z.string().regex(RELATIONSHIP_TYPE_PATTERN).max(48),
  evidence: z.string().max(1000).nullable(),
});
export type Relationship = z.infer<typeof RelationshipSchema>;

const RiskAssessmentShape = z.object({
  level: RiskLevelSchema,
  rationale: z.string().min(1).max(2000),
  tags: z.array(z.string().regex(RISK_TAG_PATTERN).max(40)).max(12),
  entities: z.array(EntitySchema).max(60),
  relationships: z.array(RelationshipSchema).max(80),
});

/**
 * Full Agent B contract including semantic checks that a plain shape check cannot
 * express. A relationship pointing at an entity the agent never declared is a
 * hallucinated edge: the whole assessment is rejected rather than silently pruned,
 * so a bad graph is never persisted.
 */
export const RiskAssessmentSchema = RiskAssessmentShape.superRefine((value, ctx) => {
  const seen = new Set<string>();
  for (const [index, entity] of value.entities.entries()) {
    if (seen.has(entity.localId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entities', index, 'localId'],
        message: `duplicate entity localId "${entity.localId}"`,
      });
    }
    seen.add(entity.localId);
  }

  for (const [index, relationship] of value.relationships.entries()) {
    if (!seen.has(relationship.sourceId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['relationships', index, 'sourceId'],
        message: `relationship sourceId "${relationship.sourceId}" does not match any entity`,
      });
    }
    if (!seen.has(relationship.targetId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['relationships', index, 'targetId'],
        message: `relationship targetId "${relationship.targetId}" does not match any entity`,
      });
    }
    if (relationship.sourceId === relationship.targetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['relationships', index],
        message: 'relationship endpoints must differ',
      });
    }
  }
});
export type RiskAssessment = z.infer<typeof RiskAssessmentSchema>;

/**
 * Pre-validation normalisation for well-known model sloppiness ("High", " MEDIUM ").
 * This only trims and lowercases known string fields - it never supplies a missing
 * level, invents a rationale or drops an invalid value. Anything still wrong after
 * this is a genuine validation failure.
 */
export function normalizeRiskCandidate(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const input = raw as Record<string, unknown>;
  const output: Record<string, unknown> = { ...input };

  if (typeof input.level === 'string') {
    output.level = input.level.trim().toLowerCase();
  }
  if (Array.isArray(input.tags)) {
    output.tags = input.tags.map((tag) =>
      typeof tag === 'string' ? tag.trim().toLowerCase() : tag,
    );
  }
  if (Array.isArray(input.relationships)) {
    output.relationships = input.relationships.map((edge) => {
      if (typeof edge !== 'object' || edge === null) return edge;
      const record = edge as Record<string, unknown>;
      return typeof record.type === 'string'
        ? { ...record, type: record.type.trim().toLowerCase() }
        : record;
    });
  }
  return output;
}
