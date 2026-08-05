import { useCallback, useEffect, useRef, useState } from 'react';
import type { AiGenerationContextResponse, AiOutputLocale, AiStatusResponse, OntologyProposalV1, ProposalId, UiLocale } from '@nexonto/contracts';
import { api, ApiError } from '../../api';
import { readTxtContext, toTxtContextInput, TxtContextError, type TxtFileState } from './txtContext';

export type AiStage = 'closed' | 'confirm' | 'generating' | 'reviewing' | 'failed' | 'cancelled';
export interface AiProposalController {
  stage: AiStage;
  visible: boolean;
  loading: boolean;
  status?: AiStatusResponse;
  context?: AiGenerationContextResponse;
  outputLocale: AiOutputLocale;
  fileState: TxtFileState;
  proposal?: OntologyProposalV1;
  selectedIds: ReadonlySet<ProposalId>;
  errorCode?: string;
  open: () => Promise<void>;
  hide: () => void;
  discard: () => void;
  cancel: () => void;
  generate: () => Promise<void>;
  chooseFile: (file: File) => Promise<void>;
  removeFile: () => void;
  setOutputLocale: (locale: AiOutputLocale) => void;
  setSelectedIds: (ids: ReadonlySet<ProposalId>) => void;
  complete: () => void;
}

const recoverableCodes = new Set(['AI_REQUEST_TIMEOUT', 'AI_PROVIDER_UNAVAILABLE', 'AI_RATE_LIMITED', 'NETWORK_ERROR', 'REQUEST_TIMEOUT']);
export function useAiProposal(domainId: string, fallbackLocale: UiLocale, onReady: () => void): AiProposalController {
  const [stage, setStage] = useState<AiStage>('closed'); const [visible, setVisible] = useState(false); const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<AiStatusResponse>(); const [context, setContext] = useState<AiGenerationContextResponse>();
  const [outputLocale, setOutputLocale] = useState<AiOutputLocale>('auto'); const [fileState, setFileState] = useState<TxtFileState>({ status: 'none' });
  const [proposal, setProposal] = useState<OntologyProposalV1>(); const [selectedIds, setSelection] = useState<ReadonlySet<ProposalId>>(new Set()); const [errorCode, setErrorCode] = useState<string>();
  const activeRequest = useRef<{ id: string; domainId: string; controller: AbortController } | undefined>(undefined); const fileReadId = useRef(0); const onReadyRef = useRef(onReady); onReadyRef.current = onReady;

  const clearSensitive = useCallback(() => { fileReadId.current += 1; setFileState({ status: 'none' }); }, []);
  const discard = useCallback(() => { activeRequest.current?.controller.abort(); activeRequest.current = undefined; clearSensitive(); setProposal(undefined); setSelection(new Set()); setContext(undefined); setErrorCode(undefined); setVisible(false); setStage('closed'); }, [clearSensitive]);
  useEffect(() => discard, [domainId, discard]);

  const open = useCallback(async () => {
    setVisible(true);
    if (stage === 'generating' || stage === 'reviewing') return;
    setStage('confirm'); setLoading(true); setErrorCode(undefined);
    try { const [nextStatus, nextContext] = await Promise.all([api.aiStatus(), api.aiContext(domainId)]); setStatus(nextStatus); setContext(nextContext); }
    catch (error) { setErrorCode(error instanceof ApiError ? error.code : 'NETWORK_ERROR'); setStage('failed'); }
    finally { setLoading(false); }
  }, [domainId, stage]);

  const chooseFile = useCallback(async (file: File) => {
    const id = ++fileReadId.current; setFileState({ status: 'reading', fileName: file.name });
    try { const ready = await readTxtContext(file, status?.limits.maxTxtBytes ?? 1_048_576); if (id === fileReadId.current) setFileState(ready); }
    catch (error) { if (id === fileReadId.current) setFileState({ status: 'error', code: error instanceof TxtContextError ? error.code : 'AI_FILE_READ', fileName: file.name }); }
  }, [status]);
  const removeFile = useCallback(() => clearSensitive(), [clearSensitive]);

  const generate = useCallback(async () => {
    if (!context || !status?.enabled || !status.configured || fileState.status === 'reading') return;
    const clientRequestId = crypto.randomUUID(); const controller = new AbortController(); activeRequest.current?.controller.abort(); activeRequest.current = { id: clientRequestId, domainId, controller };
    setStage('generating'); setVisible(true); setErrorCode(undefined); setProposal(undefined); setSelection(new Set());
    try {
      const requestContext = toTxtContextInput(fileState);
      const expectedTxtSha256 = requestContext ? await sha256Text(requestContext.content) : undefined;
      if (activeRequest.current?.id !== clientRequestId) return;
      const response = await api.generateAiProposal(domainId, { clientRequestId, expectedContextVersion: context.contextVersion, locale: outputLocale, fallbackLocale, ...(requestContext ? { context: requestContext } : {}) }, controller.signal, status.limits.requestTimeoutMs + 5_000);
      let active = activeRequest.current;
      if (!active || active.id !== clientRequestId || active.domainId !== domainId) return;
      if (response.proposal.basedOn.clientRequestId !== clientRequestId || response.proposal.basedOn.domainId !== domainId || response.proposal.basedOn.contextVersion !== context.contextVersion || response.proposal.basedOn.context?.sha256 !== expectedTxtSha256) {
        activeRequest.current = undefined; setStage('confirm'); return;
      }
      const latestContext = await api.aiContext(domainId);
      active = activeRequest.current;
      if (!active || active.id !== clientRequestId || active.domainId !== domainId) return;
      if (latestContext.contextVersion !== context.contextVersion) {
        activeRequest.current = undefined; setContext(latestContext); setErrorCode('AI_INPUT_CHANGED'); setStage('confirm'); return;
      }
      setProposal(response.proposal); setStage('reviewing'); activeRequest.current = undefined; onReadyRef.current();
    } catch (error) {
      if (activeRequest.current?.id !== clientRequestId) return;
      activeRequest.current = undefined;
      if (error instanceof ApiError && error.code === 'REQUEST_CANCELLED') { setStage('cancelled'); return; }
      if (error instanceof ApiError && error.code === 'AI_INPUT_CHANGED') {
        const details = error.details as { context?: AiGenerationContextResponse } | undefined; if (details?.context) setContext(details.context); setErrorCode(error.code); setStage('confirm'); return;
      }
      const code = error instanceof ApiError ? error.code : 'NETWORK_ERROR'; setErrorCode(code); setStage('failed');
    }
  }, [context, domainId, fallbackLocale, fileState, outputLocale, status]);

  const cancel = useCallback(() => { activeRequest.current?.controller.abort(); activeRequest.current = undefined; clearSensitive(); setStage('cancelled'); setVisible(true); }, [clearSensitive]);
  const hide = useCallback(() => { if (stage === 'confirm' || stage === 'failed' || stage === 'cancelled') discard(); else setVisible(false); }, [discard, stage]);
  const setSelectedIds = useCallback((ids: ReadonlySet<ProposalId>) => setSelection(new Set(ids)), []);
  const complete = useCallback(() => discard(), [discard]);
  return { stage, visible, loading, ...(status ? { status } : {}), ...(context ? { context } : {}), outputLocale, fileState, ...(proposal ? { proposal } : {}), selectedIds, ...(errorCode ? { errorCode } : {}), open, hide, discard, cancel, generate, chooseFile, removeFile, setOutputLocale, setSelectedIds, complete };
}

export const isRecoverableAiError = (code: string | undefined): boolean => Boolean(code && recoverableCodes.has(code));

async function sha256Text(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
