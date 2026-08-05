import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Copy, Download, Grid2X2, List, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRouter } from '../router';
import { DomainIdSchema, type DomainSummary, type ExportIssue } from '@nexonto/domain';
import { api, ApiError } from '../api';
import { Button, ConfirmDialog, EmptyState, FormField, GlobalHeader, Loading, Modal, useToast } from '../ui';

type Sort = 'updated' | 'name' | 'entities';
type View = 'grid' | 'list';
interface ViewState { query: string; sort: Sort; view: View; scrollY: number }
const stateKey = 'nexonto.domain-list-view';
const defaultState: ViewState = { query: '', sort: 'updated', view: 'grid', scrollY: 0 };

function readViewState(): ViewState {
  try { return { ...defaultState, ...JSON.parse(sessionStorage.getItem(stateKey) ?? '{}') as Partial<ViewState> }; } catch { return defaultState; }
}
function suggestion(value: string): string {
  const slug = value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  const prefixed = /^[A-Za-z]/.test(slug) ? slug : `domain-${slug}`;
  return prefixed.length >= 2 ? prefixed : `domain-${Date.now().toString().slice(-6)}`;
}

function issuePath(domainId: string, issue: ExportIssue): string {
  const target = issue.target;
  if (!target) return `/domains/${encodeURIComponent(domainId)}/model`;
  return `/domains/${encodeURIComponent(domainId)}/model?focusKind=${target.kind}&focusId=${encodeURIComponent(target.id)}${target.field ? `&focusField=${target.field}` : ''}`;
}

function DomainForm({ mode, initial, onSubmit, busy, serverError }: { mode: 'create' | 'edit' | 'duplicate'; initial?: DomainSummary | undefined; onSubmit: (value: { id: string; displayName: string; description?: string }) => void; busy: boolean; serverError?: string | undefined }): ReactNode {
  const { t } = useTranslation();
  const [displayName, setDisplayName] = useState(mode === 'duplicate' ? t('domains.copyName', { name: initial?.displayName ?? '' }) : initial?.displayName ?? '');
  const [id, setId] = useState(mode === 'edit' ? initial?.id ?? '' : mode === 'duplicate' ? `${initial?.id ?? 'domain'}-copy` : '');
  const [description, setDescription] = useState(mode === 'duplicate' ? '' : initial?.description ?? '');
  const [idTouched, setIdTouched] = useState(mode !== 'create');
  const nameError = displayName.trim() ? undefined : t('domains.nameRequired');
  const idError = DomainIdSchema.safeParse(id).success ? undefined : t('domains.invalidId');
  const submit = (event: FormEvent) => {
    event.preventDefault(); if (nameError || idError) return;
    onSubmit({ id, displayName: displayName.trim(), ...(description.trim() ? { description: description.trim() } : {}) });
  };
  return <form id="domain-form" className="stack" onSubmit={submit}>
    <FormField label={t('domains.displayName')} error={nameError}><input value={displayName} maxLength={60} onChange={(event) => { setDisplayName(event.target.value); if (mode === 'create' && !idTouched) setId(suggestion(event.target.value)); }} /></FormField>
    <FormField label={t('domains.id')} error={idError ?? serverError} hint={t('domains.idHint')}><input value={id} disabled={mode === 'edit'} maxLength={48} onChange={(event) => { setIdTouched(true); setId(event.target.value); }} /></FormField>
    <FormField label={t('common.description')}><textarea value={description} maxLength={500} rows={4} onChange={(event) => setDescription(event.target.value)} /></FormField>
    <FormField label={t('domains.schemaVersion')}><input value="1" disabled /></FormField>
    <button type="submit" hidden disabled={busy || Boolean(nameError || idError)} />
  </form>;
}

export function DomainsPage(): ReactNode {
  const { t, i18n } = useTranslation();
  const { navigate } = useRouter();
  const toast = useToast();
  const initial = useMemo(readViewState, []);
  const [query, setQuery] = useState(initial.query);
  const [sort, setSort] = useState<Sort>(initial.sort);
  const [view, setView] = useState<View>(initial.view);
  const [domains, setDomains] = useState<DomainSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [modal, setModal] = useState<{ mode: 'create' | 'edit' | 'duplicate'; domain?: DomainSummary } | null>(null);
  const [deleting, setDeleting] = useState<DomainSummary | null>(null);
  const [exportState, setExportState] = useState<{ domain: DomainSummary; revision: number; issues: ExportIssue[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string>();
  const importInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true); setLoadError(false);
    try { setDomains(await api.listDomains(query, sort)); } catch { setLoadError(true); } finally { setLoading(false); }
  }, [query, sort]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 180); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { sessionStorage.setItem(stateKey, JSON.stringify({ query, sort, view, scrollY: window.scrollY })); }, [query, sort, view]);
  useEffect(() => { window.scrollTo({ top: initial.scrollY }); const onScroll = () => sessionStorage.setItem(stateKey, JSON.stringify({ query, sort, view, scrollY: window.scrollY })); window.addEventListener('scroll', onScroll, { passive: true }); return () => window.removeEventListener('scroll', onScroll); }, [initial.scrollY, query, sort, view]);

  const submitDomain = async (value: { id: string; displayName: string; description?: string }) => {
    if (!modal) return; setBusy(true); setFormError(undefined);
    try {
      if (modal.mode === 'create') {
        const created = await api.createDomain(value); toast.show(t('domains.created'), 'success'); navigate(`/domains/${encodeURIComponent(created.id)}/model`);
      } else if (modal.mode === 'edit' && modal.domain) {
        await api.updateDomain(modal.domain.id, { displayName: value.displayName, ...(value.description ? { description: value.description } : {}) }); toast.show(t('domains.updatedToast'), 'success'); setModal(null); await load();
      } else if (modal.domain) {
        await api.duplicateDomain(modal.domain.id, { id: value.id, displayName: value.displayName }); toast.show(t('domains.duplicated'), 'success'); setModal(null); await load();
      }
    } catch (error) { setFormError(error instanceof ApiError && error.code === 'DOMAIN_ID_EXISTS' ? t('domains.idExists') : error instanceof Error ? error.message : t('common.error')); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!deleting) return; setBusy(true);
    try { await api.deleteDomain(deleting.id); toast.show(t('domains.deleted'), 'success'); setDeleting(null); await load(); } catch (error) { toast.show(error instanceof Error ? error.message : t('common.error'), 'error'); } finally { setBusy(false); }
  };
  const download = async (domain: DomainSummary, revision: number, confirmed: boolean) => {
    try {
      const blob = await api.exportYaml(domain.id, revision, confirmed); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${domain.id}.yaml`; anchor.click(); URL.revokeObjectURL(url); setExportState(null); toast.show(t('export.downloaded', { file: `${domain.id}.yaml` }), 'success');
    } catch (error) { toast.show(error instanceof ApiError && error.code === 'REVISION_CONFLICT' ? t('export.changed') : t('export.failed'), 'error'); }
  };
  const exportDomain = async (domain: DomainSummary) => {
    setBusy(true);
    try { const result = await api.exportCheck(domain.id); if (result.issues.length) setExportState({ domain, revision: result.revision, issues: result.issues }); else await download(domain, result.revision, false); }
    catch { toast.show(t('export.failed'), 'error'); } finally { setBusy(false); }
  };
  const importYaml = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) { toast.show(t('domains.importTooLarge'), 'error'); return; }
    setBusy(true);
    try {
      const imported = await api.importDomain({ yaml: await file.text() });
      toast.show(t('domains.imported'), 'success');
      navigate(`/domains/${encodeURIComponent(imported.id)}/model`);
    } catch (error) {
      const message = error instanceof ApiError && error.code === 'DOMAIN_ID_EXISTS' ? t('domains.importIdExists')
        : error instanceof ApiError && error.code === 'INVALID_YAML' ? t('domains.importInvalidYaml')
          : error instanceof ApiError && error.code === 'INVALID_SCHEMA' ? t('domains.importInvalidSchema')
            : error instanceof ApiError && error.code === 'IMPORT_FILE_TOO_LARGE' ? t('domains.importTooLarge')
              : t('domains.importFailed');
      toast.show(message, 'error');
    } finally { setBusy(false); }
  };
  const hasBlocking = exportState?.issues.some((issue) => issue.level === 'mustFix') ?? false;

  return <div className="app-shell"><GlobalHeader /><main className="domains-page">
    <section className="page-heading"><div><h1>{t('domains.title')}</h1><p>{t('domains.intro')}</p></div><div className="page-heading-actions"><input ref={importInputRef} type="file" accept=".yaml,.yml,application/yaml,text/yaml,text/x-yaml" hidden onChange={(event) => void importYaml(event)} /><Button disabled={busy} onClick={() => importInputRef.current?.click()}><Upload size={17} />{t('domains.import')}</Button><Button variant="primary" disabled={busy} onClick={() => { setFormError(undefined); setModal({ mode: 'create' }); }}><Plus size={17} />{t('domains.create')}</Button></div></section>
    <section className="domain-toolbar" aria-label={t('domains.title')}><label className="search-box"><Search size={17} /><span className="sr-only">{t('domains.search')}</span><input value={query} placeholder={t('domains.searchPlaceholder')} onChange={(event) => setQuery(event.target.value)} /></label><label className="compact-field"><span>{t('domains.sort')}</span><select value={sort} onChange={(event) => setSort(event.target.value as Sort)}><option value="updated">{t('domains.sortUpdated')}</option><option value="name">{t('domains.sortName')}</option><option value="entities">{t('domains.sortEntities')}</option></select></label><div className="segmented"><Button variant={view === 'grid' ? 'primary' : 'ghost'} className="icon-button" onClick={() => setView('grid')} aria-label={t('domains.grid')}><Grid2X2 size={17} /></Button><Button variant={view === 'list' ? 'primary' : 'ghost'} className="icon-button" onClick={() => setView('list')} aria-label={t('domains.list')}><List size={17} /></Button></div></section>
    {loading ? <Loading label={t('common.loading')} /> : loadError ? <EmptyState title={t('common.error')} body={t('domains.loadFailed')} action={<Button onClick={() => void load()}>{t('common.retry')}</Button>} /> : !domains.length ? <EmptyState title={query ? t('domains.noResultsTitle') : t('domains.emptyTitle')} body={query ? t('domains.noResultsBody') : t('domains.emptyBody')} action={query ? <Button onClick={() => setQuery('')}>{t('domains.clearSearch')}</Button> : <Button variant="primary" onClick={() => setModal({ mode: 'create' })}>{t('domains.create')}</Button>} /> : <div className={`domain-collection domain-${view}`}>{domains.map((domain) => <article className="domain-card" key={domain.id}>
      <div className="domain-card-main" role="button" tabIndex={0} onClick={() => navigate(`/domains/${encodeURIComponent(domain.id)}/model`)} onKeyDown={(event) => { if (event.key === 'Enter') navigate(`/domains/${encodeURIComponent(domain.id)}/model`); }}><div className="domain-icon">{domain.displayName.slice(0, 1).toUpperCase()}</div><div className="domain-copy"><div className="domain-title"><h2>{domain.displayName}</h2><code>{domain.id}</code></div><p>{domain.description || '—'}</p><div className="domain-metrics"><span>v{domain.schemaVersion}</span><span>{t('domains.entities')}: {domain.entityCount}</span><span>{t('domains.relations')}: {domain.relationCount}</span><span>{t('domains.rules')}: {domain.ruleCount}</span></div><small>{t('domains.updated', { date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(domain.updatedAt)) })}</small></div></div>
      <div className="domain-actions"><button type="button" className="domain-open-link" onClick={() => navigate(`/domains/${encodeURIComponent(domain.id)}/model`)}><span>{t('common.open')}</span><span className="domain-open-arrow" aria-hidden="true">→</span></button><Button variant="ghost" className="icon-button" aria-label={t('common.edit')} onClick={() => { setFormError(undefined); setModal({ mode: 'edit', domain }); }}><Pencil size={16} /></Button><Button variant="ghost" className="icon-button" aria-label={t('common.duplicate')} onClick={() => { setFormError(undefined); setModal({ mode: 'duplicate', domain }); }}><Copy size={16} /></Button><Button variant="ghost" className="icon-button" aria-label={t('domains.export')} title={t('domains.export')} onClick={() => void exportDomain(domain)} disabled={busy}><Download size={16} /></Button><Button variant="ghost" className="icon-button danger-text" aria-label={t('common.delete')} onClick={() => setDeleting(domain)}><Trash2 size={16} /></Button></div>
    </article>)}</div>}
  </main>
  <Modal open={Boolean(modal)} title={modal?.mode === 'edit' ? t('domains.editTitle') : modal?.mode === 'duplicate' ? t('domains.duplicateTitle') : t('domains.create')} onClose={() => setModal(null)} footer={<><Button onClick={() => setModal(null)}>{t('common.cancel')}</Button><Button form="domain-form" type="submit" variant="primary" disabled={busy}>{modal?.mode === 'edit' ? t('common.save') : t('common.create')}</Button></>}>{modal ? <DomainForm key={`${modal.mode}-${modal.domain?.id ?? ''}`} mode={modal.mode} initial={modal.domain} onSubmit={(value) => void submitDomain(value)} busy={busy} serverError={formError} /> : null}</Modal>
  <ConfirmDialog open={Boolean(deleting)} title={t('domains.deleteTitle')} message={t('domains.deleteMessage', { name: deleting?.displayName })} confirmLabel={t('common.delete')} danger onClose={() => setDeleting(null)} onConfirm={() => void remove()} />
  <Modal wide open={Boolean(exportState)} title={t('export.issuesTitle')} onClose={() => setExportState(null)} footer={<><Button onClick={() => setExportState(null)}>{t('common.close')}</Button>{exportState && !hasBlocking ? <Button variant="primary" onClick={() => void download(exportState.domain, exportState.revision, true)}>{t('common.confirm')}</Button> : null}</>}>
    {exportState ? <div className="issue-list"><p className={hasBlocking ? 'issue-blocked' : ''}>{hasBlocking ? t('export.blocked') : t('export.confirmMessage')}</p>{exportState.issues.map((issue, index) => <div className={`issue-row issue-${issue.level}`} key={`${issue.code}-${issue.target?.id ?? index}`}><div><strong>{t(issue.level === 'mustFix' ? 'export.mustFix' : 'export.confirm')}</strong><p>{t(issue.code, issue.params ?? {})}</p></div>{issue.target ? <Button onClick={() => navigate(issuePath(exportState.domain.id, issue))}>{t('export.openIssue')}</Button> : null}</div>)}</div> : null}
  </Modal>
  </div>;
}
