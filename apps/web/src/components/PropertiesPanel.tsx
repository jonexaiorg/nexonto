import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { type Attribute, type AttributeType, type Constraint, type DomainCommand, type DomainDocument, type Severity } from '@nexonto/domain';
import type { Selection } from '../store/editorStore';
import { Button, ConfirmDialog, FormField, useToast } from '../ui';

const attributeTypes: AttributeType[] = ['string', 'number', 'integer', 'boolean', 'date', 'datetime', 'enum'];
const rangeAttributeTypes: AttributeType[] = ['number', 'integer', 'date', 'datetime'];
type RuleType = Constraint['type'];
const ruleTypes: RuleType[] = ['required_attribute', 'unique_attribute', 'value_range', 'relation_cardinality'];
interface Props { document: DomainDocument; selection: Selection; execute: (command: DomainCommand, selection?: Selection) => void; addAttribute: (entityId: string, type: AttributeType) => void; focusId?: string | undefined; focusField?: string | undefined }

export function PropertiesPanel({ document, selection, execute, addAttribute, focusId, focusField }: Props): ReactNode {
  const { t } = useTranslation();
  const toast = useToast();
  const [confirm, setConfirm] = useState<{ kind: 'entity' | 'relation'; id: string } | null>(null);
  useEffect(() => {
    if (!focusId) return; const timer = window.setTimeout(() => {
      const element = globalThis.document.querySelector<HTMLElement>(`[data-focus-id="${focusId}"]${focusField ? `[data-field="${focusField}"]` : ''}`) ?? globalThis.document.querySelector<HTMLElement>(`[data-focus-id="${focusId}"]`);
      element?.focus(); element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 250); return () => window.clearTimeout(timer);
  }, [focusId, focusField]);
  if (!selection) return <aside className="properties-panel properties-empty"><div><h3>{t('selection.noneTitle')}</h3><p>{t('selection.noneBody')}</p></div></aside>;
  const entity = selection.kind === 'entity' ? document.model.entities.find((item) => item.id === selection.id) : undefined;
  const relation = selection.kind === 'relation' ? document.model.relations.find((item) => item.id === selection.id) : undefined;
  const constraint = selection.kind === 'constraint' ? document.model.constraints.find((item) => item.id === selection.id) : undefined;
  const entityRelations = entity ? document.model.relations.filter((item) => item.sourceEntityId === entity.id || item.targetEntityId === entity.id) : [];
  const entityRules = entity ? document.model.constraints.filter((item) => item.type !== 'relation_cardinality' && item.entityId === entity.id) : [];
  const relationRules = relation ? document.model.constraints.filter((item) => item.type === 'relation_cardinality' && item.relationId === relation.id) : [];

  const updateAttribute = (entityId: string, attribute: Attribute, changes: Partial<Omit<Attribute, 'id'>>) => execute({ type: 'attribute.update', entityId, attributeId: attribute.id, changes });
  const updateConstraint = (current: Constraint, changes: Partial<Constraint>) => execute({ type: 'constraint.update', constraintId: current.id, constraint: { ...current, ...changes } as Constraint });
  const changeConstraintType = (current: Constraint, nextType: RuleType) => {
    if (current.type === nextType) return;
    let next: Constraint | undefined;

    if (nextType === 'relation_cardinality') {
      const relation = document.model.relations.find((candidate) => !document.model.constraints.some((item) => item.id !== current.id && item.type === 'relation_cardinality' && item.relationId === candidate.id));
      if (relation) next = { id: current.id, type: nextType, relationId: relation.id, min: 0, max: 1, severity: current.severity };
      else toast.show(document.model.relations.length ? t('rule.duplicate') : t('rule.noTarget'), 'error');
    } else {
      const currentAttributeId = current.type === 'relation_cardinality' ? undefined : current.attributeId;
      const targets = document.model.entities.flatMap((candidateEntity) => candidateEntity.attributes
        .filter((attribute) => nextType !== 'value_range' || rangeAttributeTypes.includes(attribute.type))
        .map((attribute) => ({ entity: candidateEntity, attribute })))
        .sort((left, right) => Number(right.attribute.id === currentAttributeId) - Number(left.attribute.id === currentAttributeId));
      const target = targets.find(({ attribute }) => !document.model.constraints.some((item) => item.id !== current.id && item.type === nextType && item.attributeId === attribute.id));
      if (target) {
        next = nextType === 'value_range'
          ? { id: current.id, type: nextType, entityId: target.entity.id, attributeId: target.attribute.id, min: 0, max: 1, severity: current.severity }
          : { id: current.id, type: nextType, entityId: target.entity.id, attributeId: target.attribute.id, severity: current.severity };
      } else toast.show(targets.length ? t('rule.duplicate') : t('rule.noTarget'), 'error');
    }

    if (next) execute({ type: 'constraint.update', constraintId: current.id, constraint: next });
  };

  return <aside className="properties-panel">{entity ? <div className="properties-content"><div className="panel-heading"><h2>{t('entity.properties')}</h2><Button variant="ghost" className="icon-button danger-text" onClick={() => setConfirm({ kind: 'entity', id: entity.id })} aria-label={t('common.delete')}><Trash2 size={17} /></Button></div>
    <FormField label={t('common.name')} error={document.model.entities.some((item) => item.id !== entity.id && item.name.toLowerCase() === entity.name.toLowerCase()) ? t('entity.duplicate') : undefined}><input data-focus-id={entity.id} data-field="name" value={entity.name} onChange={(event) => { const name = event.target.value; if (!document.model.entities.some((item) => item.id !== entity.id && item.name.toLowerCase() === name.toLowerCase())) execute({ type: 'entity.update', entityId: entity.id, changes: { name } }); }} /></FormField>
    <FormField label={t('entity.displayName')}><input value={entity.displayName ?? ''} onChange={(event) => execute({ type: 'entity.update', entityId: entity.id, changes: { displayName: event.target.value } })} /></FormField>
    <FormField label={t('entity.aliases')} hint={t('entity.aliasesHint')}><input data-focus-id={entity.id} data-field="aliases" value={entity.aliases.join(', ')} onChange={(event) => execute({ type: 'entity.update', entityId: entity.id, changes: { aliases: [...new Set(event.target.value.split(',').map((item) => item.trim()).filter(Boolean))] } })} /></FormField>
    <FormField label={t('common.description')}><textarea data-focus-id={entity.id} data-field="description" value={entity.description ?? ''} rows={3} onChange={(event) => execute({ type: 'entity.update', entityId: entity.id, changes: { description: event.target.value } })} /></FormField>
    <div className="subsection-heading"><h3>{t('attribute.title')}</h3><Button onClick={() => addAttribute(entity.id, 'string')}><Plus size={15} />{t('attribute.add')}</Button></div>
    <div className="attribute-editor-list">{entity.attributes.map((attribute, index) => <div className="attribute-editor" key={attribute.id}><div className="attribute-editor-top"><strong>{attribute.name || t('attribute.name')}</strong><div><Button variant="ghost" className="tiny-button" disabled={index === 0} onClick={() => execute({ type: 'attribute.reorder', entityId: entity.id, attributeId: attribute.id, direction: 'up' })} aria-label={t('common.moveUp')}><ArrowUp size={14} /></Button><Button variant="ghost" className="tiny-button" disabled={index === entity.attributes.length - 1} onClick={() => execute({ type: 'attribute.reorder', entityId: entity.id, attributeId: attribute.id, direction: 'down' })} aria-label={t('common.moveDown')}><ArrowDown size={14} /></Button><Button variant="ghost" className="tiny-button danger-text" onClick={() => execute({ type: 'attribute.delete', entityId: entity.id, attributeId: attribute.id })} aria-label={t('common.delete')}><Trash2 size={14} /></Button></div></div>
      <FormField label={t('attribute.name')} error={entity.attributes.some((item) => item.id !== attribute.id && item.name.toLowerCase() === attribute.name.toLowerCase()) ? t('attribute.duplicate') : undefined}><input data-focus-id={attribute.id} data-field="name" value={attribute.name} onChange={(event) => { const name = event.target.value; if (!entity.attributes.some((item) => item.id !== attribute.id && item.name.toLowerCase() === name.toLowerCase())) updateAttribute(entity.id, attribute, { name }); }} /></FormField>
      <FormField label={t('attribute.type')}><select value={attribute.type} onChange={(event) => updateAttribute(entity.id, attribute, { type: event.target.value as AttributeType })}>{attributeTypes.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}</select></FormField>
      <div className="check-row"><label><input type="checkbox" checked={attribute.required} onChange={(event) => updateAttribute(entity.id, attribute, { required: event.target.checked })} />{t('common.required')}</label><label><input type="checkbox" checked={attribute.primaryKey} onChange={(event) => updateAttribute(entity.id, attribute, { primaryKey: event.target.checked, ...(event.target.checked ? { required: true } : {}) })} />{t('attribute.primaryKey')}</label></div>
      {attribute.type === 'enum' ? <FormField label={t('attribute.enumValues')} hint={t('attribute.enumHint')}><input data-focus-id={attribute.id} data-field="enumValues" value={(attribute.enumValues ?? []).join(', ')} onChange={(event) => updateAttribute(entity.id, attribute, { enumValues: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} /></FormField> : null}
      <FormField label={t('common.description')}><textarea value={attribute.description ?? ''} rows={2} onChange={(event) => updateAttribute(entity.id, attribute, { description: event.target.value })} /></FormField>
    </div>)}</div>
  </div> : relation ? <div className="properties-content"><div className="panel-heading"><h2>{t('relation.properties')}</h2><Button variant="ghost" className="icon-button danger-text" onClick={() => setConfirm({ kind: 'relation', id: relation.id })} aria-label={t('common.delete')}><Trash2 size={17} /></Button></div>
    <FormField label={t('common.name')}><input data-focus-id={relation.id} data-field="name" value={relation.name} onChange={(event) => { const name = event.target.value; if (!document.model.relations.some((item) => item.id !== relation.id && item.name.toLowerCase() === name.toLowerCase())) execute({ type: 'relation.update', relationId: relation.id, changes: { name } }); }} /></FormField>
    <FormField label={t('relation.source')}><select value={relation.sourceEntityId} onChange={(event) => execute({ type: 'relation.update', relationId: relation.id, changes: { sourceEntityId: event.target.value } })}>{document.model.entities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField>
    <FormField label={t('relation.target')}><select value={relation.targetEntityId} onChange={(event) => execute({ type: 'relation.update', relationId: relation.id, changes: { targetEntityId: event.target.value } })}>{document.model.entities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField>
    <FormField label={t('common.description')}><textarea data-focus-id={relation.id} data-field="description" value={relation.description ?? ''} rows={4} onChange={(event) => execute({ type: 'relation.update', relationId: relation.id, changes: { description: event.target.value } })} /></FormField>
  </div> : constraint ? <div className="properties-content"><div className="panel-heading"><h2>{t('rule.properties')}</h2><Button variant="ghost" className="icon-button danger-text" onClick={() => execute({ type: 'constraint.delete', constraintId: constraint.id }, null)} aria-label={t('common.delete')}><Trash2 size={17} /></Button></div>
    <FormField label={t('rule.type')}><select data-focus-id={constraint.id} value={constraint.type} onChange={(event) => changeConstraintType(constraint, event.target.value as RuleType)}>{ruleTypes.map((type) => <option key={type} value={type}>{t(`rule.${type}`)}</option>)}</select></FormField>
    <FormField label={t('rule.severity')}><select value={constraint.severity} onChange={(event) => updateConstraint(constraint, { severity: event.target.value as Severity })}><option value="error">{t('common.error')}</option><option value="warning">{t('common.warning')}</option></select></FormField>
    {constraint.type === 'relation_cardinality' ? <><FormField label={t('rule.relation')}><select value={constraint.relationId} onChange={(event) => updateConstraint(constraint, { relationId: event.target.value })}>{document.model.relations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField><div className="form-row"><FormField label={t('rule.min')}><input type="number" min="0" value={constraint.min} onChange={(event) => updateConstraint(constraint, { min: Number(event.target.value) })} /></FormField><FormField label={t('rule.max')}><input value={constraint.max} onChange={(event) => updateConstraint(constraint, { max: event.target.value === 'unbounded' ? 'unbounded' : Number(event.target.value) })} /></FormField></div></> : <><FormField label={t('rule.entity')}><select value={constraint.entityId} onChange={(event) => { const nextEntity = document.model.entities.find((item) => item.id === event.target.value); const nextAttribute = nextEntity?.attributes.find((item) => constraint.type !== 'value_range' || rangeAttributeTypes.includes(item.type)); if (nextAttribute) updateConstraint(constraint, { entityId: event.target.value, attributeId: nextAttribute.id }); }}>{document.model.entities.filter((item) => constraint.type !== 'value_range' || item.attributes.some((attribute) => rangeAttributeTypes.includes(attribute.type))).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField><FormField label={t('rule.attribute')}><select value={constraint.attributeId} onChange={(event) => updateConstraint(constraint, { attributeId: event.target.value })}>{document.model.entities.find((item) => item.id === constraint.entityId)?.attributes.filter((item) => constraint.type !== 'value_range' || rangeAttributeTypes.includes(item.type)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField>{constraint.type === 'value_range' ? <div className="form-row"><FormField label={t('rule.min')}><input data-focus-id={constraint.id} data-field="min" value={constraint.min ?? ''} onChange={(event) => updateConstraint(constraint, { min: Number.isNaN(Number(event.target.value)) ? event.target.value : Number(event.target.value) })} /></FormField><FormField label={t('rule.max')}><input data-focus-id={constraint.id} data-field="max" value={constraint.max ?? ''} onChange={(event) => updateConstraint(constraint, { max: Number.isNaN(Number(event.target.value)) ? event.target.value : Number(event.target.value) })} /></FormField></div> : null}</>}
  </div> : <div className="properties-empty"><div><h3>{t('selection.noneTitle')}</h3><p>{t('selection.noneBody')}</p></div></div>}
  <ConfirmDialog open={Boolean(confirm)} title={confirm?.kind === 'entity' ? t('entity.deleteTitle') : t('relation.deleteTitle')} message={confirm?.kind === 'entity' ? t('entity.deleteMessage', { name: entity?.name, relations: entityRelations.length, rules: entityRules.length }) : t('relation.deleteMessage', { name: relation?.name, rules: relationRules.length })} confirmLabel={t('common.delete')} danger onClose={() => setConfirm(null)} onConfirm={() => { if (confirm?.kind === 'entity') execute({ type: 'entity.delete', entityId: confirm.id }, null); else if (confirm) execute({ type: 'relation.delete', relationId: confirm.id }, null); setConfirm(null); }} />
  </aside>;
}
