import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleSlash2, Link2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CandidateAnalysis, OntologyProposalV1, ProposalAnalysis, ProposalId } from '@nexonto/domain';
import { Button } from '../../ui';

type ReviewTab = 'entities' | 'relations' | 'rules';
const reviewTabs: ReviewTab[] = ['entities', 'relations', 'rules'];

export function AiReviewStep({ proposal, analysis, onToggle, onSelectAvailable, onClear, issues }: { proposal: OntologyProposalV1; analysis: ProposalAnalysis; onToggle: (id: ProposalId, selected: boolean) => void; onSelectAvailable: () => void; onClear: () => void; issues: string[] }): ReactNode {
  const { t } = useTranslation();
  const byId = new Map(analysis.candidates.map((item) => [item.proposalId, item]));
  const [activeTab, setActiveTab] = useState<ReviewTab>(() => proposal.entities.length ? 'entities' : proposal.relations.length ? 'relations' : 'rules');

  const panels: Record<ReviewTab, ReactNode[]> = {
    entities: proposal.entities.map((entity) => <CandidateCard key={entity.proposalId} analysis={byId.get(entity.proposalId)!} onToggle={onToggle}><strong>{entity.name}</strong>{entity.displayName ? <span>{entity.displayName}</span> : null}{entity.description ? <p>{entity.description}</p> : null}{entity.aliases.length ? <small>{t('ai.review.aliases', { aliases: entity.aliases.join(', ') })}</small> : null}<details><summary>{t('ai.review.attributes', { count: entity.attributes.length })}</summary><ul>{entity.attributes.map((attribute) => <li key={attribute.proposalId}><code>{attribute.name}</code> · {attribute.type}{attribute.required ? ` · ${t('common.required')}` : ''}</li>)}</ul></details></CandidateCard>),
    relations: proposal.relations.map((relation) => <CandidateCard key={relation.proposalId} analysis={byId.get(relation.proposalId)!} onToggle={onToggle}><strong>{relation.name}</strong><span className="ai-reference"><Link2 size={14} />{relation.sourceEntityName} → {relation.targetEntityName}</span>{relation.description ? <p>{relation.description}</p> : null}</CandidateCard>),
    rules: proposal.constraints.map((constraint) => <CandidateCard key={constraint.proposalId} analysis={byId.get(constraint.proposalId)!} onToggle={onToggle}><strong>{t(`rule.${constraint.type}`)}</strong><span>{constraint.type === 'relation_cardinality' ? constraint.relationName : `${constraint.entityName}.${constraint.attributeName}`}</span><small>{t('rule.severity')}: {t(`common.${constraint.severity}`)}</small></CandidateCard>),
  };
  const counts: Record<ReviewTab, number> = { entities: proposal.entities.length, relations: proposal.relations.length, rules: proposal.constraints.length };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % reviewTabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + reviewTabs.length) % reviewTabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = reviewTabs.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const nextTab = reviewTabs[nextIndex]!;
    setActiveTab(nextTab);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
  };

  return <div className="ai-review">
    <div className="ai-review-summary"><div><strong>{t('ai.review.estimated')}</strong><span>{t('ai.review.counts', { entities: analysis.added.entities, attributes: analysis.added.attributes, relations: analysis.added.relations, constraints: analysis.added.constraints })}</span></div><div className="ai-review-actions"><Button onClick={onSelectAvailable}>{t('ai.review.selectAvailable')}</Button><Button onClick={onClear}>{t('ai.review.clear')}</Button></div></div>
    {proposal.summary ? <p className="ai-proposal-summary">{proposal.summary}</p> : null}
    {issues.length ? <div className="ai-notice ai-notice-error" role="alert">{issues.map((item) => <div key={item}>{t(`ai.issues.${item}`, { defaultValue: item })}</div>)}</div> : null}

    <div className="ai-review-tabs" role="tablist" aria-label={t('ai.review.groupTabs')}>
      {reviewTabs.map((tab, index) => <button key={tab} id={`ai-review-tab-${tab}`} type="button" role="tab" aria-selected={activeTab === tab} aria-controls={`ai-review-panel-${tab}`} tabIndex={activeTab === tab ? 0 : -1} className={activeTab === tab ? 'active' : ''} onClick={() => setActiveTab(tab)} onKeyDown={(event) => handleTabKeyDown(event, index)}>
        <span>{t(`tabs.${tab}`)}</span><span className="ai-review-tab-count">{counts[tab]}</span>
      </button>)}
    </div>
    <section className="ai-review-panel" id={`ai-review-panel-${activeTab}`} role="tabpanel" aria-labelledby={`ai-review-tab-${activeTab}`} tabIndex={0}>
      {panels[activeTab].length ? <div className="ai-candidate-list">{panels[activeTab]}</div> : <div className="ai-review-empty">{t('ai.review.emptyGroup')}</div>}
    </section>
  </div>;
}

function CandidateCard({ analysis, onToggle, children }: { analysis: CandidateAnalysis; onToggle: (id: string, selected: boolean) => void; children: ReactNode }): ReactNode {
  const { t } = useTranslation(); const icon = analysis.status === 'ready' ? <CheckCircle2 size={16} /> : analysis.status === 'dependencyMissing' ? <AlertTriangle size={16} /> : <CircleSlash2 size={16} />;
  return <article className={`ai-candidate ai-candidate-${analysis.status}`}><label className="ai-candidate-select"><input type="checkbox" checked={analysis.selected} disabled={!analysis.selectable} onChange={(event) => onToggle(analysis.proposalId, event.target.checked)} /><span>{children}</span></label><div className="ai-candidate-status">{icon}<span>{t(`ai.status.${analysis.status}`)}</span></div></article>;
}
