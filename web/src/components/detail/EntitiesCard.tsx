/**
 * Entities and relationships for ONE email. Relationships are drawn as a map
 * grouped by source: each source node branches to its targets along labelled
 * connectors. It is plain HTML, so it reflows at 320px, never overlaps labels and
 * reads correctly in a screen reader. The cross-email graph belongs to FE-2.
 */
import {
  EntityTypeSchema,
  type EntityType,
  type ProcessingRunView,
  type StoredEntity,
  type StoredRelationship,
} from '@mri/contracts';
import { humanize } from '../format.js';
import { Card } from '../ui/Card.js';
import { Icon, type IconName } from '../ui/icons.js';
import { Evidence } from './Evidence.js';

const TYPE_LABELS: Record<EntityType, string> = {
  person: 'People',
  organization: 'Organizations',
  amount: 'Amounts',
  account: 'Accounts',
  location: 'Locations',
};

/** The stored contract types this field as a free string, so tolerate new types. */
function typeView(type: string): { icon: IconName; label: string } {
  const known = EntityTypeSchema.safeParse(type);
  return known.success
    ? { icon: known.data, label: TYPE_LABELS[known.data] }
    : { icon: 'unknown', label: humanize(type) };
}

function groupBy<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups];
}

function EntityNode({ entity }: { entity: StoredEntity | undefined }) {
  if (!entity) return <span className="node">Unresolved entity</span>;
  return (
    <span className="node">
      <Icon name={typeView(entity.type).icon} />
      <span className="untrusted">{entity.label}</span>
      <span className="visually-hidden"> ({humanize(entity.type)})</span>
    </span>
  );
}

function RelationshipMap({
  relationships,
  entities,
}: {
  relationships: StoredRelationship[];
  entities: StoredEntity[];
}) {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  return (
    <ul className="map" aria-label="Relationships">
      {groupBy(relationships, (edge) => edge.sourceEntityId).map(([sourceId, edges]) => (
        <li key={sourceId}>
          <EntityNode entity={byId.get(sourceId)} />
          <ul className="map__branches">
            {edges.map((edge) => (
              <li key={edge.id}>
                <div className="map__edge">
                  <span className="map__label">
                    {humanize(edge.type)} <span aria-hidden="true">→</span>
                  </span>
                  <EntityNode entity={byId.get(edge.targetEntityId)} />
                </div>
                <Evidence text={edge.evidence} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function EntitiesCard({ run }: { run: ProcessingRunView }) {
  const { entities, relationships } = run;
  if (run.status !== 'completed') {
    return (
      <Card title="Entities and relationships">
        <p className="muted">Available once a risk assessment completes.</p>
      </Card>
    );
  }
  return (
    <Card title="Entities and relationships">
      {entities.length === 0 ? (
        <p className="muted">No entities were identified in this email.</p>
      ) : (
        <>
          <h4>Relationships</h4>
          {relationships.length > 0 ? (
            <RelationshipMap relationships={relationships} entities={entities} />
          ) : (
            <p className="muted">No relationships were identified between these entities.</p>
          )}
          <h4>Entities</h4>
          <dl className="entities">
            {groupBy(entities, (entity) => entity.type).map(([type, group]) => (
              <div key={type}>
                <dt>
                  <Icon name={typeView(type).icon} />
                  {typeView(type).label}
                </dt>
                {group.map((entity) => (
                  <dd key={entity.id}>
                    <span className="untrusted">{entity.label}</span>
                    {entity.normalizedValue && entity.normalizedValue !== entity.label && (
                      <span className="entities__value untrusted">{entity.normalizedValue}</span>
                    )}
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </>
      )}
    </Card>
  );
}
