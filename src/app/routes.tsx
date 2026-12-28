import { Link, type RouteObject } from 'react-router';

import { CampaignScreen } from '../campaigns/CampaignScreen.tsx';
import { HomeScreen } from '../home/HomeScreen.tsx';
import { useI18n } from '../i18n/index.ts';
import { ImportScreen } from '../import/ImportScreen.tsx';
import { LedgerScreen } from '../ledger/LedgerScreen.tsx';
import { LearnedScreen } from '../lessons/LearnedScreen.tsx';
import { CameraScreen } from '../market/CameraScreen.tsx';
import { ProductScreen } from '../market/ProductScreen.tsx';
import { RadarScreen } from '../market/RadarScreen.tsx';
import { MetaConnectScreen } from '../meta/MetaConnectScreen.tsx';
import { MetaScreen } from '../meta/MetaScreen.tsx';
import { MoreScreen } from '../more/MoreScreen.tsx';
import { NoticesScreen } from '../notices/NoticesScreen.tsx';
import { NumbersScreen } from '../numbers/NumbersScreen.tsx';
import { OrdersScreen } from '../orders/OrdersScreen.tsx';
import { PlanScreen } from '../plan/PlanScreen.tsx';
import { PrivacyScreen } from '../privacy/PrivacyScreen.tsx';
import { TermsScreen } from '../privacy/TermsScreen.tsx';
import { ConnectScreen } from '../shop/ConnectScreen.tsx';
import { ShopScreen } from '../shop/ShopScreen.tsx';
import { AppLayout } from './AppLayout.tsx';

function LostScreen() {
  const { t } = useI18n();
  return (
    <>
      <h1>{t('app.lost')}</h1>
      <p><Link className="btn" to="/">{t('app.lost.go')}</Link></p>
    </>
  );
}

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: 'radar', element: <RadarScreen /> },
      { path: 'radar/:id', element: <ProductScreen /> },
      { path: 'radar/:id/check', element: <ProductScreen part="check" /> },
      { path: 'radar/:id/results', element: <ProductScreen part="results" /> },
      { path: 'radar/:id/ads', element: <CampaignScreen /> },
      { path: 'radar/:id/ads/:number', element: <CampaignScreen /> },
      { path: 'camera', element: <CameraScreen /> },
      { path: 'ledger', element: <LedgerScreen /> },
      { path: 'ledger/import', element: <ImportScreen /> },
      { path: 'ledger/orders', element: <OrdersScreen /> },
      { path: 'ledger/numbers', element: <NumbersScreen /> },
      { path: 'notices', element: <NoticesScreen /> },
      { path: 'more', element: <MoreScreen /> },
      { path: 'more/learned', element: <LearnedScreen /> },
      { path: 'more/plan', element: <PlanScreen /> },
      { path: 'more/meta', element: <MetaScreen /> },
      { path: 'more/meta/connect/:step', element: <MetaConnectScreen /> },
      { path: 'more/shop', element: <ShopScreen /> },
      { path: 'more/shop/connect/:step', element: <ConnectScreen /> },
      { path: 'privacy', element: <PrivacyScreen /> },
      { path: 'terms', element: <TermsScreen isInside /> },
      { path: '*', element: <LostScreen /> },
    ],
  },
];
