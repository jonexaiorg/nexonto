import { DomainIdSchema } from './schemas.js';
import { serializeSchema } from './export.js';
import type { Attribute, Constraint, DomainDocument, EntityType, ExportIssue } from './types.js';

const issue = (code: string, level: 'mustFix' | 'confirm', kind: ExportIssue['target'] extends infer _ ? 'domain' | 'entity' | 'attribute' | 'relation' | 'constraint' : never, id: string, field?: string, params?: Record<string, string | number>): ExportIssue => ({
  code,
  level,
  target: { kind, id, ...(field ? { field } : {}) },
  ...(params ? { params } : {}),
});

const duplicateValues = (values: string[]) => values.filter((value, index) => values.findIndex((item) => item.toLowerCase() === value.toLowerCase()) !== index);
const recommendedEntityName = /^[A-Z][A-Za-z0-9]*$/;
const recommendedAttributeName = /^[a-z][a-z0-9_]*$/;
const compatibleRangeTypes = new Set(['number', 'integer', 'date', 'datetime']);

function findAttribute(entity: EntityType | undefined, id: string): Attribute | undefined {
  return entity?.attributes.find((attribute) => attribute.id === id);
}

function checkConstraint(document: DomainDocument, constraint: Constraint, entityById: Map<string, EntityType>, relationIds: Set<string>): ExportIssue[] {
  if (constraint.type === 'relation_cardinality') {
    const result: ExportIssue[] = [];
    if (!relationIds.has(constraint.relationId)) result.push(issue('checks.constraint.missingRelation', 'mustFix', 'constraint', constraint.id));
    if (constraint.min < 0 || (constraint.max !== 'unbounded' && (constraint.max < 0 || constraint.max < constraint.min))) result.push(issue('checks.constraint.invalidCardinality', 'mustFix', 'constraint', constraint.id));
    return result;
  }
  const entity = entityById.get(constraint.entityId);
  const attribute = findAttribute(entity, constraint.attributeId);
  if (!entity || !attribute) return [issue('checks.constraint.missingAttribute', 'mustFix', 'constraint', constraint.id)];
  if (constraint.type === 'value_range') {
    const result: ExportIssue[] = [];
    if (!compatibleRangeTypes.has(attribute.type)) result.push(issue('checks.constraint.incompatibleRange', 'mustFix', 'constraint', constraint.id));
    if (constraint.min !== undefined && constraint.max !== undefined && constraint.min > constraint.max) result.push(issue('checks.constraint.invalidRange', 'mustFix', 'constraint', constraint.id));
    return result;
  }
  return [];
}

export function checkForExport(document: DomainDocument): ExportIssue[] {
  const issues: ExportIssue[] = [];
  if (!DomainIdSchema.safeParse(document.domain.id).success) issues.push(issue('checks.domain.invalidId', 'mustFix', 'domain', document.domain.id, 'id'));
  if (document.schemaVersion !== 1) issues.push(issue('checks.domain.invalidVersion', 'mustFix', 'domain', document.domain.id));
  if (document.model.entities.length === 0) issues.push(issue('checks.schema.empty', 'confirm', 'domain', document.domain.id));

  const entityById = new Map(document.model.entities.map((entity) => [entity.id, entity]));
  const relationIds = new Set(document.model.relations.map((relation) => relation.id));
  const entityNames: string[] = [];
  const aliases = new Map<string, string>();

  for (const entity of document.model.entities) {
    if (!entity.name.trim()) issues.push(issue('checks.entity.nameRequired', 'mustFix', 'entity', entity.id, 'name'));
    if (entityNames.includes(entity.name.toLowerCase())) issues.push(issue('checks.entity.nameDuplicate', 'mustFix', 'entity', entity.id, 'name', { name: entity.name }));
    entityNames.push(entity.name.toLowerCase());
    if (!recommendedEntityName.test(entity.name)) issues.push(issue('checks.entity.nameStyle', 'confirm', 'entity', entity.id, 'name'));
    if (!entity.attributes.length && !entity.description && !entity.aliases.length) issues.push(issue('checks.entity.incomplete', 'confirm', 'entity', entity.id));

    const attributeNames: string[] = [];
    for (const attribute of entity.attributes) {
      if (!attribute.name.trim()) issues.push(issue('checks.attribute.nameRequired', 'mustFix', 'attribute', attribute.id, 'name'));
      if (attributeNames.includes(attribute.name.toLowerCase())) issues.push(issue('checks.attribute.nameDuplicate', 'mustFix', 'attribute', attribute.id, 'name', { name: attribute.name }));
      attributeNames.push(attribute.name.toLowerCase());
      if (!recommendedAttributeName.test(attribute.name)) issues.push(issue('checks.attribute.nameStyle', 'confirm', 'attribute', attribute.id, 'name'));
      if (attribute.primaryKey && !attribute.required) issues.push(issue('checks.attribute.primaryKeyRequired', 'mustFix', 'attribute', attribute.id, 'required'));
      if (attribute.type === 'enum') {
        if (!(attribute.enumValues?.length)) issues.push(issue('checks.attribute.emptyEnum', 'confirm', 'attribute', attribute.id, 'enumValues'));
        if (duplicateValues(attribute.enumValues ?? []).length) issues.push(issue('checks.attribute.duplicateEnum', 'mustFix', 'attribute', attribute.id, 'enumValues'));
      }
    }
    for (const alias of entity.aliases.filter(Boolean)) {
      const key = alias.toLowerCase();
      if (aliases.has(key) && aliases.get(key) !== entity.id) issues.push(issue('checks.entity.aliasConflict', 'confirm', 'entity', entity.id, 'aliases', { alias }));
      aliases.set(key, entity.id);
    }
  }

  const relationKeys: string[] = [];
  const connected = new Set<string>();
  for (const relation of document.model.relations) {
    if (!relation.name.trim()) issues.push(issue('checks.relation.nameRequired', 'mustFix', 'relation', relation.id, 'name'));
    const key = `${relation.name.toLowerCase()}|${relation.sourceEntityId}|${relation.targetEntityId}`;
    if (relationKeys.includes(key)) issues.push(issue('checks.relation.duplicate', 'mustFix', 'relation', relation.id));
    relationKeys.push(key);
    if (!entityById.has(relation.sourceEntityId) || !entityById.has(relation.targetEntityId)) issues.push(issue('checks.relation.missingEntity', 'mustFix', 'relation', relation.id));
    connected.add(relation.sourceEntityId);
    connected.add(relation.targetEntityId);
    if (!relation.description) issues.push(issue('checks.relation.descriptionMissing', 'confirm', 'relation', relation.id, 'description'));
  }

  for (const entity of document.model.entities) {
    if (document.model.entities.length > 1 && !connected.has(entity.id)) issues.push(issue('checks.entity.isolated', 'confirm', 'entity', entity.id));
  }
  for (const constraint of document.model.constraints) issues.push(...checkConstraint(document, constraint, entityById, relationIds));

  const constraintKeys = new Set<string>();
  for (const constraint of document.model.constraints) {
    const key = constraint.type === 'relation_cardinality' ? `${constraint.type}|${constraint.relationId}` : `${constraint.type}|${constraint.attributeId}`;
    if (constraintKeys.has(key)) issues.push(issue('checks.constraint.duplicate', 'mustFix', 'constraint', constraint.id));
    constraintKeys.add(key);
  }

  try { serializeSchema(document); } catch { issues.push(issue('checks.schema.serializationFailed', 'mustFix', 'domain', document.domain.id)); }
  return issues;
}
