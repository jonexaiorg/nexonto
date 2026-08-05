import { DomainDocumentSchema } from './schemas.js';
import { normalizeTechnicalName, type ProposalApplyCommand, type ProposalApplyIssue } from './proposal.js';
import type { Attribute, Constraint, DomainDocument, EntityType, RelationType } from './types.js';

export class DomainCommandError extends Error {
  constructor(public readonly issues: ProposalApplyIssue[]) {
    super('The domain command could not be applied safely');
    this.name = 'DomainCommandError';
  }
}

function validateProposalApply(document: DomainDocument, command: ProposalApplyCommand): void {
  const issues: ProposalApplyIssue[] = [];
  const allExistingIds = new Set<string>();
  for (const entity of document.model.entities) { allExistingIds.add(entity.id); for (const attribute of entity.attributes) allExistingIds.add(attribute.id); }
  for (const relation of document.model.relations) allExistingIds.add(relation.id);
  for (const constraint of document.model.constraints) allExistingIds.add(constraint.id);
  const incomingIds = [...command.entities.flatMap((entity) => [entity.id, ...entity.attributes.map((attribute) => attribute.id)]), ...command.relations.map((item) => item.id), ...command.constraints.map((item) => item.id)];
  if (new Set(incomingIds).size !== incomingIds.length || incomingIds.some((id) => allExistingIds.has(id))) issues.push({ code: 'AI_DUPLICATE_INTERNAL_ID' });

  const keyOf = (value: string) => normalizeTechnicalName(value, document.model.disambiguation.caseInsensitive);
  const entityNames = new Set(document.model.entities.map((item) => keyOf(item.name)));
  for (const entity of command.entities) {
    const key = keyOf(entity.name); if (entityNames.has(key)) issues.push({ code: 'AI_ENTITY_NAME_CONFLICT', params: { name: entity.name } }); entityNames.add(key);
    const attributeNames = new Set<string>();
    for (const attribute of entity.attributes) { const attributeKey = keyOf(attribute.name); if (attributeNames.has(attributeKey)) issues.push({ code: 'AI_ATTRIBUTE_NAME_CONFLICT', params: { entity: entity.name, name: attribute.name } }); attributeNames.add(attributeKey); }
  }
  const relationNames = new Set(document.model.relations.map((item) => keyOf(item.name)));
  for (const relation of command.relations) { const key = keyOf(relation.name); if (relationNames.has(key)) issues.push({ code: 'AI_RELATION_NAME_CONFLICT', params: { name: relation.name } }); relationNames.add(key); }

  const allEntityIds = new Set([...document.model.entities.map((item) => item.id), ...command.entities.map((item) => item.id)]);
  const allRelationIds = new Set([...document.model.relations.map((item) => item.id), ...command.relations.map((item) => item.id)]);
  const attributesByEntity = new Map<string, Set<string>>();
  for (const entity of [...document.model.entities, ...command.entities]) attributesByEntity.set(entity.id, new Set(entity.attributes.map((item) => item.id)));
  for (const relation of command.relations) if (!allEntityIds.has(relation.sourceEntityId) || !allEntityIds.has(relation.targetEntityId)) issues.push({ code: 'AI_INVALID_RELATION_REFERENCE', params: { relation: relation.name } });
  for (const constraint of command.constraints) {
    if (constraint.type === 'relation_cardinality') { if (!allRelationIds.has(constraint.relationId)) issues.push({ code: 'AI_INVALID_CONSTRAINT_REFERENCE' }); }
    else if (!allEntityIds.has(constraint.entityId) || !attributesByEntity.get(constraint.entityId)?.has(constraint.attributeId)) issues.push({ code: 'AI_INVALID_CONSTRAINT_REFERENCE' });
  }
  const positionIds = Object.keys(command.positions); const expectedPositionIds = command.entities.map((item) => item.id);
  if (positionIds.length !== expectedPositionIds.length || expectedPositionIds.some((id) => !(id in command.positions)) || positionIds.some((id) => !expectedPositionIds.includes(id))) issues.push({ code: 'AI_INVALID_POSITIONS' });
  if (Object.values(command.positions).some((position) => !Number.isFinite(position.x) || !Number.isFinite(position.y))) issues.push({ code: 'AI_INVALID_POSITIONS' });
  if (command.added.entities !== command.entities.length || command.added.attributes !== command.entities.reduce((sum, item) => sum + item.attributes.length, 0) || command.added.relations !== command.relations.length || command.added.constraints !== command.constraints.length) issues.push({ code: 'AI_INVALID_COUNTS' });
  try {
    DomainDocumentSchema.parse({ ...structuredClone(document), model: { ...structuredClone(document.model), entities: [...structuredClone(document.model.entities), ...structuredClone(command.entities)], relations: [...structuredClone(document.model.relations), ...structuredClone(command.relations)], constraints: [...structuredClone(document.model.constraints), ...structuredClone(command.constraints)] }, editor: { ...structuredClone(document.editor), nodePositions: { ...structuredClone(document.editor.nodePositions), ...structuredClone(command.positions) } } });
  } catch { issues.push({ code: 'AI_INVALID_DOMAIN_INCREMENT' }); }
  if (issues.length) throw new DomainCommandError(issues);
}

export type DomainCommand =
  | { type: 'entity.add'; entity: EntityType; position: { x: number; y: number } }
  | { type: 'entity.update'; entityId: string; changes: Partial<Omit<EntityType, 'id' | 'attributes'>> }
  | { type: 'entity.delete'; entityId: string }
  | { type: 'attribute.add'; entityId: string; attribute: Attribute }
  | { type: 'attribute.update'; entityId: string; attributeId: string; changes: Partial<Omit<Attribute, 'id'>> }
  | { type: 'attribute.delete'; entityId: string; attributeId: string }
  | { type: 'attribute.reorder'; entityId: string; attributeId: string; direction: 'up' | 'down' }
  | { type: 'relation.add'; relation: RelationType }
  | { type: 'relation.update'; relationId: string; changes: Partial<Omit<RelationType, 'id'>> }
  | { type: 'relation.delete'; relationId: string }
  | { type: 'constraint.add'; constraint: Constraint }
  | { type: 'constraint.update'; constraintId: string; constraint: Constraint }
  | { type: 'constraint.delete'; constraintId: string }
  | { type: 'node.move'; entityId: string; position: { x: number; y: number } }
  | { type: 'layout.apply'; positions: Record<string, { x: number; y: number }> }
  | ProposalApplyCommand
  | { type: 'viewport.set'; viewport: { x: number; y: number; zoom: number } }
  | { type: 'canvas.clear' };

export function applyCommand(document: DomainDocument, command: DomainCommand): DomainDocument {
  const next = structuredClone(document);
  const model = next.model;
  switch (command.type) {
    case 'entity.add':
      if (model.entities.some((item) => item.name.toLowerCase() === command.entity.name.toLowerCase())) return next;
      model.entities.push(command.entity);
      next.editor.nodePositions[command.entity.id] = command.position;
      break;
    case 'entity.update': {
      const entity = model.entities.find((item) => item.id === command.entityId);
      if (command.changes.name && model.entities.some((item) => item.id !== command.entityId && item.name.toLowerCase() === command.changes.name?.toLowerCase())) return next;
      if (entity) Object.assign(entity, command.changes);
      break;
    }
    case 'entity.delete': {
      const attributeIds = new Set(model.entities.find((item) => item.id === command.entityId)?.attributes.map((item) => item.id) ?? []);
      const relationIds = new Set(model.relations.filter((item) => item.sourceEntityId === command.entityId || item.targetEntityId === command.entityId).map((item) => item.id));
      model.entities = model.entities.filter((item) => item.id !== command.entityId);
      model.relations = model.relations.filter((item) => !relationIds.has(item.id));
      model.constraints = model.constraints.filter((item) => item.type === 'relation_cardinality' ? !relationIds.has(item.relationId) : item.entityId !== command.entityId && !attributeIds.has(item.attributeId));
      delete next.editor.nodePositions[command.entityId];
      break;
    }
    case 'attribute.add': {
      const entity = model.entities.find((item) => item.id === command.entityId);
      if (entity && !entity.attributes.some((item) => item.name.toLowerCase() === command.attribute.name.toLowerCase())) entity.attributes.push(command.attribute);
      break;
    }
    case 'attribute.update': {
      const entity = model.entities.find((item) => item.id === command.entityId);
      const attribute = entity?.attributes.find((item) => item.id === command.attributeId);
      if (command.changes.name && entity?.attributes.some((item) => item.id !== command.attributeId && item.name.toLowerCase() === command.changes.name?.toLowerCase())) return next;
      if (attribute) Object.assign(attribute, command.changes);
      break;
    }
    case 'attribute.delete': {
      const entity = model.entities.find((item) => item.id === command.entityId);
      if (entity) entity.attributes = entity.attributes.filter((item) => item.id !== command.attributeId);
      model.constraints = model.constraints.filter((item) => item.type === 'relation_cardinality' || item.attributeId !== command.attributeId);
      break;
    }
    case 'attribute.reorder': {
      const attributes = model.entities.find((item) => item.id === command.entityId)?.attributes;
      if (!attributes) break;
      const from = attributes.findIndex((item) => item.id === command.attributeId);
      const to = command.direction === 'up' ? from - 1 : from + 1;
      if (from >= 0 && to >= 0 && to < attributes.length) [attributes[from], attributes[to]] = [attributes[to]!, attributes[from]!];
      break;
    }
    case 'relation.add':
      if (!model.relations.some((item) => item.name.toLowerCase() === command.relation.name.toLowerCase())) model.relations.push(command.relation);
      break;
    case 'relation.update': {
      const relation = model.relations.find((item) => item.id === command.relationId);
      if (command.changes.name && model.relations.some((item) => item.id !== command.relationId && item.name.toLowerCase() === command.changes.name?.toLowerCase())) return next;
      if (relation) Object.assign(relation, command.changes);
      break;
    }
    case 'relation.delete':
      model.relations = model.relations.filter((item) => item.id !== command.relationId);
      model.constraints = model.constraints.filter((item) => item.type !== 'relation_cardinality' || item.relationId !== command.relationId);
      break;
    case 'constraint.add': {
      const duplicate = model.constraints.some((item) => item.type === command.constraint.type && (item.type === 'relation_cardinality' && command.constraint.type === 'relation_cardinality' ? item.relationId === command.constraint.relationId : item.type !== 'relation_cardinality' && command.constraint.type !== 'relation_cardinality' && item.attributeId === command.constraint.attributeId));
      if (!duplicate) model.constraints.push(command.constraint);
      break;
    }
    case 'constraint.update': {
      const index = model.constraints.findIndex((item) => item.id === command.constraintId);
      if (index >= 0) model.constraints[index] = command.constraint;
      break;
    }
    case 'constraint.delete':
      model.constraints = model.constraints.filter((item) => item.id !== command.constraintId);
      break;
    case 'node.move':
      next.editor.nodePositions[command.entityId] = command.position;
      break;
    case 'layout.apply':
      next.editor.nodePositions = structuredClone(command.positions);
      break;
    case 'proposal.apply':
      validateProposalApply(document, command);
      model.entities.push(...structuredClone(command.entities));
      model.relations.push(...structuredClone(command.relations));
      model.constraints.push(...structuredClone(command.constraints));
      Object.assign(next.editor.nodePositions, structuredClone(command.positions));
      break;
    case 'viewport.set':
      next.editor.viewport = command.viewport;
      break;
    case 'canvas.clear':
      model.entities = [];
      model.relations = [];
      model.constraints = [];
      next.editor.nodePositions = {};
      break;
  }
  return next;
}
