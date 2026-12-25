import { type ReactNode, useEffect, useRef } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { type Check, useChecks } from '../market/useChecks.ts';
import { useOwnFigures } from '../market/useOwnFigures.ts';
import { useProfile } from '../profile/useProfile.ts';
import { mostOf } from '../trials/Spend.tsx';
import { useTests } from '../trials/useTests.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { AdEditor } from './AdEditor.tsx';
import { AdsStep } from './AdsStep.tsx';
import { AnswersStep } from './AnswersStep.tsx';
import { SpendStep } from './SpendStep.tsx';
import { adsOf, answersOf, type CampaignRow, useCampaign, useCampaigns } from './useCampaign.ts';

const STEPS = ['camp.tell', 'camp.three', 'camp.spend'] as const;

/** The way back, what this is and, in a step, how far it goes. */
function Head({ back, to, title, step = 0 }: { back: string; to: string; title: string; step?: number }) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  // Going from a step to another doesn't leave the page, so nothing else says that it changed.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus();
  }, [step]);
  return (
    <>
      <nav aria-label={t('nav.radar')}><Link className="btn quiet" to={to}><Icon name="back" />{back}</Link></nav>
      <header className="said">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {step > 0 && (
          <div className="progress">
            <p className="muted small" id="progress">{t('step.at', { n: step, total: STEPS.length })}</p>
            <progress value={step} max={STEPS.length} aria-labelledby="progress" />
          </div>
        )}
      </header>
    </>
  );
}

/** What was said decides how far this can go, so nothing else has to be kept: it opens where it was left. */
function Preparing({ check, campaign, number, saving }: { check: Check; campaign: CampaignRow | null; number: number; saving: Pick<ReturnType<typeof useCampaign>, 'save' | 'saveAds'> }): ReactNode {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const own = useOwnFigures();
  const { data: profile } = useProfile();
  const page = `/radar/${check.id}/ads`;
  const answers = campaign === null ? null : answersOf(campaign);
  if (campaign === null || answers === null) {
    return (
      <>
        <Head key="steps" back={check.name} to={`/radar/${check.id}`} title={t('camp.tell')} step={1} />
        <AnswersStep campaign={campaign} save={saving.save} />
      </>
    );
  }
  const ads = adsOf(campaign, answers, check);
  const ad = ads.find((one) => one.number === number);
  if (ad !== undefined) {
    return (
      <>
        <Head back={t('camp.back')} to={`${page}?step=2`} title={t(`camp.angle.${ad.angle}`)} />
        <AdEditor ad={ad} answers={answers} productId={check.id} saveAds={saving.saveAds} />
      </>
    );
  }
  const asked = Number(params.get('step'));
  const step = asked >= 1 && asked <= STEPS.length ? Math.floor(asked) : campaign.loss_limit === null ? 2 : STEPS.length;
  return (
    <>
      <Head key="steps" back={step === 1 ? check.name : t('step.back')} to={step === 1 ? `/radar/${check.id}` : `?step=${String(step - 1)}`} title={t(STEPS[step - 1] ?? 'camp.tell')} step={step} />
      {step === 1 && <AnswersStep campaign={campaign} save={saving.save} />}
      {step === 2 && <AdsStep ads={ads} productId={check.id} channel={answers.channel} saveAds={saving.saveAds} />}
      {step === 3 && own !== undefined && profile !== undefined && <SpendStep campaign={campaign} most={mostOf(check, own)} ads={ads.filter(({ used }) => used).length} profile={profile} next={`/radar/${check.id}/check?open=start`} save={saving.save} />}
    </>
  );
}

/** The ads of a product before its test begins. */
export function CampaignScreen() {
  const { t } = useI18n();
  const { id, number } = useParams();
  const checks = useChecks();
  const tests = useTests();
  const campaigns = useCampaigns();
  const { campaign, ...saving } = useCampaign(id);
  const check = checks.data?.find((one) => one.id === id);
  if (check !== undefined && tests.data?.some(({ product_id, stopped_on }) => product_id === id && stopped_on === null) === true) return <Navigate to={`/radar/${check.id}`} replace />;
  return (
    <>
      <DataNotice query={checks.data === undefined ? checks : campaigns.data === undefined ? campaigns : tests} />
      {check !== undefined && campaign !== undefined && <Preparing check={check} campaign={campaign} number={Number(number)} saving={saving} />}
      {check === undefined && checks.data !== undefined && <section className="card"><h1>{t('radar.missing')}</h1></section>}
    </>
  );
}
