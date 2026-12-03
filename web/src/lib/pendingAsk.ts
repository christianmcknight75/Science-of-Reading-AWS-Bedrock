import type { AskResult } from "../api";

// A teacher's question can contain a student's name. It must never sit in the address bar, the
// browser history or the page title. So the address only carries an opaque request id (#/ask?r=k3j9x),
// and the typed words live here, in memory, until the server has answered. The page then shows
// only the question the server sends back, which has names removed.
// Nothing here is written to localStorage, sessionStorage or the URL; closing the tab clears it.

interface Entry {
  text: string | null; // dropped as soon as the answer arrives
  answer: AskResult | null; // kept in memory so Back/Forward works within this visit
}
const entries = new Map<string, Entry>();
const MAX = 20;

export const clearPendingAsks = () => entries.clear();

const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

/** Remember a question for this visit and return the id to put in the address. */
export function startAsk(text: string): string {
  const id = newId();
  entries.set(id, { text, answer: null });
  while (entries.size > MAX) entries.delete(entries.keys().next().value as string);
  return id;
}

export const pendingText = (id: string): string | null => entries.get(id)?.text ?? null;
export const savedAnswer = (id: string): AskResult | null => entries.get(id)?.answer ?? null;
export const knowsAsk = (id: string): boolean => entries.has(id);

/** The answer is in: keep it (redacted by the server), forget the typed words. */
export function finishAsk(id: string, answer: AskResult): void {
  const e = entries.get(id);
  if (e) {
    e.text = null;
    e.answer = answer;
  }
}
