import type { ChangeEvent, ReactNode } from 'react';
import { FileText, ShieldCheck, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AiGenerationContextResponse, AiOutputLocale, AiStatusResponse } from '@nexonto/contracts';
import { Button, FormField, Loading } from '../../ui';
import type { TxtFileState } from './txtContext';

export function AiConfirmStep({ loading, status, context, locale, fileState, onLocale, onFile, onRemove }: { loading: boolean; status?: AiStatusResponse; context?: AiGenerationContextResponse; locale: AiOutputLocale; fileState: TxtFileState; onLocale: (value: AiOutputLocale) => void; onFile: (file: File) => void; onRemove: () => void }): ReactNode {
  const { t } = useTranslation();
  if (loading) return <Loading label={t('ai.loadingContext')} />;
  return <div className="ai-confirm stack">
    {!status?.enabled || !status.configured ? <div className="ai-notice ai-notice-error" role="alert">{t('ai.notConfigured')}</div> : null}
    <div className="ai-domain-snapshot"><div><span>{t('domains.displayName')}</span><strong>{context?.displayName || '—'}</strong></div><div><span>{t('common.description')}</span><p>{context?.description || t('ai.descriptionMissing')}</p></div></div>
    <FormField label={t('ai.outputLanguage')}><select value={locale} onChange={(event) => onLocale(event.target.value as AiOutputLocale)}><option value="auto">{t('ai.locale.auto')}</option><option value="en-US">English</option><option value="zh-CN">简体中文</option></select></FormField>
    <div className="ai-file-box">
      <div className="ai-file-heading"><FileText size={19} /><div><strong>{t('ai.txt.title')}</strong><span>{t('ai.txt.hint', { size: formatBytes(status?.limits.maxTxtBytes ?? 1_048_576) })}</span></div></div>
      {fileState.status === 'none' || fileState.status === 'error' ? <label className="ai-file-picker"><Upload size={18} /><span>{t(fileState.status === 'error' ? `ai.txt.errors.${fileState.code}` : 'ai.txt.choose')}</span><input className="sr-only" type="file" accept=".txt,text/plain" onChange={(event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; if (file) onFile(file); event.target.value = ''; }} /></label> : null}
      {fileState.status === 'reading' ? <div className="ai-file-state" aria-live="polite">{t('ai.txt.reading', { name: fileState.fileName })}</div> : null}
      {fileState.status === 'ready' ? <div className="ai-file-ready"><div><strong>{fileState.fileName}</strong><span>{formatBytes(fileState.sizeBytes)} · {t('ai.txt.characters', { count: fileState.characterCount })}</span></div><Button variant="ghost" className="icon-button" onClick={onRemove} aria-label={t('ai.txt.remove')}><X size={17} /></Button></div> : null}
    </div>
    <div className="ai-data-boundary"><ShieldCheck size={21} /><div><strong>{t('ai.data.title')}</strong><p>{t(fileState.status === 'ready' ? 'ai.data.sentWithTxt' : 'ai.data.sent')}</p><p>{t('ai.data.notSent')}</p></div></div>
    <p className="ai-disclaimer">{t('ai.disclaimer')}</p>
  </div>;
}
const formatBytes = (bytes: number): string => bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MiB` : bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${bytes} B`;
