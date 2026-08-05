import { describe, expect, it } from 'vitest';
import { applyCommand, DomainCommandError } from './commands.js';
import { createEmptyDocument } from './factories.js';
import { analyzeProposal, buildProposalApplyPlan, type OntologyProposalV1 } from './proposal.js';

const proposal = (): OntologyProposalV1 => ({
  proposalSchemaVersion: 1, requestId: 'server-request', basedOn: { clientRequestId: '2bbdcc0b-2226-4b95-aa0a-e7fd4570a3a6', domainId: 'test-domain', displayName: 'Test', description: 'Test description', contextVersion: 'a'.repeat(64), requestedLocale: 'auto', resolvedLocale: 'en-US' },
  entities: [
    { proposalId: 'person', name: 'Person', aliases: [], attributes: [{ proposalId: 'person-id', name: 'person_id', type: 'string', required: true, primaryKey: true }, { proposalId: 'age', name: 'age', type: 'integer', required: false, primaryKey: false }] },
    { proposalId: 'company', name: 'Company', aliases: [], attributes: [{ proposalId: 'company-id', name: 'company_id', type: 'string', required: true, primaryKey: true }] },
  ],
  relations: [{ proposalId: 'works-for', name: 'WORKS_FOR', sourceEntityName: 'Person', targetEntityName: 'Company' }],
  constraints: [{ proposalId: 'age-range', type: 'value_range', entityName: 'Person', attributeName: 'age', min: 0, severity: 'warning' }, { proposalId: 'works-cardinality', type: 'relation_cardinality', relationName: 'WORKS_FOR', min: 0, max: 1, severity: 'warning' }],
});

describe('AI proposal analysis and apply', () => {
  it('selects safe candidates and cascades dependency cancellation without silent selection', () => {
    const document = createEmptyDocument({ id: 'test-domain', displayName: 'Test', description: 'Test description' }); const value = proposal();
    const initial = analyzeProposal(document, value); expect(initial.selectedIds).toEqual(new Set(['person', 'company', 'works-for', 'age-range', 'works-cardinality']));
    const selected = new Set(initial.selectedIds); selected.delete('company');
    const changed = analyzeProposal(document, value, selected);
    expect(changed.selectedIds.has('company')).toBe(false); expect(changed.selectedIds.has('works-for')).toBe(false); expect(changed.selectedIds.has('works-cardinality')).toBe(false); expect(changed.selectedIds.has('person')).toBe(true);
  });

  it('builds stable-id increments and applies all content atomically', () => {
    const document = createEmptyDocument({ id: 'test-domain', displayName: 'Test', description: 'Test description' }); const value = proposal(); const selected = analyzeProposal(document, value).selectedIds;
    const result = buildProposalApplyPlan(document, value, selected); expect(result.ok).toBe(true); if (!result.ok) return;
    const positions = Object.fromEntries(result.plan.entities.map((entity, index) => [entity.id, { x: 80 + index * 300, y: 80 }]));
    const next = applyCommand(document, { type: 'proposal.apply', ...result.plan, positions });
    expect(next.model.entities).toHaveLength(2); expect(next.model.relations[0]?.sourceEntityId).toBe(next.model.entities.find((item) => item.name === 'Person')?.id); expect(next.model.constraints).toHaveLength(2); expect(document.model.entities).toHaveLength(0);
  });

  it('reuses an identical existing entity and blocks a conflict against the latest document', () => {
    const document = createEmptyDocument({ id: 'test-domain', displayName: 'Test', description: 'Test description' }); const value = proposal();
    document.model.entities.push({ id: 'existing-person', name: 'Person', aliases: [], attributes: value.entities[0]!.attributes.map((item, index) => ({ id: `existing-attribute-${index}`, name: item.name, type: item.type, required: item.required, primaryKey: item.primaryKey })) });
    const analysis = analyzeProposal(document, value); expect(analysis.candidates.find((item) => item.proposalId === 'person')?.status).toBe('existing');
    document.model.entities[0]!.description = 'Changed existing content';
    expect(analyzeProposal(document, value).candidates.find((item) => item.proposalId === 'person')?.status).toBe('nameConflict');
  });

  it('throws before mutation when a command contains conflicting names or invalid positions', () => {
    const document = createEmptyDocument({ id: 'test-domain', displayName: 'Test' }); document.model.entities.push({ id: 'existing', name: 'Person', aliases: [], attributes: [] }); document.editor.nodePositions.existing = { x: 0, y: 0 };
    const entity = { id: 'new', name: 'Person', aliases: [], attributes: [] };
    expect(() => applyCommand(document, { type: 'proposal.apply', entities: [entity], relations: [], constraints: [], positions: {}, added: { entities: 1, attributes: 0, relations: 0, constraints: 0 }, reused: { entities: 0, attributes: 0, relations: 0, constraints: 0 } })).toThrow(DomainCommandError);
    expect(document.model.entities).toHaveLength(1);
  });
});
