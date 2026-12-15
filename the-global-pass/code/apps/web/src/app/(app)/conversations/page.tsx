import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionButton } from '@/components/actions';
import { ApiForm } from '@/components/api-form';
import { formatDateTime } from '@/components/ui';
import { api } from '@/lib/api';
import { isStaffRole, type Conversation, type ConversationSummary, type Me } from '@/lib/types';

export const metadata: Metadata = { title: 'Conversations' };

const STATUS: Record<ConversationSummary['status'], [string, string]> = { waiting: ['Waiting for you', 'warn'], answered: ['Answered', 'ok'], closed: ['Closed', ''], assistant: ['Assistant only', ''] };
const FILTERS = [['', 'With the team'], ['waiting', 'Waiting'], ['answered', 'Answered'], ['closed', 'Closed'], ['assistant', 'Assistant only']] as const;
const WHO = { client: 'Client', assistant: 'Assistant', team: 'Team' } as const;

/** Chats that clients passed from the assistant to the agency's team. Owner and admin answer here. */
export default async function ConversationsPage({ searchParams }: { searchParams: Promise<{ id?: string; status?: string }> }) {
  const [sp, me] = await Promise.all([searchParams, api<Me>('/auth/me')]);
  if (!isStaffRole(me.user.role)) redirect('/dashboard');
  const status = FILTERS.find(([id]) => id && id === sp.status)?.[0] ?? '';
  const list = await api<ConversationSummary[]>(`/chat/conversations${status ? `?status=${status}` : ''}`);
  const chosen = list.find((c) => c.id === sp.id) ?? list[0];
  const open = chosen ? await api<Conversation>(`/chat/conversations/${chosen.id}`) : null;
  const href = (id: string): string => `/conversations?${status ? `status=${status}&` : ''}id=${id}`;
  const waiting = list.filter((c) => c.status === 'waiting').length;
  return (
    <>
      <header><h1>Conversations</h1><p className="muted">Clients first talk to the portal assistant. When they ask for a person, the chat arrives here with everything said so far.</p></header>
      <nav className="seg" aria-label="Show">
        {FILTERS.map(([id, label]) => <Link key={id || 'team'} href={id ? `/conversations?status=${id}` : '/conversations'} aria-current={status === id ? 'true' : undefined}>{label}</Link>)}
      </nav>
      <div className="convo">
        <section className="card convo-list" aria-label="Conversations">
          <div className="row"><h2>Chats</h2><span className={`tag ${waiting ? 'warn' : 'ok'}`}>{waiting ? `${waiting} waiting` : 'Nothing waiting'}</span></div>
          {list.length ? list.map((c) => (
            <Link key={c.id} href={href(c.id)} className="convo-item" aria-current={c.id === chosen?.id ? 'true' : undefined} scroll={false}>
              <span className="row"><strong>{c.client.name}</strong><span className={`tag ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}</span></span>
              <span className="muted">{c.preview || 'No message yet'}</span>
              <small className="muted">{c.service ? `${c.service.country} · ${c.service.name} · ` : ''}{formatDateTime(c.lastMessageAt)}</small>
            </Link>
          )) : <p className="muted">No conversation here.</p>}
        </section>
        <section className="card convo-thread" aria-label="Conversation">
          {open ? (
            <>
              <div className="row">
                <div><h2>{open.client.name}</h2><p className="muted">{open.client.email}{open.client.phone ? ` · ${open.client.phone}` : ''}{open.service ? ` · about ${open.service.country}: ${open.service.name}` : ''}</p></div>
                <span className={`tag ${STATUS[open.status][1]}`}>{STATUS[open.status][0]}</span>
              </div>
              <div className="chat-log static">
                {open.messages.map((m) => (
                  <div key={m.id} className={`chat-msg ${m.sender === 'client' ? 'assistant' : m.sender === 'team' ? 'client' : 'bot'}`}>
                    <small>{m.sender === 'team' ? (m.author ?? WHO.team) : WHO[m.sender]} · {formatDateTime(m.at)}</small>
                    <p>{m.text}</p>
                  </div>
                ))}
              </div>
              {open.status !== 'closed' ? (
                <ApiForm key={`${open.id}-${open.messages.length}`} method="POST" path={`/chat/conversations/${open.id}/reply`} submitLabel="Send reply"
                  fields={[{ name: 'text', label: 'Your reply', type: 'textarea', required: true, maxLength: 2000 }]} />
              ) : <p className="muted">This conversation is closed. The client's next message starts a new one.</p>}
              <div className="row" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
                {open.service ? <ActionButton method="POST" path="/cases" body={{ serviceId: open.service.id, clientId: open.client.id }} label="Start application for this client" confirm="Confirm: start the application" href="/cases/{id}" small /> : null}
                {open.status !== 'closed' ? <ActionButton method="POST" path={`/chat/conversations/${open.id}/close`} label="Close conversation" confirm="Confirm close" small /> : null}
              </div>
            </>
          ) : <p className="muted">Choose a conversation.</p>}
        </section>
      </div>
    </>
  );
}
