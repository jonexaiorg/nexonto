import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import dagre from 'dagre';
import { ArrowLeft, Eraser, LayoutDashboard, Redo2, Save, Sparkles, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRouter } from '../router';
import { newId, type AttributeType, type DomainDocument } from '@nexonto/domain';
import { api, ApiError } from '../api';
import { ModelCanvas } from '../components/ModelCanvas';
import { AiAssistModal } from '../features/ai/AiAssistModal';
import { useAiProposal } from '../features/ai/useAiProposal';
import { PropertiesPanel } from '../components/PropertiesPanel';
import { ResourcePanel } from '../components/ResourcePanel';
import { useEditorStore, type Selection } from '../store/editorStore';
import { Button, ConfirmDialog, FormField, GlobalHeader, Loading, Modal, useToast } from '../ui';

export function ModelPage({ domainId }: { domainId: string }): ReactNode {
  const { t, i18n } = useTranslation();
  const { search: searchText, navigate } = useRouter();
  const search = useMemo(() => new URLSearchParams(searchText), [searchText]);
  const toast = useToast();
  const ai = useAiProposal(domainId, i18n.language === 'zh-CN' ? 'zh-CN' : 'en-US', () => toast.show(i18n.t('ai.ready'), 'info'));
  const editor = useEditorStore();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyId, setCopyId] = useState(`${domainId}-copy`);
  const [copyName, setCopyName] = useState('');
  const [copyError, setCopyError] = useState('');
  const focusKind = search.get('focusKind'); const focusId = search.get('focusId') ?? undefined; const focusField = search.get('focusField') ?? undefined;

  const load = useCallback(async () => {
    setLoading(true); setLoadError(false);
    try {
      const result = await api.loadDocument(domainId); editor.initialize(result.document); setCopyName(i18n.t('domains.copyName', { name: result.document.domain.displayName }));
      if (result.recoveredFromRevision !== undefined) toast.show(i18n.t('editor.recovered', { revision: result.recoveredFromRevision }), 'error');
      if (focusId && focusKind) {
        let selection: Selection = null;
        if (focusKind === 'entity' || focusKind === 'relation' || focusKind === 'constraint') selection = { kind: focusKind, id: focusId };
        else if (focusKind === 'attribute') { const parent = result.document.model.entities.find((entity) => entity.attributes.some((attribute) => attribute.id === focusId)); if (parent) selection = { kind: 'entity', id: parent.id }; }
        editor.select(selection); if (!selection && focusKind !== 'domain') toast.show(i18n.t('editor.focusMissing'), 'error');
      }
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  }, [domainId, editor.initialize, editor.select, focusId, focusKind, i18n, toast]);
  useEffect(() => { void load(); return () => editor.reset(); }, [load, editor.reset]);
  useEffect(() => { const handler = (event: BeforeUnloadEvent) => { if (useEditorStore.getState().dirty) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', handler); return () => window.removeEventListener('beforeunload', handler); }, []);

  const document = editor.workingDocument;
  const addEntity = (position?: { x: number; y: number }) => {
    if (!document) return; let number = document.model.entities.length + 1; let name = t('entity.newName', { number });
    while (document.model.entities.some((item) => item.name.toLowerCase() === name.toLowerCase())) { number += 1; name = t('entity.newName', { number }); }
    const id = newId(); editor.execute({ type: 'entity.add', entity: { id, name, aliases: [], attributes: [] }, position: position ?? { x: 80 + (document.model.entities.length % 3) * 260, y: 80 + Math.floor(document.model.entities.length / 3) * 190 } }, { kind: 'entity', id });
  };
  const addAttribute = (entityId: string, type: AttributeType) => {
    const entity = document?.model.entities.find((item) => item.id === entityId); if (!entity) return;
    let number = entity.attributes.length + 1; let name = `attribute_${number}`;
    while (entity.attributes.some((item) => item.name.toLowerCase() === name.toLowerCase())) { number += 1; name = `attribute_${number}`; }
    editor.execute({ type: 'attribute.add', entityId, attribute: { id: newId(), name, type, required: false, primaryKey: false, ...(type === 'enum' ? { enumValues: [] } : {}) } }, { kind: 'entity', id: entityId });
  };
  const save = async (): Promise<boolean> => {
    const state = useEditorStore.getState(); if (!state.workingDocument || !state.savedDocument) return false;
    setSaving(true);
    try { const result = await api.saveDocument(domainId, state.savedDocument.revision, state.workingDocument); editor.markSaved(result.revision, result.savedAt); toast.show(t('editor.saved', { revision: result.revision }), 'success'); return true; }
    catch (error) { if (error instanceof ApiError && error.code === 'REVISION_CONFLICT') setConflictOpen(true); else toast.show(t('editor.saveFailed'), 'error'); return false; }
    finally { setSaving(false); }
  };
  const autoLayout = () => {
    if (!document) return; const graph = new dagre.graphlib.Graph(); graph.setDefaultEdgeLabel(() => ({})); graph.setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 90 });
    document.model.entities.forEach((entity) => graph.setNode(entity.id, { width: 220, height: 120 + Math.min(entity.attributes.length, 6) * 22 })); document.model.relations.forEach((relation) => graph.setEdge(relation.sourceEntityId, relation.targetEntityId)); dagre.layout(graph);
    const positions = Object.fromEntries(document.model.entities.map((entity) => { const node = graph.node(entity.id) as { x: number; y: number; width: number; height: number }; return [entity.id, { x: node.x - node.width / 2, y: node.y - node.height / 2 }]; })); editor.execute({ type: 'layout.apply', positions });
  };
  const copyWorking = async () => {
    const current = useEditorStore.getState().workingDocument; if (!current || !copyId.trim() || !copyName.trim()) return; setSaving(true); setCopyError('');
    try {
      await api.createDomain({ id: copyId.trim(), displayName: copyName.trim(), ...(current.domain.description ? { description: current.domain.description } : {}) });
      const copy: DomainDocument = structuredClone(current); copy.domain = { id: copyId.trim(), displayName: copyName.trim(), ...(current.domain.description ? { description: current.domain.description } : {}) }; copy.revision = 0;
      await api.saveDocument(copy.domain.id, 0, copy); setCopyOpen(false); setConflictOpen(false); navigate(`/domains/${encodeURIComponent(copy.domain.id)}/model`, { replace: true });
    } catch (error) { setCopyError(error instanceof ApiError && error.code === 'DOMAIN_ID_EXISTS' ? t('domains.idExists') : error instanceof Error ? error.message : t('common.error')); }
    finally { setSaving(false); }
  };
  const focusNodeId = useMemo(() => {
    if (!document || !focusId) return undefined; if (focusKind === 'entity') return focusId; if (focusKind === 'attribute') return document.model.entities.find((entity) => entity.attributes.some((attribute) => attribute.id === focusId))?.id; return undefined;
  }, [document, focusId, focusKind]);

  if (loading) return <div className="app-shell"><GlobalHeader /><Loading label={t('common.loading')} /></div>;
  if (loadError || !document) return <div className="app-shell"><GlobalHeader /><div className="fatal-state"><h2>{t('editor.loadFailed')}</h2><Button onClick={() => void load()}>{t('common.retry')}</Button><Button onClick={() => navigate('/domains')}>{t('editor.back')}</Button></div></div>;
  return <div className="model-shell"><GlobalHeader context={t('app.schemaSubtitle', { name: document.domain.displayName })} />
    <nav className="model-toolbar"><Button variant="ghost" onClick={() => editor.dirty ? setLeaveOpen(true) : navigate('/domains')}><ArrowLeft size={17} />{t('editor.back')}</Button><span className="toolbar-divider" /><Button variant="ghost" disabled={!editor.past.length} onClick={() => useEditorStore.getState().undo()}><Undo2 size={17} />{t('editor.undo')}</Button><Button variant="ghost" disabled={!editor.future.length} onClick={() => useEditorStore.getState().redo()}><Redo2 size={17} />{t('editor.redo')}</Button><Button variant="ghost" disabled={!document.model.entities.length} onClick={autoLayout}><LayoutDashboard size={17} />{t('editor.autoLayout')}</Button><Button variant="ghost" disabled={!document.model.entities.length} onClick={() => setClearOpen(true)}><Eraser size={17} />{t('editor.clear')}</Button><Button variant="ghost" onClick={() => void ai.open()}><span className={`ai-toolbar-icon${ai.stage === 'generating' || ai.stage === 'reviewing' ? ' ai-toolbar-icon-active' : ''}`} aria-hidden="true"><Sparkles size={17} /></span>{t('ai.entry')}{!ai.visible && (ai.stage === 'generating' || ai.stage === 'reviewing') ? <span className="ai-toolbar-dot" aria-label={t(ai.stage === 'reviewing' ? 'ai.ready' : 'ai.generating.title')} /> : null}</Button><span className="toolbar-spacer" />{editor.dirty ? <span className="dirty-indicator">• {t('editor.dirty')}</span> : null}<Button variant="primary" disabled={saving || !editor.dirty} onClick={() => void save()}><Save size={17} />{saving ? t('editor.saving') : t('editor.save')}</Button></nav>
    <main className="model-workspace"><ResourcePanel document={document} selection={editor.selection} execute={editor.execute} select={editor.select} addEntity={() => addEntity()} addAttribute={addAttribute} /><ModelCanvas document={document} selection={editor.selection} execute={editor.execute} select={editor.select} addEntity={addEntity} addAttribute={addAttribute} focusId={focusNodeId} /><PropertiesPanel document={document} selection={editor.selection} execute={editor.execute} addAttribute={addAttribute} focusId={focusId} focusField={focusField} /></main>
    <AiAssistModal controller={ai} document={document} />
    <ConfirmDialog open={clearOpen} title={t('editor.clearTitle')} message={t('editor.clearMessage')} confirmLabel={t('editor.clear')} danger onClose={() => setClearOpen(false)} onConfirm={() => { editor.execute({ type: 'canvas.clear' }, null); setClearOpen(false); }} />
    <Modal open={leaveOpen} title={t('editor.leaveTitle')} onClose={() => setLeaveOpen(false)} footer={<><Button onClick={() => setLeaveOpen(false)}>{t('common.cancel')}</Button><Button variant="danger" onClick={() => navigate('/domains')}>{t('editor.discard')}</Button><Button variant="primary" onClick={() => void save().then((ok) => { if (ok) navigate('/domains'); })}>{t('editor.save')}</Button></>}><p>{t('editor.leaveMessage')}</p></Modal>
    <Modal open={conflictOpen} title={t('conflict.title')} onClose={() => setConflictOpen(false)} footer={<><Button onClick={() => setConflictOpen(false)}>{t('common.cancel')}</Button><Button onClick={() => void load().then(() => setConflictOpen(false))}>{t('conflict.reload')}</Button><Button variant="primary" onClick={() => setCopyOpen(true)}>{t('conflict.copy')}</Button></>}><p>{t('conflict.message')}</p></Modal>
    <Modal open={copyOpen} title={t('conflict.copyTitle')} onClose={() => setCopyOpen(false)} footer={<><Button onClick={() => setCopyOpen(false)}>{t('common.cancel')}</Button><Button variant="primary" disabled={saving} onClick={() => void copyWorking()}>{t('common.create')}</Button></>}><div className="stack"><FormField label={t('domains.displayName')}><input value={copyName} onChange={(event) => setCopyName(event.target.value)} /></FormField><FormField label={t('domains.id')} error={copyError || undefined}><input value={copyId} onChange={(event) => setCopyId(event.target.value)} /></FormField></div></Modal>
  </div>;
}
