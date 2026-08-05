import { useEffect, useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TxtFileState } from './txtContext';

const activityKeys = [
  'ai.generating.activity.context',
  'ai.generating.activity.concepts',
  'ai.generating.activity.entities',
  'ai.generating.activity.relations',
  'ai.generating.activity.rules',
  'ai.generating.activity.validation',
] as const;

export function AiGeneratingStep({ domainName, fileState }: { domainName: string; fileState: TxtFileState }): ReactNode {
  const { t } = useTranslation();
  const [visibleCount, setVisibleCount] = useState(1);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setVisibleCount((count) => {
        if (count >= activityKeys.length) {
          window.clearInterval(timer);
          return count;
        }
        return count + 1;
      });
    }, 1_050);
    return () => window.clearInterval(timer);
  }, []);

  const visibleKeys = activityKeys.slice(0, visibleCount);
  const currentActivity = t(visibleKeys.at(-1) ?? activityKeys[0]);

  return <div className="ai-generating">
    <div className="ai-generating-heading">
      <span className="ai-generating-icon" aria-hidden="true"><Sparkles size={22} /></span>
      <div>
        <h3>{t('ai.generating.title')}</h3>
        <p>{t('ai.generating.body', { domain: domainName })}</p>
        {fileState.status === 'ready' ? <small>{t('ai.generating.withFile', { name: fileState.fileName })}</small> : null}
      </div>
    </div>

    <div className="ai-stream-panel" aria-hidden="true">
      <div className="ai-stream-toolbar">
        <span /><span /><span />
        <strong>{t('ai.generating.activityTitle')}</strong>
      </div>
      <div className="ai-stream-lines">
        {visibleKeys.map((key, index) => {
          const active = index === visibleKeys.length - 1;
          return <div className={`ai-stream-line${active ? ' ai-stream-line-active' : ''}`} key={key}>
            <span className="ai-stream-prompt">›</span>
            <span>{t(key)}</span>
            {active ? <span className="ai-stream-cursor" /> : null}
          </div>;
        })}
      </div>
    </div>

    <p className="ai-generating-assurance">{t('ai.generating.completeOnly')}</p>
    <span className="sr-only" role="status" aria-live="polite">{currentActivity}</span>
  </div>;
}
