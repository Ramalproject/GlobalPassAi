'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { call, RequestError } from '@/lib/client';
import type { Chat } from '@/lib/types';
import { Icon } from './icons';

const ASK_EVENT = 'assistant:ask';

async function load(): Promise<Chat> {
  const res = await fetch('/api/proxy/v1/chat', { cache: 'no-store' });
  if (!res.ok) throw new RequestError(res.status, 'The assistant is not reachable. Try again in a moment.');
  return (await res.json()) as Chat;
}

/** Opens the assistant from anywhere on the page, optionally with a question already sent. */
export function AskAssistant({ question, label, className }: { question: string; label: string; className?: string }) {
  return (
    <button type="button" className={className ?? 'btn ghost'} onClick={() => window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: question }))}>
      {label}
    </button>
  );
}

/**
 * The portal assistant: a chat panel on every page of the client portal.
 * It answers from the portal's own data and passes the conversation to the agency's team when asked.
 */
export function Assistant({ unread, firstName }: { unread: number; firstName: string }) {
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [badge, setBadge] = useState(unread);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const withTeam = chat?.status === 'waiting' || chat?.status === 'answered';

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setChat(await load());
      setError(null);
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'The assistant is not reachable. Try again in a moment.');
    }
  }, []);

  const send = useCallback(async (text: string): Promise<void> => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      setChat(await call<Chat>('POST', '/chat/messages', { text: body }));
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'Your message was not sent. Try again.');
    } finally {
      setBusy(false);
    }
  }, []);

  const act = async (path: '/chat/handover' | '/chat/end'): Promise<void> => {
    setBusy(true);
    try {
      setChat(await call<Chat>('POST', path));
    } catch (err) {
      setError(err instanceof RequestError ? err.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Opening the panel loads the conversation, which also marks the team's replies as read.
  useEffect(() => {
    if (!open) return;
    setBadge(0);
    void refresh();
    input.current?.focus();
  }, [open, refresh]);

  // While the conversation is with the team, look for their reply every few seconds.
  useEffect(() => {
    if (!open || !withTeam) return;
    const timer = window.setInterval(() => void refresh(), 12_000);
    return () => window.clearInterval(timer);
  }, [open, withTeam, refresh]);

  // Any page can open the assistant with a question, for example "Ask about this service".
  useEffect(() => {
    const onAsk = (e: Event): void => {
      setOpen(true);
      const question = (e as CustomEvent<string>).detail;
      if (question) void send(question);
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, [send]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [chat, busy]);

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const text = input.current?.value ?? '';
    if (input.current) input.current.value = '';
    void send(text);
  }

  const messages = chat?.messages ?? [];
  const last = messages[messages.length - 1];
  const chips = !chat ? [] : messages.length === 0 ? chat.chips : last?.sender === 'assistant' && chat.status === 'assistant' ? last.chips : [];

  if (!open) {
    return (
      <button type="button" className="chatfab" onClick={() => setOpen(true)} aria-label={badge ? `Open the assistant, ${badge} new ${badge === 1 ? 'reply' : 'replies'}` : 'Open the assistant'}>
        <Icon name="spark" size={22} />
        <span>Ask us</span>
        {badge ? <b>{badge}</b> : null}
      </button>
    );
  }
  return (
    <section className="chat" role="dialog" aria-label="Assistant">
      <header className="chat-head">
        <div>
          <strong>{withTeam ? 'Our team' : 'Assistant'}</strong>
          <small>{chat?.status === 'waiting' ? 'Your message is with our team. They reply here.' : chat?.status === 'answered' ? 'Our team replied. Write back any time.' : 'Answers from this portal. Not legal advice.'}</small>
        </div>
        <button type="button" className="chat-x" onClick={() => setOpen(false)} aria-label="Close the assistant">×</button>
      </header>
      <div className="chat-log" ref={log} aria-live="polite">
        <div className="chat-msg assistant"><p>{firstName ? `Hi ${firstName}. ` : ''}{chat?.greeting.replace(/^Hi, /, '').replace(/^./, (c) => c.toUpperCase()) ?? 'One moment…'}</p></div>
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.sender}`}>
            {m.sender === 'team' ? <small>{m.author ?? 'Our team'}</small> : null}
            <p>{m.text}</p>
            {m.links.length ? <div className="chat-links">{m.links.map((l) => <Link key={l.href} href={l.href}>{l.label} <Icon name="arrow" size={14} /></Link>)}</div> : null}
          </div>
        ))}
        {busy ? <div className="chat-msg assistant"><p>…</p></div> : null}
        {error ? <p className="chat-error" role="alert">{error}</p> : null}
      </div>
      {chips.length ? <div className="chat-chips">{chips.map((c) => <button key={c} type="button" disabled={busy} onClick={() => void send(c)}>{c}</button>)}</div> : null}
      <form className="chat-form" onSubmit={onSubmit}>
        <label className="sr" htmlFor="chat-input">Your message</label>
        <input id="chat-input" ref={input} type="text" maxLength={2000} autoComplete="off" placeholder={withTeam ? 'Write to our team' : 'Ask about a visa, documents or fees'} />
        <button type="submit" className="btn" disabled={busy} aria-label="Send"><Icon name="arrow" size={18} /></button>
      </form>
      <footer className="chat-foot">
        {withTeam ? <button type="button" disabled={busy} onClick={() => void act('/chat/end')}>End this chat</button> : <button type="button" disabled={busy} onClick={() => void act('/chat/handover')}>Talk to our team</button>}
        {chat?.id && !withTeam ? <button type="button" disabled={busy} onClick={() => void act('/chat/end')}>Start over</button> : null}
      </footer>
    </section>
  );
}
