import { z } from 'zod';

export const DomainIdSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{1,47}$/);
export const AttributeTypeSchema = z.enum(['string', 'number', 'integer', 'boolean', 'date', 'datetime', 'enum']);
export const SeveritySchema = z.enum(['error', 'warning']);

export const AttributeSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  type: AttributeTypeSchema,
  required: z.boolean(),
  primaryKey: z.boolean(),
  description: z.string().optional(),
  enumValues: z.array(z.string()).optional(),
});

export const EntityTypeSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  displayName: z.string().optional(),
  aliases: z.array(z.string()),
  description: z.string().optional(),
  attributes: z.array(AttributeSchema),
});

export const RelationTypeSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  sourceEntityId: z.string().min(1),
  targetEntityId: z.string().min(1),
  description: z.string().optional(),
});

const ConstraintBaseSchema = z.object({ id: z.string().min(1), severity: SeveritySchema });
export const ConstraintSchema = z.discriminatedUnion('type', [
  ConstraintBaseSchema.extend({
    type: z.literal('required_attribute'),
    entityId: z.string().min(1),
    attributeId: z.string().min(1),
  }),
  ConstraintBaseSchema.extend({
    type: z.literal('unique_attribute'),
    entityId: z.string().min(1),
    attributeId: z.string().min(1),
  }),
  ConstraintBaseSchema.extend({
    type: z.literal('value_range'),
    entityId: z.string().min(1),
    attributeId: z.string().min(1),
    min: z.union([z.number(), z.string()]).optional(),
    max: z.union([z.number(), z.string()]).optional(),
  }),
  ConstraintBaseSchema.extend({
    type: z.literal('relation_cardinality'),
    relationId: z.string().min(1),
    min: z.number().int(),
    max: z.union([z.number().int(), z.literal('unbounded')]),
  }),
]);

export const DomainDocumentSchema = z.object({
  storageVersion: z.literal(1),
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative(),
  domain: z.object({
    id: DomainIdSchema,
    displayName: z.string().min(1),
    description: z.string().optional(),
  }),
  model: z.object({
    entities: z.array(EntityTypeSchema),
    relations: z.array(RelationTypeSchema),
    constraints: z.array(ConstraintSchema),
    disambiguation: z.object({ caseInsensitive: z.boolean(), aliasMerge: z.boolean() }),
  }),
  editor: z.object({
    nodePositions: z.record(z.string(), z.object({ x: z.number(), y: z.number() })),
    viewport: z.object({ x: z.number(), y: z.number(), zoom: z.number().min(0.3).max(2) }),
  }),
  savedAt: z.string(),
});

export const DomainSummarySchema = z.object({
  id: DomainIdSchema,
  displayName: z.string().min(1),
  description: z.string().optional(),
  schemaVersion: z.literal(1),
  entityCount: z.number().int().nonnegative(),
  relationCount: z.number().int().nonnegative(),
  ruleCount: z.number().int().nonnegative(),
  updatedAt: z.string(),
  revision: z.number().int().nonnegative(),
});
