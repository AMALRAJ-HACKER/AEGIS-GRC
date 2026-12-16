import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const ROUTE_ORDER = [
  '/dashboard',
  '/frameworks',
  '/controls',
  '/risks',
  '/reports',
  '/audit-log',
  '/tasks',
  '/evidence',
  '/assets',
  '/vendors',
  '/ai',
  '/agents',
  '/pentest',
  '/simulator',
  '/notifications',
  '/profile',
  '/settings',
];

function routeRank(pathname: string): number {
  const exact = ROUTE_ORDER.findIndex((prefix) => pathname === prefix);
  if (exact >= 0) return exact;
  const prefix = ROUTE_ORDER.findIndex((p) => pathname.startsWith(`${p}/`));
  return prefix >= 0 ? prefix + 0.5 : 99;
}

/**
 * Returns +1 for forward / deeper / lower-in-menu navigation,
 * -1 for backward / POP / higher-in-menu navigation.
 */
export function useNavDirection(): 1 | -1 {
  const location = useLocation();
  const navType = useNavigationType();
  const prevPathRef = useRef<string>(location.pathname);
  const directionRef = useRef<1 | -1>(1);

  if (prevPathRef.current !== location.pathname) {
    if (navType === 'POP') {
      directionRef.current = -1;
    } else {
      const prevRank = routeRank(prevPathRef.current);
      const nextRank = routeRank(location.pathname);
      const prevDepth = prevPathRef.current.split('/').filter(Boolean).length;
      const nextDepth = location.pathname.split('/').filter(Boolean).length;
      if (nextRank !== prevRank) {
        directionRef.current = nextRank > prevRank ? 1 : -1;
      } else {
        directionRef.current = nextDepth >= prevDepth ? 1 : -1;
      }
    }
  }

  useEffect(() => {
    prevPathRef.current = location.pathname;
  }, [location.pathname]);

  return directionRef.current;
}
