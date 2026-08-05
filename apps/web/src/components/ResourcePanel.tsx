import { useEffect, useState, type ReactNode } from 'react';
import { Boxes, Link2, Plus, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { newId, type AttributeType, type Constraint, type DomainCommand, type DomainDocument } from '@nexonto/domain';
import type { Selection } from '../store/editorStore';
import { Button, FormField, useToast } from '../ui';

const attributeTypes: AttributeType[] = ['string', 'number', 'integer', 'boolean', 'date', 'datetime', 'enum'];
const rangeAttributeTypes: AttributeType[] = ['number', 'integer', 'date', 'datetime'];

interface Props {
  document: DomainDocument;
  selection: Selection;
  execute: (command: DomainCommand, selection?: Selection) => void;
  select: (selection: Selection) => void;
  addEntity: () => void;
  addAttribute: (entityId: string, type: AttributeType) => void;
}

export function ResourcePanel({ document, selection, execute, select, addEntity, addAttribute }: Props): ReactNode {
  const { t } = useTranslation();
  const toast = useToast();
  const [tab, setTab] = useState<'entities' | 'relations' | 'rules'>('entities');
  const entities = document.model.entities;
  const selectedEntityId = selection?.kind === 'entity' ? selection.id : entities[0]?.id;
  const [relationName, setRelationName] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');

  useEffect(() => {
    if (!sourceId && entities[0]) setSourceId(entities[0].id);
    if (!targetId && entities[1]) setTargetId(entities[1].id);
    else if (!targetId && entities[0]) setTargetId(entities[0].id);
  }, [entities, sourceId, targetId]);

  const addRelation = () => {
    if (!sourceId || !targetId) {
      toast.show(t('relation.needEntities'), 'error');
      return;
    }
    let number = document.model.relations.length + 1;
    let name = relationName.trim() || t('relation.newName', { number });
    while (!relationName.trim() && document.model.relations.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      number += 1;
      name = t('relation.newName', { number });
    }
    if (document.model.relations.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      toast.show(t('relation.duplicate'), 'error');
      return;
    }
    const id = newId();
    execute({ type: 'relation.add', relation: { id, name, sourceEntityId: sourceId, targetEntityId: targetId } }, { kind: 'relation', id });
    setRelationName('');
  };

  const addRule = () => {
    const id = newId();
    const constraints = document.model.constraints;
    const attributeTargets = entities.flatMap((entity) => entity.attributes.map((attribute) => ({ entity, attribute })));
    const requiredTarget = attributeTargets.find(({ attribute }) => !constraints.some((item) => item.type === 'required_attribute' && item.attributeId === attribute.id));
    const uniqueTarget = attributeTargets.find(({ attribute }) => !constraints.some((item) => item.type === 'unique_attribute' && item.attributeId === attribute.id));
    const rangeTarget = attributeTargets.find(({ attribute }) => rangeAttributeTypes.includes(attribute.type) && !constraints.some((item) => item.type === 'value_range' && item.attributeId === attribute.id));
    const relationTarget = document.model.relations.find((relation) => !constraints.some((item) => item.type === 'relation_cardinality' && item.relationId === relation.id));
    let constraint: Constraint | undefined;

    if (requiredTarget) {
      constraint = { id, type: 'required_attribute', entityId: requiredTarget.entity.id, attributeId: requiredTarget.attribute.id, severity: 'error' };
    } else if (uniqueTarget) {
      constraint = { id, type: 'unique_attribute', entityId: uniqueTarget.entity.id, attributeId: uniqueTarget.attribute.id, severity: 'error' };
    } else if (rangeTarget) {
      constraint = { id, type: 'value_range', entityId: rangeTarget.entity.id, attributeId: rangeTarget.attribute.id, min: 0, max: 1, severity: 'error' };
    } else if (relationTarget) {
      constraint = { id, type: 'relation_cardinality', relationId: relationTarget.id, min: 0, max: 1, severity: 'error' };
    }

    if (!constraint) {
      toast.show(attributeTargets.length || document.model.relations.length ? t('rule.duplicate') : t('rule.noTarget'), 'error');
      return;
    }
    execute({ type: 'constraint.add', constraint }, { kind: 'constraint', id });
  };

  return <aside className="resource-panel">
    <div className="resource-tabs" role="tablist">
      <button className={tab === 'entities' ? 'active' : ''} onClick={() => setTab('entities')}><Boxes size={15} />{t('tabs.entities')}</button>
      <button className={tab === 'relations' ? 'active' : ''} onClick={() => setTab('relations')}><Link2 size={15} />{t('tabs.relations')}</button>
      <button className={tab === 'rules' ? 'active' : ''} onClick={() => setTab('rules')}><ShieldCheck size={15} />{t('tabs.rules')}</button>
    </div>
    {tab === 'entities'
      ? <Button variant="ghost" className="resource-add-action" draggable onDragStart={(event) => event.dataTransfer.setData('application/nexonto', 'entity')} onClick={addEntity}><Plus size={15} />{t('entity.addCustom')}</Button>
      : tab === 'relations'
        ? <Button variant="ghost" className="resource-add-action" draggable onDragStart={(event) => event.dataTransfer.setData('application/nexonto', 'relation')} onClick={addRelation} disabled={!entities.length}><Plus size={15} />{t('relation.add')}</Button>
        : <Button variant="ghost" className="resource-add-action" draggable onDragStart={(event) => event.dataTransfer.setData('application/nexonto', 'rule:required_attribute')} onClick={addRule}><Plus size={15} />{t('rule.add')}</Button>}
    <div className="resource-content">
      {tab === 'entities' ? <>
        <div className="resource-section"><h3>{t('tabs.entities')}</h3><div className="resource-list">{entities.map((entity) => <button className={selection?.kind === 'entity' && selection.id === entity.id ? 'selected' : ''} key={entity.id} onClick={() => select({ kind: 'entity', id: entity.id })}><span>{entity.displayName || entity.name}</span><small>{entity.attributes.length}</small></button>)}</div></div>
        <div className="resource-section"><h3>{t('attribute.title')}</h3><p className="resource-hint">{t('attribute.dropHint')}</p><div className="type-grid">{attributeTypes.map((type) => <button draggable key={type} onDragStart={(event) => event.dataTransfer.setData('application/nexonto', `attribute:${type}`)} onClick={() => selectedEntityId ? addAttribute(selectedEntityId, type) : toast.show(t('selection.noneBody'), 'error')}>{t(`types.${type}`)}</button>)}</div></div>
      </> : tab === 'relations' ? <>
        <div className="resource-section"><h3>{t('tabs.relations')}</h3><div className="resource-list">{document.model.relations.map((relation) => <button className={selection?.kind === 'relation' && selection.id === relation.id ? 'selected' : ''} key={relation.id} onClick={() => select({ kind: 'relation', id: relation.id })}><span>{relation.name}</span><small>→</small></button>)}</div></div>
        <div className="mini-form"><FormField label={t('common.name')}><input value={relationName} placeholder={t('relation.newName', { number: document.model.relations.length + 1 })} onChange={(event) => setRelationName(event.target.value)} /></FormField><FormField label={t('relation.source')}><select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>{entities.map((entity) => <option value={entity.id} key={entity.id}>{entity.name}</option>)}</select></FormField><FormField label={t('relation.target')}><select value={targetId} onChange={(event) => setTargetId(event.target.value)}>{entities.map((entity) => <option value={entity.id} key={entity.id}>{entity.name}</option>)}</select></FormField></div>
      </> : <div className="resource-section"><h3>{t('tabs.rules')}</h3><div className="resource-list">{document.model.constraints.map((constraint) => <button className={selection?.kind === 'constraint' && selection.id === constraint.id ? 'selected' : ''} key={constraint.id} onClick={() => select({ kind: 'constraint', id: constraint.id })}><span>{t(`rule.${constraint.type}`)}</span><small>{t(`common.${constraint.severity}`)}</small></button>)}</div></div>}
    </div>
  </aside>;
}
