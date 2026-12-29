import { useState } from 'react';
import { Link, useMatch, useNavigate, useSearchParams } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { AskSheet, type Said } from './AskSheet.tsx';

/** Asking the app, from any screen. The panel is part of the address, so the back button of a phone closes it. What was asked stays while the app is open. */
export function Ask() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const at = useMatch('/radar/:id/*')?.params;
  const [talk, setTalk] = useState<readonly Said[]>([]);
  const asking = new URLSearchParams(params);
  asking.set('ask', '1');
  const here = new URLSearchParams(params);
  here.delete('ask');
  return (
    <>
      <Link className="ask" to={`?${asking.toString()}`} preventScrollReset><Icon name="ask" /><span>{t('talk.open')}</span></Link>
      {params.has('ask') && (
        <AskSheet talk={talk} onTalk={setTalk} about={at?.id} isChecking={at?.['*'] === 'check'} onClose={() => { void navigate(`?${here.toString()}`, { replace: true, preventScrollReset: true }); }} />
      )}
    </>
  );
}
