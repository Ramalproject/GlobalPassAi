import type { ReactNode } from 'react';
import { LogoutButton, NavLink } from '@/components/actions';
import { Assistant } from '@/components/assistant';
import { Icon, Logo } from '@/components/icons';
import { api } from '@/lib/api';
import type { IconName } from '@/lib/art';
import { isStaffRole, ROLE_LABEL, type CaseListItem, type Me, type Page } from '@/lib/types';


type Item = [href: string, label: string, icon: IconName];
const CLIENT_MENU: Item[] = [['/dashboard', 'Dashboard', 'home'], ['/services', 'Services', 'grid'], ['/cases', 'My cases', 'case'], ['/updates', 'Updates', 'spark'], ['/documents', 'Documents', 'folder'], ['/profile', 'My profile', 'badge'], ['/compliance', 'Compliance', 'shield'], ['/conditions', 'Visa conditions', 'compass']];
/** An agent (partner): their own students and those students' applications. */
const PARTNER_MENU: Item[] = [['/students', 'My students', 'users'], ['/cases', 'Cases', 'folder'], ['/services', 'Services', 'grid'], ['/compliance', 'Compliance', 'shield'], ['/conditions', 'Visa conditions', 'compass']];
const TEAM_MENU: Item[] = [['/dashboard', 'Dashboard', 'home'], ['/cases', 'Cases', 'folder'], ['/desk', 'Desk', 'case'], ['/lawyers', 'Lawyers', 'badge'], ['/forms', 'Forms', 'file'], ['/compliance', 'Compliance', 'shield'], ['/conditions', 'Visa conditions', 'compass']];
const STAFF_MENU: Item[] = [['/partners', 'Agents', 'users'], ['/conversations', 'Conversations', 'inbox'], ['/fees', 'Fees', 'file'], ['/people', 'People', 'users'], ['/integrations', 'Integrations', 'compass']];

export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await api<Me>('/auth/me');
  // An approved lawyer without a country and licence cannot see any case yet; say so instead of failing.
  const waiting = me.user.role === 'lawyer' && !me.lawyer;
  const cases = waiting ? { total: 0 } : await api<Page<CaseListItem>>('/cases?pageSize=1');
  const isClient = me.user.role === 'client';
  // Chats waiting for the super admin and admins, unread team replies for a client. Lawyers answer inside a case instead.
  const chats = waiting || me.user.role === 'lawyer' || me.user.role === 'agent' ? { count: 0 } : await api<{ count: number }>('/chat/waiting');
  const toVerify = isStaffRole(me.user.role) ? await api<{ count: number }>('/verification/waiting') : { count: 0 };
  const isAgent = me.user.role === 'agent';
  const menu = isClient ? CLIENT_MENU : isAgent ? PARTNER_MENU : isStaffRole(me.user.role) ? [...TEAM_MENU, ...STAFF_MENU]
    // A lawyer sees their own profile, not the list of every lawyer.
    : TEAM_MENU.map((item): Item => (item[0] === '/lawyers' ? ['/profile', 'Profile', 'badge'] : item));
  const initials = me.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side">
        <div className="brand"><Logo /></div>
        <nav className="menu" aria-label="Main">
          {(waiting ? [] : menu).map(([href, label, icon]) => (
            <NavLink key={href} href={href}>
              <Icon name={icon} />
              {label}
              {href === '/cases' && cases.total ? <span className="count">{cases.total}</span> : null}
              {href === '/conversations' && chats.count ? <span className="count">{chats.count}</span> : null}
              {href === '/compliance' && toVerify.count ? <span className="count">{toVerify.count}</span> : null}
            </NavLink>
          ))}
        </nav>
        <div className="who-am-i">
          <span className="avatar" aria-hidden="true">{initials}</span>
          <div className="who">
            <strong>{me.user.name}</strong>
            <span>{ROLE_LABEL[me.user.role]} · {me.user.company ?? me.tenant.name}</span>
          </div>
          <LogoutButton />
        </div>
      </aside>
      <main className="main" id="main">
        {waiting ? (
          <section className="card">
            <h1>Almost there</h1>
            <p className="muted">Your account is approved. {me.tenant.name} still has to add your country and licence number before cases can be shown to you. Ask our team to do this under Lawyers.</p>
          </section>
        ) : children}
      </main>
      {isClient ? <Assistant unread={chats.count} firstName={me.user.name.split(/\s+/)[0] ?? ''} /> : null}
    </div>
  );
}
