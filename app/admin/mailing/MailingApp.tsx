'use client';

import { useState } from 'react';
import InboxTab from './InboxTab';
import ComposeTab, { type Draft } from './ComposeTab';
import SentTab from './SentTab';
import ContactsTab from './ContactsTab';
import CampaignsTab from './CampaignsTab';

const TABS = ['Inbox', 'Compose', 'Sent', 'Contacts', 'Campaigns'] as const;
type Tab = (typeof TABS)[number];

export default function MailingApp({ localMode, fromAddress }: { localMode: boolean; fromAddress: string }) {
  const [tab, setTab] = useState<Tab>('Inbox');
  const [draft, setDraft] = useState<Draft>({ to: '', subject: '', body: '' });

  function reply(d: Draft) {
    setDraft(d);
    setTab('Compose');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Mailing</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sending as <span className="font-medium text-slate-700">{fromAddress || 'MAIL_FROM not set'}</span>
          </p>
        </div>
        {localMode && (
          <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
            Local test mode: nothing is really sent. Real sending starts once AWS SES is connected.
          </p>
        )}
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Inbox' && <InboxTab localMode={localMode} onReply={reply} />}
      {tab === 'Compose' && <ComposeTab draft={draft} onChange={setDraft} onSent={() => setTab('Sent')} />}
      {tab === 'Sent' && <SentTab localMode={localMode} />}
      {tab === 'Contacts' && <ContactsTab />}
      {tab === 'Campaigns' && <CampaignsTab />}
    </div>
  );
}
