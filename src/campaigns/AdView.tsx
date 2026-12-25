import { type Answers, folded } from '../../supabase/functions/_shared/campaign/write.ts';
import { useI18n } from '../i18n/index.ts';

/** The text has a normal space in its amounts, to be pasted anywhere. Here an amount stays in one piece. */
const whole = (text: string) => text.replace(/\$ (?=\d)/g, '$\u00a0');

/** How an ad would look: what is read before "see more", the picture and the button. It copies no network. */
export function AdView({ text, title, channel, photo }: { text: string; title: string; channel: Answers['channel']; photo: string | null }) {
  const { t } = useI18n();
  const { seen, more } = folded(text);
  return (
    <div className="adview">
      <p lang="es">{more ? <>{whole(seen)}… <span className="muted">{t('camp.more')}</span></> : whole(text)}</p>
      {photo === null ? <p className="rest">{t('camp.picture')}</p> : <img className="shot" src={photo} alt={t('camera.yours')} />}
      <div className="foot"><strong lang="es">{whole(title)}</strong><span>{t(`camp.button.${channel}`)}</span></div>
    </div>
  );
}
