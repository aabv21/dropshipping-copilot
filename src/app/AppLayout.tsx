import { useEffect, useRef } from 'react';
import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { UpdateNotice } from './UpdateNotice.tsx';

export const PLACES = [
  { name: 'home', path: '/' },
  { name: 'radar', path: '/radar' },
  { name: 'camera', path: '/camera' },
  { name: 'money', path: '/money' },
  { name: 'more', path: '/more' },
] as const;

export function AppLayout() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const shown = useRef(pathname);

  // Without this, someone using a screen reader hears nothing when the place changes.
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="app">
      <a className="skip" href="#content">{t('app.skip')}</a>
      <main className="main" id="content" ref={main} tabIndex={-1}>
        <UpdateNotice />
        <Outlet />
      </main>
      <nav className="nav" aria-label={t('app.menu')}>
        <p className="brand" translate="no">Dropshipping Copilot</p>
        <ul>
          {PLACES.map(({ name, path }) => (
            <li key={name}><NavLink to={path} end={path === '/'}><Icon name={name} />{t(`nav.${name}`)}</NavLink></li>
          ))}
        </ul>
      </nav>
      <ScrollRestoration />
    </div>
  );
}
