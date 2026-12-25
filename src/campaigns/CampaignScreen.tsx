import { type ReactNode, useEffect, useRef } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';

import { answersOf } from '../../supabase/functions/_shared/campaign/write.ts';
import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { type Check, useChecks } from '../market/useChecks.ts';
import { useJudge } from '../market/useJudge.ts';
import { useProfile } from '../profile/useProfile.ts';
import { mostOf } from '../trials/Spend.tsx';
import { useTests } from '../trials/useTests.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { AdEditor } from './AdEditor.tsx';
import { AdsStep } from './AdsStep.tsx';
import { AnswersStep } from './AnswersStep.tsx';
import { BeganSheet } from './BeganSheet.tsx';
import { PublishStep } from './PublishStep.tsx';
import { SpendStep } from './SpendStep.tsx';
import { adsOf, type CampaignRow, useCampaign, useCampaigns } from './useCampaign.ts';

const STEPS = ['camp.tell', 'camp.three', 'camp.spend', 'camp.publish'] as const;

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
function Preparing({ check, campaign, number, tests, saving }: { check: Check; campaign: CampaignRow | null; number: number; /** How many the product has had. */ tests: number; saving: Pick<ReturnType<typeof useCampaign>, 'save' | 'saveAds'> }): ReactNode {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const judging = useJudge();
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
  const { loss_limit: limit, daily } = campaign;
  // Publishing needs to know how much, so without it the furthest is that question.
  const furthest = limit === null || daily === null ? 3 : 4;
  const asked = Number(params.get('step'));
  const step = asked >= 1 ? Math.min(Math.floor(asked), furthest) : furthest === 3 ? 2 : 4;
  return (
    <>
      <Head key="steps" back={step === 1 ? check.name : t('step.back')} to={step === 1 ? `/radar/${check.id}` : `?step=${String(step - 1)}`} title={t(STEPS[step - 1] ?? 'camp.tell')} step={step} />
      {step === 1 && <AnswersStep campaign={campaign} save={saving.save} />}
      {step === 2 && <AdsStep campaign={campaign.id} ads={ads} check={check} channel={answers.channel} saveAds={saving.saveAds} />}
      {step === 3 && judging !== undefined && profile !== undefined && <SpendStep campaign={campaign} most={mostOf(check, judging.own)} ads={ads.filter(({ used }) => used).length} profile={profile} next="?step=4" save={saving.save} />}
      {step === 4 && limit !== null && daily !== null && <PublishStep check={check} answers={answers} ads={ads} limit={limit} daily={daily} tests={tests} />}
      {step === 4 && limit !== null && daily !== null && judging !== undefined && params.get('open') === 'start' && (
        <BeganSheet id={campaign.id} check={check} verdict={judging.judge(check)} ads={ads} limit={limit} daily={daily} saveAds={saving.saveAds}
          onClose={() => { void navigate('?step=4', { replace: true, preventScrollReset: true }); }} onDone={() => { void navigate(`/radar/${check.id}`, { replace: true }); }} />
      )}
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
  const mine = tests.data?.filter(({ product_id }) => product_id === id) ?? [];
  // One at a time, and a second one can't begin on the same day: that one goes on.
  if (check !== undefined && mine.some(({ stopped_on, started_on }) => stopped_on === null || started_on === dayOf(new Date()))) return <Navigate to={`/radar/${check.id}`} replace />;
  return (
    <>
      <DataNotice query={checks.data === undefined ? checks : campaigns.data === undefined ? campaigns : tests} />
      {check !== undefined && campaign !== undefined && <Preparing check={check} campaign={campaign} number={Number(number)} tests={mine.length} saving={saving} />}
      {check === undefined && checks.data !== undefined && <section className="card"><h1>{t('radar.missing')}</h1></section>}
    </>
  );
}
