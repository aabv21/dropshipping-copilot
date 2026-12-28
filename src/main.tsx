import './theme/app.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';

import { App } from './app/App.tsx';
import { routes } from './app/routes.tsx';
import { PALETTE, THEME } from './theme/theme.ts';

THEME.apply(THEME.stored());
PALETTE.apply(PALETTE.stored());

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');
createRoot(root).render(
  <StrictMode>
    <App router={createBrowserRouter(routes)} />
  </StrictMode>,
);
