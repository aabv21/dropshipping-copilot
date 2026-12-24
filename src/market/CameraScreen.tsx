import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { DescribeForm } from './DescribeForm.tsx';
import { shrink } from './photo.ts';
import { useWriteCheck } from './useChecks.ts';
import { useWritePhoto } from './usePhoto.ts';

type Take = (image: Blob | HTMLVideoElement) => void;
/** Why there is no picture: it isn't allowed, or there is no camera that works. */
type Trouble = 'blocked' | 'none';

/** Chooses an image from the device. Over an area, one can also be dropped on it. */
function Picker({ className, capture, isNext = false, onTake, children }: { className: string; capture?: 'environment'; isNext?: boolean; onTake: Take; children: ReactNode }) {
  return (
    <label className={className}>
      <input ref={isNext ? focusHere : undefined} type="file" accept="image/*" capture={capture} onChange={({ target }) => {
        const file = target.files?.[0];
        if (file !== undefined) onTake(file);
        // Choosing the same one again counts too.
        target.value = '';
      }} />
      {children}
    </label>
  );
}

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
  return (
    <>
      <section className="card bleed c5">
        <img className="shot" src={photo} alt={t('camera.yours')} />
        <div className="actions"><button type="button" className="btn" onClick={onAgain}><Icon name="camera" />{t('camera.again')}</button></div>
        <p className="muted small">{t('camera.private')}</p>
      </section>
      <section className="card c7">
        <h2 ref={focusHere} tabIndex={-1}>{t('camera.name')}</h2>
        <DescribeForm submit="add.start" onSave={async (described) => {
          const started = await start(described);
          if ('error' in started) return started.error;
          const failure = await savePhoto(started.id, photo);
          if (failure === null) await navigate(`/radar/${started.id}`);
          return failure;
        }} />
      </section>
    </>
  );
}

const TIPS = ['camera.tip.one', 'camera.tip.light', 'camera.tip.people'] as const;
const ALLOW = ['camera.allow.1', 'camera.allow.2', 'camera.allow.3'] as const;

/** Starts a check from a photo. Nothing leaves the device until the product is saved, and what it is, the person says. */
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
                <Picker className="shot drop" isNext={isAgain} onTake={take}><Icon name="plus" />{t(isPhone ? 'camera.pick' : 'camera.drop')}</Picker>
                {isWrong && <p className="neg" role="alert">{t('camera.wrong')}</p>}
                <div className="actions">
                  {isPhone ? <Picker className="btn primary" capture="environment" onTake={take}><Icon name="camera" />{t('camera.take')}</Picker>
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
