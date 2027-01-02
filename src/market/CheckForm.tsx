import { type ReactNode, type SyntheticEvent, useId, useState } from 'react';

import { type MessageKey, useI18n } from '../i18n/index.ts';
import { useTask } from '../ui/useTask.ts';

/** A question with a few answers to pick from. */
export function Ask<T extends string>({ question, options, chosen, onPick, children }: { question: string; options: readonly (readonly [T, MessageKey])[]; chosen: T | undefined; onPick: (answer: T) => void; children?: ReactNode }) {
  const { t } = useI18n();
  const name = useId();
  return (
    <fieldset>
      <legend>{question}</legend>
      <div className="pick">
        {options.map(([value, label]) => <label key={value}><input type="radio" name={name} checked={chosen === value} onChange={() => { onPick(value); }} />{t(label)}</label>)}
      </div>
      {children}
    </fieldset>
  );
}

/** What is wrong with what was typed, beside its field if it is about one. */
export type Problem = { field?: string; text: string } | null;

/** What every form of a check shares: looking at what was typed, saving it, and saying what went wrong with nothing lost. */
export function CheckForm({ buttons, problem, save, onDone, children }: {
  buttons: (busy: boolean) => ReactNode; onDone: () => void;
  problem: () => Problem; save: () => Promise<MessageKey | null>; children: (errorOf: (field: string) => string | null) => ReactNode;
}) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<MessageKey>();
  const [wrong, setWrong] = useState<Problem>(null);
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const found = problem();
    setWrong(found);
    if (found === null) {
      void run(async () => {
        const failure = await save();
        // One that was closed while it was saving has nothing left to close: something else may be open by now.
        if (failure === null && form.isConnected) onDone();
        return failure;
      });
      return;
    }
    const input = form.elements.namedItem(found.field ?? '');
    if (input instanceof HTMLElement) input.focus();
  };
  const message = wrong === null ? error !== null && t(error) : wrong.field === undefined && wrong.text;
  return (
    <form className="form" noValidate onSubmit={submit}>
      {children((field) => (wrong?.field === field ? wrong.text : null))}
      {message !== false && <p className="neg" role="alert">{message}</p>}
      <div className="actions">{buttons(busy)}</div>
    </form>
  );
}
