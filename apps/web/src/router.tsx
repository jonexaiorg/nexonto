import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface LocationState { pathname: string; search: string }
interface RouterContextValue extends LocationState { navigate: (to: string, options?: { replace?: boolean }) => void }
const RouterContext = createContext<RouterContextValue | null>(null);
const currentLocation = (): LocationState => ({ pathname: window.location.pathname, search: window.location.search });

export function RouterProvider({ children }: { children: ReactNode }): ReactNode {
  const [location, setLocation] = useState<LocationState>(currentLocation);
  useEffect(() => { const onPopState = () => setLocation(currentLocation()); window.addEventListener('popstate', onPopState); return () => window.removeEventListener('popstate', onPopState); }, []);
  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (options?.replace) window.history.replaceState(null, '', to); else window.history.pushState(null, '', to);
    setLocation(currentLocation()); window.scrollTo({ top: 0 });
  }, []);
  const value = useMemo(() => ({ ...location, navigate }), [location, navigate]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterContextValue {
  const value = useContext(RouterContext);
  if (!value) throw new Error('RouterProvider is missing');
  return value;
}
