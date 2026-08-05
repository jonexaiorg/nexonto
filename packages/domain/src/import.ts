import { z } from 'zod';
import { parseDocument } from 'yaml';
import { newId } from './factories.js';
import { AttributeTypeSchema, DomainDocumentSchema, DomainIdSchema, SeveritySchema } from './schemas.js';
import type { Constraint, DomainDocument, EntityType, ExportSchemaV1 } from './types.js';

const MAX_YAML_LENGTH = 1024 * 1024;
const MAX_COLLECTION_SIZE = 2000;
const rangeAttributeTypes = new Set(['number', 'integer', 'date', 'datetime']);

const ExportAttributeSchema = z.object({
  name: z.string().trim().min(1),
  type: AttributeTypeSchema,
  required: z.boolean(),
  primary_key: z.literal(true).optional(),
  description: z.string().optional(),
  enum_values: z.array(z.string()).optional(),
}).strict();

const ExportEntityTypeSchema = z.object({
  name: z.string().trim().min(1),
  aliases: z.array(z.string()),
  description: z.string().optional(),
  attributes: z.array(ExportAttributeSchema).max(MAX_COLLECTION_SIZE),
}).strict();

const ExportRelationTypeSchema = z.object({
  name: z.string().trim().min(1),
  source: z.string().trim().min(1),
  target: z.string().trim().min(1),
  description: z.string().optional(),
}).strict();

const ExportConstraintSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('required_attribute'), entity: z.string().trim().min(1), attribute: z.string().trim().min(1), severity: SeveritySchema }).strict(),
  z.object({ type: z.literal('unique_attribute'), entity: z.string().trim().min(1), attribute: z.string().trim().min(1), severity: SeveritySchema }).strict(),
  z.object({ type: z.literal('value_range'), entity: z.string().trim().min(1), attribute: z.string().trim().min(1), min: z.union([z.number(), z.string()]).optional(), max: z.union([z.number(), z.string()]).optional(), severity: SeveritySchema }).strict(),
  z.object({ type: z.literal('relation_cardinality'), relation: z.string().trim().min(1), min: z.number().int().nonnegative(), max: z.union([z.number().int().nonnegative(), z.literal('unbounded')]), severity: SeveritySchema }).strict(),
]);

export const ExportSchemaV1Schema = z.object({
  version: z.literal(1),
  domain: DomainIdSchema,
  entity_types: z.array(ExportEntityTypeSchema).max(MAX_COLLECTION_SIZE),
  relation_types: z.array(ExportRelationTypeSchema).max(MAX_COLLECTION_SIZE),
  constraints: z.array(ExportConstraintSchema).max(MAX_COLLECTION_SIZE),
  disambiguation: z.object({
    case_insensitive: z.boolean(),
    alias_merge: z.boolean(),
  }).strict(),
}).strict();

export class SchemaImportError extends Error {
  constructor(public readonly code: 'INVALID_YAML' | 'INVALID_SCHEMA' | 'IMPORT_FILE_TOO_LARGE', message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'SchemaImportError';
  }
}

function invalidSchema(message: string, details?: unknown): never {
  throw new SchemaImportError('INVALID_SCHEMA', message, details);
}

function parseSchema(yamlText: string): ExportSchemaV1 {
  if (!yamlText.trim()) throw new SchemaImportError('INVALID_YAML', 'The YAML file is empty');
  if (yamlText.length > MAX_YAML_LENGTH) throw new SchemaImportError('IMPORT_FILE_TOO_LARGE', 'The YAML file exceeds the 1 MB limit');

  let value: unknown;
  try {
    const yamlDocument = parseDocument(yamlText, { uniqueKeys: true });
    if (yamlDocument.errors.length) {
      throw new SchemaImportError('INVALID_YAML', 'The YAML file could not be parsed', yamlDocument.errors.map((error) => error.message));
    }
    value = yamlDocument.toJS({ maxAliasCount: 100 });
  } catch (error) {
    if (error instanceof SchemaImportError) throw error;
    throw new SchemaImportError('INVALID_YAML', 'The YAML file could not be parsed', error instanceof Error ? error.message : undefined);
  }

  const parsed = ExportSchemaV1Schema.safeParse(value);
  if (!parsed.success) {
    throw new SchemaImportError('INVALID_SCHEMA', 'The YAML does not match Schema version 1', parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })));
  }
  return parsed.data as ExportSchemaV1;
}

export function deserializeSchema(yamlText: string, now = new Date().toISOString()): DomainDocument {
  const schema = parseSchema(yamlText);
  const keyOf = (value: string) => schema.disambiguation.case_insensitive ? value.toLowerCase() : value;
  const entityLookup = new Map<string, { entity: EntityType; attributes: Map<string, EntityType['attributes'][number]> }>();

  const entities: EntityType[] = schema.entity_types.map((source, entityIndex) => {
    const entityKey = keyOf(source.name);
    if (entityLookup.has(entityKey)) invalidSchema(`Entity name "${source.name}" is duplicated`, { path: `entity_types.${entityIndex}.name` });
    const attributes = source.attributes.map((attribute, attributeIndex) => {
      if (attribute.primary_key && !attribute.required) invalidSchema(`Primary key attribute "${attribute.name}" must be required`, { path: `entity_types.${entityIndex}.attributes.${attributeIndex}` });
      if (attribute.type !== 'enum' && attribute.enum_values !== undefined) invalidSchema(`Attribute "${attribute.name}" has enum_values but is not an enum`, { path: `entity_types.${entityIndex}.attributes.${attributeIndex}` });
      return {
        id: newId(),
        name: attribute.name,
        type: attribute.type,
        required: attribute.required,
        primaryKey: attribute.primary_key === true,
        ...(attribute.description !== undefined ? { description: attribute.description } : {}),
        ...(attribute.type === 'enum' ? { enumValues: [...(attribute.enum_values ?? [])] } : {}),
      };
    });
    const attributeLookup = new Map<string, EntityType['attributes'][number]>();
    for (const [attributeIndex, attribute] of attributes.entries()) {
      const attributeKey = keyOf(attribute.name);
      if (attributeLookup.has(attributeKey)) invalidSchema(`Attribute name "${attribute.name}" is duplicated in entity "${source.name}"`, { path: `entity_types.${entityIndex}.attributes.${attributeIndex}.name` });
      attributeLookup.set(attributeKey, attribute);
    }
    const entity: EntityType = {
      id: newId(),
      name: source.name,
      aliases: [...source.aliases],
      ...(source.description !== undefined ? { description: source.description } : {}),
      attributes,
    };
    entityLookup.set(entityKey, { entity, attributes: attributeLookup });
    return entity;
  });

  const relationLookup = new Map<string, { id: string; name: string; sourceEntityId: string; targetEntityId: string; description?: string }>();
  const relations = schema.relation_types.map((source, relationIndex) => {
    const relationKey = keyOf(source.name);
    if (relationLookup.has(relationKey)) invalidSchema(`Relation name "${source.name}" is duplicated`, { path: `relation_types.${relationIndex}.name` });
    const sourceEntity = entityLookup.get(keyOf(source.source))?.entity;
    const targetEntity = entityLookup.get(keyOf(source.target))?.entity;
    if (!sourceEntity) invalidSchema(`Relation "${source.name}" references unknown source entity "${source.source}"`, { path: `relation_types.${relationIndex}.source` });
    if (!targetEntity) invalidSchema(`Relation "${source.name}" references unknown target entity "${source.target}"`, { path: `relation_types.${relationIndex}.target` });
    const relation = {
      id: newId(),
      name: source.name,
      sourceEntityId: sourceEntity.id,
      targetEntityId: targetEntity.id,
      ...(source.description !== undefined ? { description: source.description } : {}),
    };
    relationLookup.set(relationKey, relation);
    return relation;
  });

  const constraintKeys = new Set<string>();
  const constraints: Constraint[] = schema.constraints.map((source, constraintIndex) => {
    const id = newId();
    let constraint: Constraint;
    let targetKey: string;
    if (source.type === 'relation_cardinality') {
      const relation = relationLookup.get(keyOf(source.relation));
      if (!relation) invalidSchema(`Constraint references unknown relation "${source.relation}"`, { path: `constraints.${constraintIndex}.relation` });
      if (source.max !== 'unbounded' && source.max < source.min) invalidSchema('Relation cardinality maximum must be greater than or equal to minimum', { path: `constraints.${constraintIndex}.max` });
      constraint = { id, type: source.type, relationId: relation.id, min: source.min, max: source.max, severity: source.severity };
      targetKey = `${source.type}|${relation.id}`;
    } else {
      const entityEntry = entityLookup.get(keyOf(source.entity));
      if (!entityEntry) invalidSchema(`Constraint references unknown entity "${source.entity}"`, { path: `constraints.${constraintIndex}.entity` });
      const attribute = entityEntry.attributes.get(keyOf(source.attribute));
      if (!attribute) invalidSchema(`Constraint references unknown attribute "${source.attribute}" on entity "${source.entity}"`, { path: `constraints.${constraintIndex}.attribute` });
      if (source.type === 'value_range' && !rangeAttributeTypes.has(attribute.type)) invalidSchema(`Value range constraint requires a compatible attribute, received "${attribute.type}"`, { path: `constraints.${constraintIndex}.attribute` });
      constraint = source.type === 'value_range'
        ? { id, type: source.type, entityId: entityEntry.entity.id, attributeId: attribute.id, ...(source.min !== undefined ? { min: source.min } : {}), ...(source.max !== undefined ? { max: source.max } : {}), severity: source.severity }
        : { id, type: source.type, entityId: entityEntry.entity.id, attributeId: attribute.id, severity: source.severity };
      targetKey = `${source.type}|${attribute.id}`;
    }
    if (constraintKeys.has(targetKey)) invalidSchema('A duplicate constraint targets the same item', { path: `constraints.${constraintIndex}` });
    constraintKeys.add(targetKey);
    return constraint;
  });

  const nodePositions = Object.fromEntries(entities.map((entity, index) => [entity.id, { x: (index % 4) * 280, y: Math.floor(index / 4) * 180 }]));
  return DomainDocumentSchema.parse({
    storageVersion: 1,
    schemaVersion: 1,
    revision: 0,
    domain: { id: schema.domain, displayName: schema.domain },
    model: {
      entities,
      relations,
      constraints,
      disambiguation: { caseInsensitive: schema.disambiguation.case_insensitive, aliasMerge: schema.disambiguation.alias_merge },
    },
    editor: { nodePositions, viewport: { x: 0, y: 0, zoom: 1 } },
    savedAt: now,
  }) as DomainDocument;
}
