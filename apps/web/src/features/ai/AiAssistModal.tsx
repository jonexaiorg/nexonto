import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { analyzeProposal, buildProposalApplyPlan, DomainCommandError, type DomainDocument, type ProposalId } from '@nexonto/domain';
import { Button, Modal, useToast } from '../../ui';
import { useEditorStore } from '../../store/editorStore';
import type { AiProposalController } from './useAiProposal';
import { isRecoverableAiError } from './useAiProposal';
import { AiConfirmStep } from './AiConfirmStep';
import { AiGeneratingStep } from './AiGeneratingStep';
import { AiReviewStep } from './AiReviewStep';
import { layoutProposalEntities } from './layoutProposalEntities';

export function AiAssistModal({ controller, document }: { controller: AiProposalController; document: DomainDocument }): ReactNode {
  const { t } = useTranslation(); const toast = useToast(); const editor = useEditorStore(); const [applying, setApplying] = useState(false); const [applyIssues, setApplyIssues] = useState<string[]>([]); const initializedRequest = useRef<string | undefined>(undefined);
  const analysis = useMemo(() => controller.proposal ? analyzeProposal(document, controller.proposal, controller.selectedIds) : undefined, [controller.proposal, controller.selectedIds, document]);
  useEffect(() => {
    if (!controller.proposal || initializedRequest.current === controller.proposal.requestId) return;
    initializedRequest.current = controller.proposal.requestId; controller.setSelectedIds(analyzeProposal(document, controller.proposal).selectedIds);
  }, [controller, document]);
  const changeSelection = (id: ProposalId, selected: boolean) => {
    if (!controller.proposal) return; const next = new Set(controller.selectedIds); if (selected) next.add(id); else next.delete(id);
    controller.setSelectedIds(analyzeProposal(document, controller.proposal, next).selectedIds); setApplyIssues([]);
  };
  const apply = () => {
    if (!controller.proposal || !controller.selectedIds.size) return; setApplying(true); setApplyIssues([]);
    try {
      const latest = useEditorStore.getState().workingDocument; if (!latest) return;
      const result = buildProposalApplyPlan(latest, controller.proposal, controller.selectedIds);
      if (!result.ok) { setApplyIssues(result.issues.map((item) => item.code)); controller.setSelectedIds(analyzeProposal(latest, controller.proposal, controller.selectedIds).selectedIds); return; }
      const positions = layoutProposalEntities(latest, result.plan);
      editor.execute({ type: 'proposal.apply', ...result.plan, positions }, null);
      toast.show(t('ai.applied', { entities: result.plan.added.entities, attributes: result.plan.added.attributes, relations: result.plan.added.relations, constraints: result.plan.added.constraints }), 'success'); controller.complete();
    } catch (error) { setApplyIssues(error instanceof DomainCommandError ? error.issues.map((item) => item.code) : ['AI_PROPOSAL_CONFLICT']); }
    finally { setApplying(false); }
  };
  const title = controller.stage === 'reviewing' ? t('ai.review.title') : controller.stage === 'generating' ? t('ai.generating.title') : t('ai.title');
  let body: ReactNode; let footer: ReactNode = null;
  if (controller.stage === 'confirm') {
    body = <AiConfirmStep loading={controller.loading} {...(controller.status ? { status: controller.status } : {})} {...(controller.context ? { context: controller.context } : {})} locale={controller.outputLocale} fileState={controller.fileState} onLocale={controller.setOutputLocale} onFile={(file) => void controller.chooseFile(file)} onRemove={controller.removeFile} />;
    footer = <><Button onClick={controller.discard}>{t('common.cancel')}</Button><Button variant="primary" disabled={controller.loading || !controller.status?.enabled || !controller.status.configured || !controller.context?.description.trim() || controller.fileState.status === 'reading'} onClick={() => void controller.generate()}>{t('ai.generate')}</Button></>;
  } else if (controller.stage === 'generating') {
    body = <AiGeneratingStep domainName={controller.context?.displayName ?? document.domain.displayName} fileState={controller.fileState} />;
    footer = <><Button onClick={controller.cancel}>{t('ai.cancelRequest')}</Button><Button variant="primary" onClick={controller.hide}>{t('ai.continueEditing')}</Button></>;
  } else if (controller.stage === 'reviewing' && controller.proposal && analysis) {
    body = <AiReviewStep proposal={controller.proposal} analysis={analysis} onToggle={changeSelection} onSelectAvailable={() => controller.setSelectedIds(analyzeProposal(document, controller.proposal!).selectedIds)} onClear={() => controller.setSelectedIds(new Set())} issues={applyIssues} />;
    footer = <><Button onClick={controller.discard}>{t('ai.discard')}</Button><Button onClick={controller.hide}>{t('ai.continueEditing')}</Button><Button variant="primary" disabled={applying || !controller.selectedIds.size} onClick={apply}>{applying ? t('ai.applying') : t('ai.apply')}</Button></>;
  } else if (controller.stage === 'failed') {
    body = <div className="ai-failed" role="alert"><h3>{t('ai.failed')}</h3><p>{t(`ai.errors.${controller.errorCode ?? 'UNKNOWN'}`)}</p></div>;
    footer = <><Button onClick={controller.discard}>{t('common.close')}</Button>{isRecoverableAiError(controller.errorCode) && controller.context ? <Button variant="primary" onClick={() => void controller.generate()}>{t('common.retry')}</Button> : <Button variant="primary" onClick={() => void controller.open()}>{t('common.retry')}</Button>}</>;
  } else {
    body = <div className="ai-failed"><p>{t('ai.cancelled')}</p></div>; footer = <Button variant="primary" onClick={controller.discard}>{t('common.close')}</Button>;
  }
  return <Modal open={controller.visible} wide title={title} onClose={controller.hide} footer={footer}>{body}</Modal>;
}
