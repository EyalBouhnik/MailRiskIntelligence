import {
  EntityTypeSchema, RiskLevelSchema,
  type Entity, type Relationship, type RiskAssessment,
} from '@mri/contracts';

// Restrict generation to the wire shape. Zod still checks lengths, identifiers,
// vocabularies and graph integrity before anything is persisted.
const text = { type: 'string' };
const nullableText = { type: ['string', 'null'] };

function closedObject<T>(properties: Record<keyof T, object>) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

export const assessmentFormat = {
  type: 'json_schema',
  json_schema: {
    name: 'risk_assessment',
    strict: true,
    schema: closedObject<RiskAssessment>({
      level: { ...text, enum: RiskLevelSchema.options },
      rationale: text,
      tags: { type: 'array', items: text },
      entities: {
        type: 'array',
        items: closedObject<Entity>({
          localId: text,
          type: { ...text, enum: EntityTypeSchema.options },
          label: text,
          normalizedValue: nullableText,
          evidence: nullableText,
        }),
      },
      relationships: {
        type: 'array',
        items: closedObject<Relationship>({
          sourceId: text, targetId: text, type: text, evidence: nullableText,
        }),
      },
    }),
  },
};
