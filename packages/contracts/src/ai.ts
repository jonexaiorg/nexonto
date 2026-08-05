import { z } from 'zod';
import type { OntologyProposalV1 } from '@nexonto/domain';

export const AI_MAX_TXT_BYTES = 1024 * 1024;
export const AI_ERROR_CODES = [
  'AI_INPUT_CHANGED', 'AI_REQUEST_IN_PROGRESS', 'AI_CONTEXT_INVALID', 'AI_CONTEXT_TOO_LARGE', 'AI_NOT_CONFIGURED',
  'AI_REQUEST_TIMEOUT', 'AI_PROVIDER_UNAVAILABLE', 'AI_RATE_LIMITED', 'AI_RESPONSE_INVALID', 'AI_RESPONSE_TOO_LARGE', 'AI_PROPOSAL_CONFLICT',
] as const;
export type AiErrorCode = typeof AI_ERROR_CODES[number];

export const AiOutputLocaleSchema = z.enum(['auto', 'en-US', 'zh-CN']);
export const UiLocaleSchema = z.enum(['en-US', 'zh-CN']);
const ProposalIdSchema = z.string().trim().min(1).max(128);
const TechnicalNameSchema = z.string().trim().min(1).max(120);
const OptionalTextSchema = z.string().max(4000).optional();
const BaseFileNameSchema = z.string().trim().min(1).max(255).refine((name) => name.toLowerCase().endsWith('.txt') && !/[\\/\u0000-\u001f]/.test(name) && !/^[A-Za-z]:/.test(name), 'A plain .txt file name is required');

export const TxtContextInputSchema = z.object({
  source: z.literal('txt'), fileName: BaseFileNameSchema, content: z.string().min(1),
}).strict().superRefine((value, context) => {
  if (!value.content.trim()) context.addIssue({ code: 'custom', path: ['content'], message: 'TXT content must not be blank' });
  if (Buffer.byteLength(value.content, 'utf8') > AI_MAX_TXT_BYTES) context.addIssue({ code: 'custom', path: ['content'], message: 'TXT content is too large' });
});

export const GenerateProposalRequestSchema = z.object({
  clientRequestId: z.string().uuid(), expectedContextVersion: z.string().regex(/^[a-f0-9]{64}$/), locale: AiOutputLocaleSchema, fallbackLocale: UiLocaleSchema, context: TxtContextInputSchema.optional(),
}).strict();

const ProposedAttributeSchema = z.object({
  proposalId: ProposalIdSchema, name: TechnicalNameSchema, type: z.enum(['string', 'number', 'integer', 'boolean', 'date', 'datetime', 'enum']), required: z.boolean(), primaryKey: z.boolean(), description: OptionalTextSchema, enumValues: z.array(z.string().max(500)).max(200).optional(),
}).strict();
const ProposedEntitySchema = z.object({
  proposalId: ProposalIdSchema, name: TechnicalNameSchema, displayName: z.string().max(200).optional(), aliases: z.array(z.string().max(200)).max(100), description: OptionalTextSchema, attributes: z.array(ProposedAttributeSchema).max(30),
}).strict();
const ProposedRelationSchema = z.object({
  proposalId: ProposalIdSchema, name: TechnicalNameSchema, sourceEntityName: TechnicalNameSchema, targetEntityName: TechnicalNameSchema, description: OptionalTextSchema,
}).strict();
const ConstraintBaseSchema = z.object({ proposalId: ProposalIdSchema, severity: z.enum(['error', 'warning']) });
const ProposedConstraintSchema = z.discriminatedUnion('type', [
  ConstraintBaseSchema.extend({ type: z.literal('required_attribute'), entityName: TechnicalNameSchema, attributeName: TechnicalNameSchema }).strict(),
  ConstraintBaseSchema.extend({ type: z.literal('unique_attribute'), entityName: TechnicalNameSchema, attributeName: TechnicalNameSchema }).strict(),
  ConstraintBaseSchema.extend({ type: z.literal('value_range'), entityName: TechnicalNameSchema, attributeName: TechnicalNameSchema, min: z.union([z.number().finite(), z.string().max(100)]).optional(), max: z.union([z.number().finite(), z.string().max(100)]).optional() }).strict(),
  ConstraintBaseSchema.extend({ type: z.literal('relation_cardinality'), relationName: TechnicalNameSchema, min: z.number().int().nonnegative(), max: z.union([z.number().int().nonnegative(), z.literal('unbounded')]) }).strict(),
]);

export const OntologyProposalPayloadSchema = z.object({
  proposalSchemaVersion: z.literal(1), entities: z.array(ProposedEntitySchema).max(50), relations: z.array(ProposedRelationSchema).max(100), constraints: z.array(ProposedConstraintSchema).max(100), summary: z.string().max(8000).optional(),
}).strict().superRefine((proposal, context) => {
  const ids = [...proposal.entities.flatMap((entity) => [entity.proposalId, ...entity.attributes.map((attribute) => attribute.proposalId)]), ...proposal.relations.map((item) => item.proposalId), ...proposal.constraints.map((item) => item.proposalId)];
  if (new Set(ids).size !== ids.length) context.addIssue({ code: 'custom', path: ['proposalId'], message: 'proposalId values must be unique' });
  for (const entity of proposal.entities) if (new Set(entity.attributes.map((item) => item.name.toLocaleLowerCase('en-US'))).size !== entity.attributes.length) context.addIssue({ code: 'custom', path: ['entities'], message: `Attribute names must be unique in ${entity.name}` });
});

export const OntologyProposalV1Schema = OntologyProposalPayloadSchema.extend({
  requestId: z.string().min(1),
  basedOn: z.object({
    clientRequestId: z.string().uuid(), domainId: z.string().min(1), displayName: z.string().min(1), description: z.string().min(1), contextVersion: z.string().regex(/^[a-f0-9]{64}$/), requestedLocale: AiOutputLocaleSchema, resolvedLocale: UiLocaleSchema,
    context: z.object({ fileName: BaseFileNameSchema, sizeBytes: z.number().int().positive().max(AI_MAX_TXT_BYTES), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict().optional(),
  }).strict(),
}).strict();

export const AiStatusResponseSchema = z.object({
  enabled: z.boolean(), configured: z.boolean(), providerModel: z.string().max(200).optional(), limits: z.object({ maxTxtBytes: z.number().int().positive(), maxEntities: z.number().int().positive(), maxAttributesPerEntity: z.number().int().positive(), maxRelations: z.number().int().positive(), maxConstraints: z.number().int().positive(), requestTimeoutMs: z.number().int().positive() }).strict(),
}).strict();
export const AiGenerationContextResponseSchema = z.object({ displayName: z.string(), description: z.string(), contextVersion: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const GenerateProposalResponseSchema = z.object({ proposal: OntologyProposalV1Schema, generatedAt: z.string(), providerModel: z.string().max(200).optional() }).strict();

export type TxtContextInput = z.infer<typeof TxtContextInputSchema>;
export type GenerateProposalRequest = z.infer<typeof GenerateProposalRequestSchema>;
export type AiStatusResponse = z.infer<typeof AiStatusResponseSchema>;
export type AiGenerationContextResponse = z.infer<typeof AiGenerationContextResponseSchema>;
export interface GenerateProposalResponse { proposal: OntologyProposalV1; generatedAt: string; providerModel?: string }
export type OntologyProposalPayload = z.infer<typeof OntologyProposalPayloadSchema>;
export type { AiOutputLocale, UiLocale, OntologyProposalV1, ProposedAttribute, ProposedConstraint, ProposedEntity, ProposedRelation, ProposalId } from '@nexonto/domain';
