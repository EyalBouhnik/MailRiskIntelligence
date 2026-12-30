/**
 * FROZEN CONTRACT - architect-owned. Do not edit without coordination.
 *
 * Aggregate knowledge graph across all processed mails (bonus feature).
 *
 * Nodes are groups of per-mail entities that share a canonical key. Entities whose
 * canonicalKey is null are emitted as their own single-mail node - they are never
 * merged with anything. Aggregation is deliberately conservative: a missed merge
 * shows two nodes, a wrong merge invents a false connection between real people,
 * accounts or companies, which is the worse failure for a risk tool.
 */
import { z } from 'zod';
import { IsoTimestampSchema } from './common.js';
import { EntityTypeSchema } from './risk.js';

export const GraphNodeSchema = z.object({
  /** Stable across requests: the canonical key, or the entity row id when unmerged. */
  id: z.string().min(1).max(260),
  type: EntityTypeSchema,
  /** Most frequent label among the merged entities. */
  label: z.string().min(1).max(200),
  normalizedValue: z.string().max(200).nullable(),
  /** Every mail this node appears in. Length 1 for unmerged nodes. */
  mailIds: z.array(z.string().max(64)),
  /** How many per-mail entities were merged into this node. */
  occurrences: z.number().int().nonnegative(),
  /** True when this node was aggregated from more than one mail. */
  aggregated: z.boolean(),
});
export type GraphNode = z.infer<typeof GraphNodeSchema>;

export const GraphEdgeSchema = z.object({
  id: z.string().min(1).max(540),
  source: z.string().min(1).max(260),
  target: z.string().min(1).max(260),
  type: z.string().max(48),
  /** Provenance: every mail that asserted this relationship. */
  mailIds: z.array(z.string().max(64)),
  occurrences: z.number().int().positive(),
});
export type GraphEdge = z.infer<typeof GraphEdgeSchema>;

export const GraphResponseSchema = z.object({
  nodes: z.array(GraphNodeSchema),
  edges: z.array(GraphEdgeSchema),
  /** Mails that contributed to this graph (completed runs only). */
  mailCount: z.number().int().nonnegative(),
  generatedAt: IsoTimestampSchema,
});
export type GraphResponse = z.infer<typeof GraphResponseSchema>;
