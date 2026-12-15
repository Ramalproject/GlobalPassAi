'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Icon } from './icons';

interface Item { id: string; title: string; text: string; figure?: string; href?: string }
interface Turn { me?: boolean; text: string; hits?: Item[] }

/**
 * "Let us guide you": matches the words typed against the services (or the rules) of the chosen country.
 * It is a keyword match over the catalogue shown on this page, not an AI answer, and it says so when nothing fits.
 */
export function Guide({ country, mode, items }: { country: string; mode: 'services' | 'rules'; items: Item[] }) {
  const [log, setLog] = useState<Turn[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const rules = mode === 'rules';

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const text = input.current?.value.trim() ?? '';
    if (!text) return;
    const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
    const hits = items
      .map((x) => [words.filter((w) => `${x.title} ${x.text}`.toLowerCase().includes(w)).length, x] as const)
      .filter(([n]) => n > 0)
      .sort((a, b) => b[0] - a[0])
      .slice(0, 3)
      .map(([, x]) => x);
    const reply = hits.length ? (rules ? `In ${country}:` : 'These fit best:') : rules ? 'Nothing matched. Try words like work, hours, address or abroad.' : 'Nothing matched. Try words like study, work, visit or spouse.';
    setLog((l) => [...l, { me: true, text }, { text: reply, hits }]);
    if (input.current) input.current.value = '';
  }

  return (
    <aside className="guide" aria-label="Guide">
      <h2>Let us guide you</h2>
      <div className="log" aria-live="polite">
        <div className="bot">
          <p>{rules ? `Ask about a rule in ${country}, for example "work hours" or "time abroad".` : `Tell me what you want to do in ${country}, for example "work after study" or "bring my spouse".`}</p>
        </div>
        {log.map((m, i) =>
          m.me ? (
            <p key={i} className="me">{m.text}</p>
          ) : (
            <div key={i} className="bot">
              <p>{m.text}</p>
              {m.hits?.map((h) =>
                h.href ? (
                  <Link key={h.id} href={h.href}>{h.title}<Icon name="arrow" size={14} /></Link>
                ) : (
                  <p key={h.id}><strong>{h.title}:</strong> {h.figure}</p>
                ),
              )}
            </div>
          ),
        )}
      </div>
      <form className="ask" onSubmit={onSubmit}>
        <label className="sr" htmlFor="guide-input">Message</label>
        <input ref={input} id="guide-input" name="m" placeholder={rules ? 'Ask about a rule' : 'Type your goal'} autoComplete="off" maxLength={120} />
        <button aria-label="Send"><Icon name="arrow" size={18} /></button>
      </form>
    </aside>
  );
}
