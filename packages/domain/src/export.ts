import { parse, stringify } from 'yaml';
import type { Constraint, DomainDocument, ExportConstraint, ExportSchemaV1 } from './types.js';

function required<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new Error(message);
  return value;
}

export function toExportSchema(document: DomainDocument): ExportSchemaV1 {
  const entities = new Map(document.model.entities.map((entity) => [entity.id, entity]));
  const relations = new Map(document.model.relations.map((relation) => [relation.id, relation]));

  const constraints: ExportConstraint[] = document.model.constraints.map((constraint: Constraint) => {
    if (constraint.type === 'relation_cardinality') {
      const relation = required(relations.get(constraint.relationId), `Missing relation ${constraint.relationId}`);
      return { type: constraint.type, relation: relation.name, min: constraint.min, max: constraint.max, severity: constraint.severity };
    }
    const entity = required(entities.get(constraint.entityId), `Missing entity ${constraint.entityId}`);
    const attribute = required(entity.attributes.find((item) => item.id === constraint.attributeId), `Missing attribute ${constraint.attributeId}`);
    if (constraint.type === 'value_range') {
      return {
        type: constraint.type,
        entity: entity.name,
        attribute: attribute.name,
        ...(constraint.min !== undefined ? { min: constraint.min } : {}),
        ...(constraint.max !== undefined ? { max: constraint.max } : {}),
        severity: constraint.severity,
      };
    }
    return { type: constraint.type, entity: entity.name, attribute: attribute.name, severity: constraint.severity };
  });

  return {
    version: 1,
    domain: document.domain.id,
    entity_types: document.model.entities.map((entity) => ({
      name: entity.name,
      aliases: [...entity.aliases],
      ...(entity.description ? { description: entity.description } : {}),
      attributes: entity.attributes.map((attribute) => ({
        name: attribute.name,
        type: attribute.type,
        required: attribute.required,
        ...(attribute.primaryKey ? { primary_key: true as const } : {}),
        ...(attribute.description ? { description: attribute.description } : {}),
        ...(attribute.type === 'enum' ? { enum_values: [...(attribute.enumValues ?? [])] } : {}),
      })),
    })),
    relation_types: document.model.relations.map((relation) => ({
      name: relation.name,
      source: required(entities.get(relation.sourceEntityId), `Missing source ${relation.sourceEntityId}`).name,
      target: required(entities.get(relation.targetEntityId), `Missing target ${relation.targetEntityId}`).name,
      ...(relation.description ? { description: relation.description } : {}),
    })),
    constraints,
    disambiguation: {
      case_insensitive: document.model.disambiguation.caseInsensitive,
      alias_merge: document.model.disambiguation.aliasMerge,
    },
  };
}

export function serializeSchema(document: DomainDocument): string {
  const yaml = stringify(toExportSchema(document), { lineWidth: 0, defaultKeyType: 'PLAIN', defaultStringType: 'QUOTE_DOUBLE' }).replace(/\r\n/g, '\n');
  parse(yaml);
  return yaml.endsWith('\n') ? yaml : `${yaml}\n`;
}
