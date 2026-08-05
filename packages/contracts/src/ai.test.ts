import { describe, expect, it } from 'vitest';
import { AI_MAX_TXT_BYTES, GenerateProposalRequestSchema, OntologyProposalPayloadSchema } from './ai.js';
import { validProposalPayload } from './ai.fixtures.js';

describe('AI contracts', () => {
  it('accepts the fixed complete proposal and rejects unknown fields', () => {
    expect(OntologyProposalPayloadSchema.parse(validProposalPayload).entities).toHaveLength(2);
    expect(OntologyProposalPayloadSchema.safeParse({ ...validProposalPayload, markdown: '# unsafe' }).success).toBe(false);
  });
  it('rejects unknown rule types and duplicate proposal ids', () => {
    const unknown = structuredClone(validProposalPayload) as Record<string, unknown>; unknown.constraints = [{ proposalId: 'x', type: 'script', severity: 'error' }];
    expect(OntologyProposalPayloadSchema.safeParse(unknown).success).toBe(false);
    const duplicate = structuredClone(validProposalPayload); duplicate.relations[0]!.proposalId = duplicate.entities[0]!.proposalId;
    expect(OntologyProposalPayloadSchema.safeParse(duplicate).success).toBe(false);
  });
  it('validates TXT names, blank content, bytes, and strict request fields', () => {
    const base = { clientRequestId: '2bbdcc0b-2226-4b95-aa0a-e7fd4570a3a6', expectedContextVersion: 'a'.repeat(64), locale: 'auto', fallbackLocale: 'en-US' };
    expect(GenerateProposalRequestSchema.safeParse(base).success).toBe(true);
    expect(GenerateProposalRequestSchema.safeParse({ ...base, context: { source: 'txt', fileName: '../secret.txt', content: 'x' } }).success).toBe(false);
    expect(GenerateProposalRequestSchema.safeParse({ ...base, context: { source: 'txt', fileName: 'context.txt', content: '  ' } }).success).toBe(false);
    expect(GenerateProposalRequestSchema.safeParse({ ...base, context: { source: 'txt', fileName: 'context.txt', content: '界'.repeat(Math.ceil(AI_MAX_TXT_BYTES / 3) + 1) } }).success).toBe(false);
    expect(GenerateProposalRequestSchema.safeParse({ ...base, extra: true }).success).toBe(false);
  });
});
