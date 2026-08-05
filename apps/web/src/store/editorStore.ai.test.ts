import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyDocument, type ProposalApplyCommand } from '@nexonto/domain';
import { useEditorStore } from './editorStore.js';

const command: ProposalApplyCommand = { type: 'proposal.apply', entities: [{ id: 'entity', name: 'Person', aliases: [], attributes: [{ id: 'attribute', name: 'person_id', type: 'string', required: true, primaryKey: true }] }], relations: [], constraints: [], positions: { entity: { x: 80, y: 80 } }, added: { entities: 1, attributes: 1, relations: 0, constraints: 0 }, reused: { entities: 0, attributes: 0, relations: 0, constraints: 0 } };
describe('editor AI apply history', () => {
  beforeEach(() => useEditorStore.getState().reset());
  it('records a proposal apply as one undo/redo step without saving', () => {
    useEditorStore.getState().initialize(createEmptyDocument({ id: 'editor-domain', displayName: 'Editor' })); useEditorStore.getState().execute(command, null);
    expect(useEditorStore.getState().workingDocument?.model.entities).toHaveLength(1); expect(useEditorStore.getState().past).toHaveLength(1); expect(useEditorStore.getState().dirty).toBe(true); expect(useEditorStore.getState().savedDocument?.model.entities).toHaveLength(0);
    useEditorStore.getState().undo(); expect(useEditorStore.getState().workingDocument?.model.entities).toHaveLength(0);
    useEditorStore.getState().redo(); expect(useEditorStore.getState().workingDocument?.model.entities[0]?.id).toBe('entity'); expect(useEditorStore.getState().workingDocument?.editor.nodePositions.entity).toEqual({ x: 80, y: 80 });
  });
});
