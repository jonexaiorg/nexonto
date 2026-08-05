import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Languages, LoaderCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { setLanguage } from './i18n';

export function Button({ variant = 'secondary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' }): ReactNode {
  return <button {...props} className={`button button-${variant} ${className}`} />;
}

export function FormField({ label, error, hint, children }: { label: string; error?: string | undefined; hint?: string | undefined; children: ReactNode }): ReactNode {
  return <label className="form-field"><span className="field-label">{label}</span>{children}{error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}</label>;
}

export function Modal({ open, title, children, onClose, footer, wide = false }: { open: boolean; title: string; children: ReactNode; onClose: () => void; footer?: ReactNode; wide?: boolean }): ReactNode {
  const { t } = useTranslation();
  const panel = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement;
    const timer = window.setTimeout(() => panel.current?.querySelector<HTMLElement>('input, button, select, textarea, [tabindex="0"]')?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('input, button, select, textarea, [tabindex="0"]')].filter((item) => !item.hasAttribute('disabled'));
        if (!items.length) return;
        const first = items[0]; const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', onKey); previousFocus.current?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={panel} className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <header className="modal-header"><h2 id="modal-title">{title}</h2><Button variant="ghost" className="icon-button" onClick={onClose} aria-label={t('common.close')}><X size={18} /></Button></header>
      <div className="modal-body">{children}</div>{footer ? <footer className="modal-footer">{footer}</footer> : null}
    </div>
  </div>;
}

export function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onClose, danger = false }: { open: boolean; title: string; message: string; confirmLabel: string; onConfirm: () => void; onClose: () => void; danger?: boolean }): ReactNode {
  const { t } = useTranslation();
  return <Modal open={open} title={title} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button></>}>
    <div className="confirm-message"><AlertTriangle size={22} /><p>{message}</p></div>
  </Modal>;
}

interface ToastItem { id: number; message: string; tone: 'success' | 'error' | 'info' }
const ToastContext = createContext<{ show: (message: string, tone?: ToastItem['tone']) => void }>({ show: () => undefined });
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }): ReactNode {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = Date.now() + Math.random(); setItems((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 3600);
  }, []);
  const contextValue = useMemo(() => ({ show }), [show]);
  return <ToastContext.Provider value={contextValue}>{children}<div className="toast-region" role="status" aria-live="polite">{items.map((item) => <div className={`toast toast-${item.tone}`} key={item.id}>{item.tone === 'success' ? <CheckCircle2 size={17} /> : item.tone === 'error' ? <AlertTriangle size={17} /> : null}<span>{item.message}</span></div>)}</div></ToastContext.Provider>;
}

export function Loading({ label }: { label: string }): ReactNode { return <div className="loading-state"><LoaderCircle className="spin" size={24} /><span>{label}</span></div>; }
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }): ReactNode { return <div className="empty-state"><h3>{title}</h3><p>{body}</p>{action}</div>; }

export function GlobalHeader({ context }: { context?: string }): ReactNode {
  const { t, i18n } = useTranslation();
  return <header className="global-header"><div className="brand"><img className="brand-logo" src="/assets/Jonex-logo.svg" alt="" /><div><strong>{t('app.name')}</strong><span>{context ?? t('app.subtitle')}</span></div></div><label className="language-select"><Languages size={16} /><span className="sr-only">{t('language.label')}</span><select value={i18n.language} onChange={(event) => void setLanguage(event.target.value as 'en-US' | 'zh-CN')}><option value="en-US">{t('language.english')}</option><option value="zh-CN">{t('language.chinese')}</option></select></label></header>;
}
