import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** A browser that turns the voice into text, as the app sees it. `answer` is what happens when the microphone is asked for: `nothing` is a browser that has it and never says a word. */
export function fakeEar({ phone = false, answer = 'yes' }: { phone?: boolean; answer?: string } = {}) {
  const ear = { on: false, language: '', started: 0, dropped: 0, hear: (() => undefined) as (...heard: string[]) => void };
  class Recognizer {
    lang = ''; continuous = false; interimResults = false;
    onstart?: () => void; onend?: () => void; onspeechstart?: () => void;
    onresult?: (event: unknown) => void; onerror?: (event: { error: string }) => void;
    start() {
      ear.started += 1;
      ear.language = this.lang;
      if (answer === 'nothing') return;
      if (answer !== 'yes') { this.onerror?.({ error: answer }); this.onend?.(); return; }
      ear.on = true;
      this.onstart?.();
      ear.hear = (...heard) => { act(() => { this.onspeechstart?.(); this.onresult?.({ results: heard.map((transcript) => [{ transcript }]) }); }); };
    }
    end() { if (ear.on) { ear.on = false; this.onend?.(); } }
    stop() { this.end(); }
    abort() { ear.dropped += 1; this.end(); }
  }
  vi.stubGlobal('webkitSpeechRecognition', Recognizer);
  vi.stubGlobal('matchMedia', () => ({ matches: phone }));
  return ear;
}

/** A browser that reads aloud. `said` is what it was given to read, and `end` is the moment it finishes. */
export function fakeVoice() {
  const voice = { said: [] as string[], language: '', silenced: 0, end: (): void => undefined };
  class Utterance {
    lang = ''; onend?: () => void; onerror?: () => void;
    text: string;
    constructor(text: string) { this.text = text; }
  }
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  vi.stubGlobal('speechSynthesis', {
    speak: (line: Utterance) => { voice.said.push(line.text); voice.language = line.lang; voice.end = () => { act(() => { line.onend?.(); }); }; },
    cancel: () => { voice.silenced += 1; },
  });
  // jsdom has no layout, so it doesn't know what is on a line of its own.
  Object.defineProperty(HTMLElement.prototype, 'innerText', { configurable: true, get(this: HTMLElement) { return [...this.children].map(({ textContent }) => textContent).join('\n'); } });
  return voice;
}
