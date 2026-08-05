import { describe, expect, it } from 'vitest';
import { applyCommand, checkForExport, createEmptyDocument, newId, serializeSchema, toExportSchema, type Attribute, type EntityType, type RelationType } from './index.js';

const entity = (name: string, attributes: Attribute[] = []): EntityType => ({ id: newId(), name, aliases: [], attributes });

describe('domain commands', () => {
  it('keeps ID references stable through rename and cascades entity deletion', () => {
    let document = createEmptyDocument({ id: 'test-domain', displayName: 'Test' }, '2026-01-01T00:00:00.000Z');
    const idAttribute: Attribute = { id: newId(), name: 'id', type: 'string', required: true, primaryKey: true };
    const person = entity('Person', [idAttribute]);
    const company = entity('Company');
    const relation: RelationType = { id: newId(), name: 'WORKS_FOR', sourceEntityId: person.id, targetEntityId: company.id };
    document = applyCommand(document, { type: 'entity.add', entity: person, position: { x: 10, y: 20 } });
    document = applyCommand(document, { type: 'entity.add', entity: company, position: { x: 300, y: 20 } });
    document = applyCommand(document, { type: 'relation.add', relation });
    document = applyCommand(document, { type: 'constraint.add', constraint: { id: newId(), type: 'unique_attribute', entityId: person.id, attributeId: idAttribute.id, severity: 'error' } });
    document = applyCommand(document, { type: 'constraint.add', constraint: { id: newId(), type: 'relation_cardinality', relationId: relation.id, min: 0, max: 1, severity: 'warning' } });

    document = applyCommand(document, { type: 'entity.update', entityId: person.id, changes: { name: 'Individual' } });
    expect(document.model.relations[0]?.sourceEntityId).toBe(person.id);
    expect(document.model.constraints.find((item) => item.type === 'unique_attribute')).toMatchObject({ entityId: person.id, attributeId: idAttribute.id });

    document = applyCommand(document, { type: 'entity.delete', entityId: person.id });
    expect(document.model.entities.map((item) => item.id)).toEqual([company.id]);
    expect(document.model.relations).toEqual([]);
    expect(document.model.constraints).toEqual([]);
  });

  it('prevents case-insensitive duplicates and records layout as one command result', () => {
    let document = createEmptyDocument({ id: 'test-domain', displayName: 'Test' });
    const first = entity('Person');
    document = applyCommand(document, { type: 'entity.add', entity: first, position: { x: 0, y: 0 } });
    document = applyCommand(document, { type: 'entity.add', entity: entity('person'), position: { x: 20, y: 20 } });
    expect(document.model.entities).toHaveLength(1);
    document = applyCommand(document, { type: 'layout.apply', positions: { [first.id]: { x: 120, y: 80 } } });
    expect(document.editor.nodePositions[first.id]).toEqual({ x: 120, y: 80 });
  });
});

describe('export checks and mapping', () => {
  it('blocks invalid primary keys and exports valid primary_key without editor metadata', () => {
    let document = createEmptyDocument({ id: 'test-domain', displayName: 'Test' });
    const idAttribute: Attribute = { id: newId(), name: 'record_id', type: 'string', required: false, primaryKey: true };
    const record = entity('Record', [idAttribute]); record.description = 'A record';
    document = applyCommand(document, { type: 'entity.add', entity: record, position: { x: 42, y: 33 } });
    expect(checkForExport(document).map((item) => item.code)).toContain('checks.attribute.primaryKeyRequired');
    document = applyCommand(document, { type: 'attribute.update', entityId: record.id, attributeId: idAttribute.id, changes: { required: true } });
    const schema = toExportSchema(document);
    expect(schema.entity_types[0]?.attributes[0]).toMatchObject({ name: 'record_id', required: true, primary_key: true });
    const yaml = serializeSchema(document);
    expect(yaml).toContain('primary_key: true');
    expect(yaml).not.toContain('nodePositions');
    expect(yaml).not.toContain(record.id);
  });
});
