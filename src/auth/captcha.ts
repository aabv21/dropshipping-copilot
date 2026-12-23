// Cloudflare Turnstile, the bot check before a code is emailed. Off, and nothing loaded, unless there is a site key.

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface Turnstile {
  render: (place: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global {
  interface Window { turnstile?: Turnstile }
}

let script: Promise<Turnstile> | undefined;

function loadScript(): Promise<Turnstile> {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    const fail = () => {
      // So the next try starts again instead of repeating this failure.
      script = undefined;
      tag.remove();
      reject(new Error('the bot check could not be loaded'));
    };
    tag.src = SCRIPT;
    tag.addEventListener('error', fail);
    tag.addEventListener('load', () => {
      if (window.turnstile === undefined) fail();
      else resolve(window.turnstile);
    });
    document.head.append(tag);
  });
  return script;
}

/** One token for one request. The widget shows itself in `place` only if it needs a tap. */
export async function solveCaptcha(place: HTMLElement): Promise<string | undefined> {
  const sitekey = import.meta.env['VITE_TURNSTILE_SITE_KEY'] as string | undefined;
  if (sitekey === undefined || sitekey === '') return undefined;
  const turnstile = await loadScript();
  let widget: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = () => {
        reject(new Error('the bot check failed'));
        return true;
      };
      widget = turnstile.render(place, {
        sitekey, size: 'flexible', appearance: 'interaction-only', retry: 'never', callback: resolve,
        'error-callback': fail, 'expired-callback': fail, 'timeout-callback': fail, 'unsupported-callback': fail,
      });
    });
  } finally {
    if (widget !== undefined) turnstile.remove(widget);
  }
}
