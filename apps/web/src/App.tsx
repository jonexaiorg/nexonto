import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DomainsPage } from './pages/DomainsPage';
import { ModelPage } from './pages/ModelPage';
import { useRouter } from './router';

function ErrorFallback(): ReactNode {
  const { t } = useTranslation();
  return <div className="fatal-state"><h1>{t('app.name')}</h1><p>{t('app.unexpectedError')}</p><button onClick={() => window.location.reload()}>{t('common.reload')}</button></div>;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo): void { console.error(error, info); }
  render(): ReactNode { return this.state.failed ? <ErrorFallback /> : this.props.children; }
}

function RouteContent(): ReactNode {
  const { pathname, navigate } = useRouter();
  const modelMatch = /^\/domains\/([^/]+)\/model\/?$/.exec(pathname);
  useEffect(() => { if (pathname !== '/' && pathname !== '/domains' && !modelMatch) navigate('/domains', { replace: true }); }, [pathname, modelMatch, navigate]);
  if (modelMatch) return <ModelPage domainId={decodeURIComponent(modelMatch[1]!)} />;
  return <DomainsPage />;
}

export function App(): ReactNode { return <ErrorBoundary><RouteContent /></ErrorBoundary>; }
