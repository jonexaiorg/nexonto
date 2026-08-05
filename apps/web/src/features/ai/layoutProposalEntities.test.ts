import { describe, expect, it } from 'vitest';
import { createEmptyDocument, type ProposalApplyPlan } from '@nexonto/domain';
import { layoutProposalEntities } from './layoutProposalEntities.js';

describe('proposal layout', () => {
  it('places only new entities to the right without changing existing positions', () => {
    const document = createEmptyDocument({ id: 'layout-domain', displayName: 'Layout' }); document.model.entities.push({ id: 'existing', name: 'Existing', aliases: [], attributes: [] }); document.editor.nodePositions.existing = { x: 100, y: 120 };
    const plan: ProposalApplyPlan = { entities: [{ id: 'new-a', name: 'A', aliases: [], attributes: [] }, { id: 'new-b', name: 'B', aliases: [], attributes: [] }], relations: [{ id: 'relation', name: 'LINKS', sourceEntityId: 'new-a', targetEntityId: 'new-b' }], constraints: [], added: { entities: 2, attributes: 0, relations: 1, constraints: 0 }, reused: { entities: 0, attributes: 0, relations: 0, constraints: 0 } };
    const positions = layoutProposalEntities(document, plan);
    expect(Object.keys(positions).sort()).toEqual(['new-a', 'new-b']); expect(positions['new-a']!.x).toBeGreaterThan(320); expect(document.editor.nodePositions.existing).toEqual({ x: 100, y: 120 });
  });
});
