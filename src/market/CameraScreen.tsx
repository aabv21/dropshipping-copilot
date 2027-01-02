import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import type { Named } from '../../supabase/functions/_shared/assistant/types.ts';
import { useI18n } from '../i18n/index.ts';
import { FilePicker } from '../ui/FilePicker.tsx';
import { focusHere, focusUnlessWriting } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { DescribeForm } from './DescribeForm.tsx';
import { shrink } from './photo.ts';
import { Recognize } from './Recognize.tsx';
import { useWriteCheck } from './useChecks.ts';
import { useWritePhoto } from './usePhoto.ts';

type Take = (image: Blob | HTMLVideoElement) => void;
/** Why there is no picture: it isn't allowed, or there is no camera that works. */
type Trouble = 'blocked' | 'none';

/** What the computer's camera sees. It is on only while this is on the page. */
function Live({ onTake, onTrouble, children }: { onTake: Take; onTrouble: (trouble: Trouble) => void; children: ReactNode }) {
  const { t } = useI18n();
  const asking = useId();
  const video = useRef<HTMLVideoElement>(null);
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    let stream: MediaStream | undefined;
    let isGone = false;
    const turnOff = () => { stream?.getTracks().forEach((track) => { track.stop(); }); };
    const turnOn = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
        // The person may have left while the browser was asking.
        if (isGone) turnOff();
        else if (video.current !== null) video.current.srcObject = stream;
      } catch (error) {
        if (!isGone) onTrouble(error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name) ? 'blocked' : 'none');
      }
    };
    void turnOn();
    return () => {
      isGone = true;
      turnOff();
    };
  }, [onTrouble]);
  return (
    <>
      <video ref={video} className="shot" autoPlay muted playsInline aria-label={t('camera.sees')} onLoadedData={() => { setIsReady(true); }} />
      {!isReady && <p id={asking}>{t('camera.asking')}</p>}
      <div className="actions">
        <button ref={focusHere} type="button" className="btn primary" aria-disabled={!isReady} aria-describedby={isReady ? undefined : asking} onClick={() => { if (isReady && video.current !== null) onTake(video.current); }}><Icon name="camera" />{t('camera.shoot')}</button>
        {children}
      </div>
    </>
  );
}

/** The photo that was taken, and what the product is. Neither is kept until both are saved. */
function Taken({ photo, onAgain }: { photo: string; onAgain: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { start } = useWriteCheck();
  const { savePhoto } = useWritePhoto();
  const [named, setNamed] = useState<Named | null>(null);
  /** The product that was saved without the photo, because no more fit. */
  const [without, setWithout] = useState<string | null>(null);
  if (without !== null) {
    return (
      <section className="card">
        <h2 ref={focusHere} tabIndex={-1}>{t('camera.without')}</h2>
        <p>{t('camera.without.how')}</p>
        <div className="actions"><Link className="btn primary" to={`/radar/${without}`}>{t('talk.see.product')}</Link></div>
      </section>
    );
  }
  return (
    <>
      <section className="card bleed c5">
        <img className="shot" src={photo} alt={t('camera.yours')} />
        {named === null && <Recognize photo={photo} onNamed={setNamed} />}
        <div className="actions"><button type="button" className="btn" onClick={onAgain}><Icon name="camera" />{t('camera.again')}</button></div>
        <p className="muted small">{t('camera.private')}</p>
      </section>
      <section className="card c7">
        <h2 ref={focusUnlessWriting} tabIndex={-1} key={String(named === null)}>{t(named === null ? 'camera.name' : 'camera.is')}</h2>
        {named !== null && <p>{t('camera.is.maybe', { name: named.name })}</p>}
        {named?.brand === true && <p className="aside">{t('camera.is.brand')} {t('q.brand.warn')}</p>}
        <DescribeForm now={named === null ? undefined : { name: named.name, nameThere: named.english, niche: named.niche }} submit="add.start" onSave={async (described) => {
          const started = await start(described);
          if ('error' in started) return started.error;
          const failure = await savePhoto(started.id, photo);
          if (failure === null) await navigate(`/radar/${started.id}`);
          if (failure === 'photo.full') setWithout(started.id);
          return failure;
        }} />
      </section>
    </>
  );
}

const TIPS = ['camera.tip.one', 'camera.tip.light', 'camera.tip.people'] as const;
const ALLOW = ['camera.allow.1', 'camera.allow.2', 'camera.allow.3'] as const;

/** Starts a check from a photo. Nothing leaves the device until the product is saved, unless the person asks the assistant what it is. */
export function CameraScreen() {
  const { t } = useI18n();
  const [photo, setPhoto] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [isWrong, setIsWrong] = useState(false);
  const [isAgain, setIsAgain] = useState(false);
  // A phone has its own camera app, better than any page. A computer doesn't.
  const [isPhone] = useState(() => matchMedia('(pointer: coarse)').matches);

  const take: Take = (image) => {
    setIsWrong(false);
    shrink(image).then(setPhoto, () => { setIsWrong(true); });
  };
  const turnOn = () => {
    setTrouble(null);
    setIsWrong(false);
    setIsLive(true);
  };
  const typeIt = <Link className="btn quiet" to="/radar?open=new">{t('camera.type')}</Link>;
  return (
    <>
      <h1>{t('nav.camera')}</h1>
      {photo !== null ? <Taken photo={photo} onAgain={() => { setPhoto(null); setIsAgain(true); }} /> : (
        <>
          <section className="card bleed c7">
            <p>{t('camera.what')}</p>
            {isLive && trouble === null ? (
              <>
                <Live onTake={take} onTrouble={setTrouble}>{typeIt}</Live>
                {isWrong && <p className="neg" role="alert">{t('camera.wrong.shot')}</p>}
              </>
            ) : (
              <>
                <FilePicker accept="image/*" className="shot drop" isNext={isAgain} onTake={take}><Icon name="plus" />{t(isPhone ? 'camera.pick' : 'camera.drop')}</FilePicker>
                {isWrong && <p className="neg" role="alert">{t('camera.wrong')}</p>}
                <div className="actions">
                  {isPhone ? <FilePicker accept="image/*" className="btn primary" capture="environment" onTake={take}><Icon name="camera" />{t('camera.take')}</FilePicker>
                    : trouble === null && <button type="button" className="btn primary" onClick={turnOn}><Icon name="camera" />{t('camera.use')}</button>}
                  {typeIt}
                </div>
              </>
            )}
          </section>
          {trouble === null ? (
            <section className="card c5">
              <h2>{t('camera.tips')}</h2>
              <ul className="list">{TIPS.map((tip) => <li key={tip}><p>{t(tip)}</p></li>)}</ul>
              <p className="muted small">{t('camera.private')}</p>
            </section>
          ) : (
            <section className="card c5" role="alert">
              <h2>{t(`camera.${trouble}`)}</h2>
              {trouble === 'none' ? <p>{t('camera.none.text')}</p> : <ol className="steps">{ALLOW.map((step) => <li key={step}><p>{t(step)}</p></li>)}</ol>}
              <div className="actions"><button ref={focusHere} type="button" className="btn" onClick={turnOn}>{t('camera.retry')}</button></div>
            </section>
          )}
        </>
      )}
    </>
  );
}
