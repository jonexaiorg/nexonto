import { newId } from './factories.js';
import type { Attribute, AttributeType, Constraint, DomainDocument, EntityType, RelationType, Severity } from './types.js';

export type AiOutputLocale = 'auto' | 'en-US' | 'zh-CN';
export type UiLocale = 'en-US' | 'zh-CN';
export type ProposalId = string;

export interface ProposedAttribute {
  proposalId: ProposalId;
  name: string;
  type: AttributeType;
  required: boolean;
  primaryKey: boolean;
  description?: string;
  enumValues?: string[];
}

export interface ProposedEntity {
  proposalId: ProposalId;
  name: string;
  displayName?: string;
  aliases: string[];
  description?: string;
  attributes: ProposedAttribute[];
}

export interface ProposedRelation {
  proposalId: ProposalId;
  name: string;
  sourceEntityName: string;
  targetEntityName: string;
  description?: string;
}

interface ProposedConstraintBase { proposalId: ProposalId; severity: Severity }
export type ProposedConstraint =
  | (ProposedConstraintBase & { type: 'required_attribute' | 'unique_attribute'; entityName: string; attributeName: string })
  | (ProposedConstraintBase & { type: 'value_range'; entityName: string; attributeName: string; min?: number | string; max?: number | string })
  | (ProposedConstraintBase & { type: 'relation_cardinality'; relationName: string; min: number; max: number | 'unbounded' });

export interface OntologyProposalV1 {
  proposalSchemaVersion: 1;
  requestId: string;
  basedOn: {
    clientRequestId: string;
    domainId: string;
    displayName: string;
    description: string;
    contextVersion: string;
    requestedLocale: AiOutputLocale;
    resolvedLocale: UiLocale;
    context?: { fileName: string; sizeBytes: number; sha256: string };
  };
  entities: ProposedEntity[];
  relations: ProposedRelation[];
  constraints: ProposedConstraint[];
  summary?: string;
}

export type CandidateKind = 'entity' | 'attribute' | 'relation' | 'constraint';
export type CandidateStatus = 'ready' | 'existing' | 'nameConflict' | 'dependencyMissing' | 'invalidReference' | 'typeIncompatible';

export interface CandidateAnalysis {
  proposalId: ProposalId;
  kind: CandidateKind;
  status: CandidateStatus;
  selectable: boolean;
  selected: boolean;
  dependencyIds: ProposalId[];
  resolvedTargetIds?: string[];
  issueCode?: string;
  issueParams?: Record<string, string | number>;
}

export interface ProposalCounts { entities: number; attributes: number; relations: number; constraints: number }
export interface ProposalAnalysis {
  candidates: CandidateAnalysis[];
  selectedIds: ReadonlySet<ProposalId>;
  added: ProposalCounts;
  reused: ProposalCounts;
  notApplied: ProposalCounts;
}

export interface ApplyCounts extends ProposalCounts {}
export interface ProposalApplyPlan {
  entities: EntityType[];
  relations: RelationType[];
  constraints: Constraint[];
  added: ApplyCounts;
  reused: ApplyCounts;
}
export interface ProposalApplyCommand extends ProposalApplyPlan {
  type: 'proposal.apply';
  positions: Record<string, { x: number; y: number }>;
}
export interface ProposalApplyIssue {
  code: string;
  proposalId?: string;
  params?: Record<string, string | number>;
}
export type BuildProposalApplyResult = { ok: true; plan: ProposalApplyPlan } | { ok: false; issues: ProposalApplyIssue[] };

export function normalizeTechnicalName(value: string, caseInsensitive: boolean): string {
  const normalized = value.normalize('NFC');
  return caseInsensitive ? normalized.toLocaleLowerCase('en-US') : normalized;
}

const cleanOptional = <T extends Record<string, unknown>>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
const equalJson = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);
const comparableAttribute = (attribute: Attribute | ProposedAttribute) => cleanOptional({ name: attribute.name, type: attribute.type, required: attribute.required, primaryKey: attribute.primaryKey, description: attribute.description, enumValues: attribute.enumValues });
const comparableEntity = (entity: EntityType | ProposedEntity) => cleanOptional({ name: entity.name, displayName: entity.displayName, aliases: entity.aliases, description: entity.description, attributes: entity.attributes.map(comparableAttribute) });

function uniqueByName<T extends { name: string }>(items: readonly T[], name: string, document: DomainDocument): T[] {
  const key = normalizeTechnicalName(name, document.model.disambiguation.caseInsensitive);
  return items.filter((item) => normalizeTechnicalName(item.name, document.model.disambiguation.caseInsensitive) === key);
}

function existingEntityReferences(document: DomainDocument, name: string): EntityType[] {
  const technical = uniqueByName(document.model.entities, name, document);
  if (technical.length) return technical;
  if (!document.model.disambiguation.aliasMerge) return [];
  const key = normalizeTechnicalName(name, document.model.disambiguation.caseInsensitive);
  return document.model.entities.filter((entity) => entity.aliases.some((alias) => normalizeTechnicalName(alias, document.model.disambiguation.caseInsensitive) === key));
}

function validAttribute(attribute: ProposedAttribute): string | undefined {
  if (attribute.primaryKey && !attribute.required) return 'primaryKeyRequired';
  if (attribute.type === 'enum') {
    const values = attribute.enumValues ?? [];
    if (!values.length || new Set(values).size !== values.length) return 'invalidEnum';
  } else if (attribute.enumValues !== undefined) return 'unexpectedEnum';
  return undefined;
}

function validRange(constraint: Extract<ProposedConstraint, { type: 'value_range' }>, type: AttributeType): boolean {
  if (!['number', 'integer', 'date', 'datetime'].includes(type)) return false;
  if (constraint.min === undefined && constraint.max === undefined) return false;
  const parse = (value: number | string | undefined): number | undefined => {
    if (value === undefined) return undefined;
    if (type === 'number' || type === 'integer') return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    if (typeof value !== 'string') return undefined;
    if (type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    if (type === 'datetime' && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return undefined;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  const min = parse(constraint.min); const max = parse(constraint.max);
  if (constraint.min !== undefined && min === undefined) return false;
  if (constraint.max !== undefined && max === undefined) return false;
  return min === undefined || max === undefined || min <= max;
}

function countKind(candidates: CandidateAnalysis[], predicate: (item: CandidateAnalysis) => boolean): ProposalCounts {
  const result: ProposalCounts = { entities: 0, attributes: 0, relations: 0, constraints: 0 };
  for (const item of candidates.filter(predicate)) {
    if (item.kind === 'entity') result.entities += 1;
    else if (item.kind === 'attribute') result.attributes += 1;
    else if (item.kind === 'relation') result.relations += 1;
    else result.constraints += 1;
  }
  return result;
}

function analysisItem(proposalId: string, kind: CandidateKind, status: CandidateStatus, selected: boolean, dependencyIds: string[] = [], resolvedTargetIds?: string[], issueCode?: string): CandidateAnalysis {
  return {
    proposalId, kind, status, selectable: status === 'ready', selected: status === 'ready' && selected, dependencyIds,
    ...(resolvedTargetIds?.length ? { resolvedTargetIds } : {}), ...(issueCode ? { issueCode } : {}),
  };
}

export function analyzeProposal(document: DomainDocument, proposal: OntologyProposalV1, selectedIds?: ReadonlySet<ProposalId>): ProposalAnalysis {
  const candidates: CandidateAnalysis[] = [];
  const entityAnalyses = new Map<string, CandidateAnalysis>();
  const proposedEntityByKey = new Map<string, ProposedEntity[]>();
  const keyOf = (value: string) => normalizeTechnicalName(value, document.model.disambiguation.caseInsensitive);
  for (const entity of proposal.entities) proposedEntityByKey.set(keyOf(entity.name), [...(proposedEntityByKey.get(keyOf(entity.name)) ?? []), entity]);

  for (const entity of proposal.entities) {
    const sameProposal = proposedEntityByKey.get(keyOf(entity.name)) ?? [];
    const existing = uniqueByName(document.model.entities, entity.name, document);
    const attributeKeys = new Set<string>();
    let semanticIssue: string | undefined;
    for (const attribute of entity.attributes) {
      const key = keyOf(attribute.name);
      const duplicate = attributeKeys.has(key); attributeKeys.add(key);
      const issue = duplicate ? 'duplicateAttribute' : validAttribute(attribute);
      if (issue) semanticIssue ??= issue;
      candidates.push(analysisItem(attribute.proposalId, 'attribute', issue ? 'typeIncompatible' : 'ready', false, [entity.proposalId], undefined, issue));
    }
    let status: CandidateStatus = 'ready';
    if (sameProposal.length !== 1) status = 'nameConflict';
    else if (existing.length > 1) status = 'nameConflict';
    else if (existing.length === 1) status = equalJson(comparableEntity(existing[0]!), comparableEntity(entity)) ? 'existing' : 'nameConflict';
    else if (semanticIssue) status = 'typeIncompatible';
    const selected = selectedIds ? selectedIds.has(entity.proposalId) : status === 'ready';
    const result = analysisItem(entity.proposalId, 'entity', status, selected, [], existing.map((item) => item.id), semanticIssue);
    candidates.push(result); entityAnalyses.set(entity.proposalId, result);
  }

  const selectedEntityIds = new Set([...entityAnalyses.values()].filter((item) => item.selected).map((item) => item.proposalId));
  const resolveEntity = (name: string): { status: 'ok' | 'missing' | 'dependency'; id?: string; proposalId?: string } => {
    const proposed = proposedEntityByKey.get(keyOf(name)) ?? [];
    if (proposed.length > 1) return { status: 'missing' };
    if (proposed.length === 1) {
      const candidate = proposed[0]!; const candidateAnalysis = entityAnalyses.get(candidate.proposalId)!;
      if (candidateAnalysis.status === 'existing') {
        const existing = existingEntityReferences(document, name); return existing.length === 1 ? { status: 'ok', id: existing[0]!.id } : { status: 'missing' };
      }
      if (candidateAnalysis.status !== 'ready') return { status: 'missing' };
      return selectedEntityIds.has(candidate.proposalId) ? { status: 'ok', proposalId: candidate.proposalId } : { status: 'dependency', proposalId: candidate.proposalId };
    }
    const existing = existingEntityReferences(document, name);
    return existing.length === 1 ? { status: 'ok', id: existing[0]!.id } : { status: 'missing' };
  };

  const relationAnalyses = new Map<string, CandidateAnalysis>();
  const proposedRelationByKey = new Map<string, ProposedRelation[]>();
  for (const relation of proposal.relations) proposedRelationByKey.set(keyOf(relation.name), [...(proposedRelationByKey.get(keyOf(relation.name)) ?? []), relation]);
  for (const relation of proposal.relations) {
    const source = resolveEntity(relation.sourceEntityName); const target = resolveEntity(relation.targetEntityName);
    const dependencies = [source.proposalId, target.proposalId].filter((item): item is string => Boolean(item));
    let status: CandidateStatus = 'ready'; let issue: string | undefined;
    if ((proposedRelationByKey.get(keyOf(relation.name)) ?? []).length !== 1) { status = 'nameConflict'; issue = 'duplicateRelation'; }
    else if (source.status === 'missing' || target.status === 'missing') { status = 'invalidReference'; issue = 'missingEntity'; }
    else if (source.status === 'dependency' || target.status === 'dependency') { status = 'dependencyMissing'; issue = 'dependencyMissing'; }
    const existing = uniqueByName(document.model.relations, relation.name, document);
    if (status === 'ready' && existing.length) {
      const sourceId = source.id; const targetId = target.id;
      status = existing.length === 1 && sourceId && targetId && existing[0]!.sourceEntityId === sourceId && existing[0]!.targetEntityId === targetId && (existing[0]!.description ?? '') === (relation.description ?? '') ? 'existing' : 'nameConflict';
    }
    const selected = selectedIds ? selectedIds.has(relation.proposalId) : status === 'ready';
    const result = analysisItem(relation.proposalId, 'relation', status, selected, dependencies, [source.id, target.id].filter((item): item is string => Boolean(item)), issue);
    candidates.push(result); relationAnalyses.set(relation.proposalId, result);
  }

  const selectedRelationIds = new Set([...relationAnalyses.values()].filter((item) => item.selected).map((item) => item.proposalId));
  const constraintKeys = new Set<string>();
  for (const constraint of proposal.constraints) {
    let status: CandidateStatus = 'ready'; let issue: string | undefined; const dependencies: string[] = []; const targetIds: string[] = [];
    let duplicateKey = constraint.type;
    if (constraint.type === 'relation_cardinality') {
      const candidatesForName = proposedRelationByKey.get(keyOf(constraint.relationName)) ?? [];
      const existing = uniqueByName(document.model.relations, constraint.relationName, document);
      let relationId: string | undefined;
      if (candidatesForName.length === 1) {
        const candidate = candidatesForName[0]!; dependencies.push(candidate.proposalId);
        const relationAnalysis = relationAnalyses.get(candidate.proposalId)!;
        if (relationAnalysis.status === 'existing') relationId = existing.length === 1 ? existing[0]!.id : undefined;
        else if (!selectedRelationIds.has(candidate.proposalId)) status = relationAnalysis.status === 'ready' || relationAnalysis.status === 'dependencyMissing' ? 'dependencyMissing' : 'invalidReference';
      } else if (candidatesForName.length > 1) status = 'invalidReference';
      else if (existing.length === 1) relationId = existing[0]!.id;
      else status = 'invalidReference';
      if (relationId) targetIds.push(relationId);
      duplicateKey += `:${relationId ?? keyOf(constraint.relationName)}`;
      if (constraint.min < 0 || (constraint.max !== 'unbounded' && constraint.max < constraint.min)) { status = 'typeIncompatible'; issue = 'invalidCardinality'; }
      if (relationId && document.model.constraints.some((item) => item.type === constraint.type && item.relationId === relationId)) status = 'existing';
    } else {
      const proposedEntities = proposedEntityByKey.get(keyOf(constraint.entityName)) ?? [];
      const existingEntities = existingEntityReferences(document, constraint.entityName);
      let attribute: ProposedAttribute | Attribute | undefined; let entityId: string | undefined; let attributeId: string | undefined;
      if (proposedEntities.length === 1) {
        const entity = proposedEntities[0]!; dependencies.push(entity.proposalId);
        const candidateAttribute = entity.attributes.find((item) => keyOf(item.name) === keyOf(constraint.attributeName));
        if (candidateAttribute) dependencies.push(candidateAttribute.proposalId);
        if (selectedEntityIds.has(entity.proposalId) && candidateAttribute) attribute = candidateAttribute;
        else if (entityAnalyses.get(entity.proposalId)?.status === 'existing' && existingEntities.length === 1) {
          const matches = uniqueByName(existingEntities[0]!.attributes, constraint.attributeName, document); if (matches.length === 1) { attribute = matches[0]; entityId = existingEntities[0]!.id; attributeId = matches[0]!.id; }
        } else status = candidateAttribute ? 'dependencyMissing' : 'invalidReference';
      } else if (proposedEntities.length > 1) status = 'invalidReference';
      else if (existingEntities.length === 1) {
        const matches = uniqueByName(existingEntities[0]!.attributes, constraint.attributeName, document); if (matches.length === 1) { attribute = matches[0]; entityId = existingEntities[0]!.id; attributeId = matches[0]!.id; } else status = 'invalidReference';
      } else status = 'invalidReference';
      if (entityId) targetIds.push(entityId); if (attributeId) targetIds.push(attributeId);
      duplicateKey += `:${entityId ?? keyOf(constraint.entityName)}:${attributeId ?? keyOf(constraint.attributeName)}`;
      if (constraint.type === 'value_range' && attribute && !validRange(constraint, attribute.type)) { status = 'typeIncompatible'; issue = 'incompatibleRange'; }
      if (entityId && attributeId && document.model.constraints.some((item) => item.type === constraint.type && item.entityId === entityId && item.attributeId === attributeId)) status = 'existing';
    }
    if (constraintKeys.has(duplicateKey)) { status = 'nameConflict'; issue = 'duplicateConstraint'; } constraintKeys.add(duplicateKey);
    const selected = selectedIds ? selectedIds.has(constraint.proposalId) : status === 'ready';
    candidates.push(analysisItem(constraint.proposalId, 'constraint', status, selected, dependencies, targetIds, issue));
  }

  const effectiveSelected = new Set(candidates.filter((item) => item.selected && item.kind !== 'attribute').map((item) => item.proposalId));
  return {
    candidates,
    selectedIds: effectiveSelected,
    added: countKind(candidates, (item) => item.selected),
    reused: countKind(candidates, (item) => item.status === 'existing'),
    notApplied: countKind(candidates, (item) => item.kind !== 'attribute' && !item.selected),
  };
}

export function buildProposalApplyPlan(document: DomainDocument, proposal: OntologyProposalV1, selectedIds: ReadonlySet<ProposalId>): BuildProposalApplyResult {
  const analysis = analyzeProposal(document, proposal, selectedIds);
  const byId = new Map(analysis.candidates.map((item) => [item.proposalId, item]));
  const issues: ProposalApplyIssue[] = [];
  for (const id of selectedIds) {
    const item = byId.get(id);
    if (!item || item.kind === 'attribute' || !item.selectable || !item.selected) issues.push({ code: item?.issueCode ?? (item ? `AI_${item.status.toUpperCase()}` : 'AI_UNKNOWN_PROPOSAL_ID'), proposalId: id });
  }
  if (issues.length) return { ok: false, issues };

  const keyOf = (value: string) => normalizeTechnicalName(value, document.model.disambiguation.caseInsensitive);
  const entities: EntityType[] = []; const entityMap = new Map<string, EntityType>(); const attributeMap = new Map<string, Attribute>();
  for (const candidate of proposal.entities.filter((item) => selectedIds.has(item.proposalId))) {
    const entity: EntityType = cleanOptional({
      id: newId(), name: candidate.name, displayName: candidate.displayName, aliases: [...candidate.aliases], description: candidate.description,
      attributes: candidate.attributes.map((attribute) => cleanOptional({ id: newId(), name: attribute.name, type: attribute.type, required: attribute.required, primaryKey: attribute.primaryKey, description: attribute.description, enumValues: attribute.enumValues ? [...attribute.enumValues] : undefined }) as Attribute),
    }) as EntityType;
    entities.push(entity); entityMap.set(keyOf(candidate.name), entity);
    candidate.attributes.forEach((attribute, index) => attributeMap.set(`${keyOf(candidate.name)}:${keyOf(attribute.name)}`, entity.attributes[index]!));
  }
  const resolveEntity = (name: string): EntityType | undefined => entityMap.get(keyOf(name)) ?? (existingEntityReferences(document, name).length === 1 ? existingEntityReferences(document, name)[0] : undefined);
  const relations: RelationType[] = []; const relationMap = new Map<string, RelationType>();
  for (const candidate of proposal.relations.filter((item) => selectedIds.has(item.proposalId))) {
    const source = resolveEntity(candidate.sourceEntityName); const target = resolveEntity(candidate.targetEntityName);
    if (!source || !target) { issues.push({ code: 'AI_INVALID_REFERENCE', proposalId: candidate.proposalId }); continue; }
    const relation = cleanOptional({ id: newId(), name: candidate.name, sourceEntityId: source.id, targetEntityId: target.id, description: candidate.description }) as RelationType;
    relations.push(relation); relationMap.set(keyOf(candidate.name), relation);
  }
  const constraints: Constraint[] = [];
  for (const candidate of proposal.constraints.filter((item) => selectedIds.has(item.proposalId))) {
    if (candidate.type === 'relation_cardinality') {
      const existing = uniqueByName(document.model.relations, candidate.relationName, document);
      const relation = relationMap.get(keyOf(candidate.relationName)) ?? (existing.length === 1 ? existing[0] : undefined);
      if (!relation) { issues.push({ code: 'AI_INVALID_REFERENCE', proposalId: candidate.proposalId }); continue; }
      constraints.push({ id: newId(), type: candidate.type, relationId: relation.id, min: candidate.min, max: candidate.max, severity: candidate.severity });
    } else {
      const entity = resolveEntity(candidate.entityName);
      const proposedAttribute = attributeMap.get(`${keyOf(candidate.entityName)}:${keyOf(candidate.attributeName)}`);
      const existingAttributes = entity ? uniqueByName(entity.attributes, candidate.attributeName, document) : [];
      const attribute = proposedAttribute ?? (existingAttributes.length === 1 ? existingAttributes[0] : undefined);
      if (!entity || !attribute) { issues.push({ code: 'AI_INVALID_REFERENCE', proposalId: candidate.proposalId }); continue; }
      if (candidate.type === 'value_range') constraints.push(cleanOptional({ id: newId(), type: candidate.type, entityId: entity.id, attributeId: attribute.id, min: candidate.min, max: candidate.max, severity: candidate.severity }) as Constraint);
      else constraints.push({ id: newId(), type: candidate.type, entityId: entity.id, attributeId: attribute.id, severity: candidate.severity });
    }
  }
  if (issues.length) return { ok: false, issues };
  const reusedEntityIds = new Set<string>(); const reusedRelationIds = new Set<string>();
  for (const item of analysis.candidates.filter((candidate) => candidate.selected)) for (const id of item.resolvedTargetIds ?? []) {
    if (document.model.entities.some((entity) => entity.id === id)) reusedEntityIds.add(id);
    if (document.model.relations.some((relation) => relation.id === id)) reusedRelationIds.add(id);
  }
  return { ok: true, plan: { entities, relations, constraints, added: { entities: entities.length, attributes: entities.reduce((sum, entity) => sum + entity.attributes.length, 0), relations: relations.length, constraints: constraints.length }, reused: { entities: reusedEntityIds.size, attributes: 0, relations: reusedRelationIds.size, constraints: 0 } } };
}
