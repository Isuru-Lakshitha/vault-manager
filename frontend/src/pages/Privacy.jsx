import React, { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ShieldCheck, Lock, Database, Download, Trash2, ArrowLeft, Globe } from 'lucide-react';
import PageWrapper from '../components/PageWrapper';
import { isNativeApp } from '../utils/pwaInstall';

// Public address for deletion requests from people who can't open the app.
// Shown on /privacy#delete, which is the web deletion link given to Google Play.
const CONTACT_EMAIL = 'sandipasana789@gmail.com';

const Privacy = () => {
  const navigate = useNavigate();
  const { hash } = useLocation();

  // Jump to a section when the page is opened with a link like /privacy#delete.
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);

  const sections = [
    {
      icon: Database,
      color: '#4ade80',
      title: '1. Data Ownership & Cloud Isolation',
      body: 'Every account, transaction, budget, loan, goal, bill, investment, and preference you create is partitioned under your unique Firebase Authentication UID. Strict Firestore Security Rules enforce that only your authenticated session can read or modify your financial records, and every account balance change is verified against a linked ledger entry.',
    },
    {
      icon: Lock,
      color: '#818cf8',
      title: '2. No Selling of Your Data, and Ads on the Website Only',
      body: 'Money Manager does not sell, rent, or share your financial data with advertisers, data brokers, or third-party analytics networks. The public guide and articles on our website show one small Google AdSense banner. The app itself (your Dashboard, Transactions and every other screen, on the web and in the Android app) shows no ads and loads no ad code. On the pages with an ad, Google\'s ad code may set cookies and receives your browser\'s details, IP address, the page address (such as /articles/monthly-budget/) and the page you came from. No ad is loaded in a browser tab whose earlier addresses on this site contain extra text, such as a search. We never send your accounts, transactions, balances or any other financial records to Google\'s advertising services. Where the law requires it (for example in the EEA and UK), Google asks for your consent first, and you can change your choice any time with the Privacy and cookie settings link at the bottom of the guide and articles. You can turn off personalised ads at adssettings.google.com, and Google\'s use of this data is explained at policies.google.com/technologies/ads. Optional local backups can be encrypted on your device using PBKDF2 (600,000 iterations) + AES-256-GCM before saving.',
    },
    {
      icon: ShieldCheck,
      color: '#38bdf8',
      title: '3. Self-Hosted Error Telemetry & Local Storage',
      body: 'To help diagnose unexpected application crashes without third-party trackers, error logs (message, stack trace, route, and browser version) are written only to your own private `users/{uid}/error_logs` subcollection (rate-limited and append-only). Feedback you choose to send from Settings → Send feedback (your message, the app version and your phone or browser type) is stored with your account in `users/{uid}/feedback`, is read by the app developer to fix problems, and is deleted when you delete your account. Your browser or phone also keeps a copy of your records so the app opens quickly and works offline, along with drafts, notes, invoices, preferences, PIN lock state and inactivity timers.',
    },
    {
      icon: Download,
      color: '#fbbf24',
      title: '4. Your Right to Export Your Data',
      body: 'You can export your complete financial ledger at any time from Settings → Backup & Data Management as a portable JSON bundle or an AES-256 encrypted archive.',
    },
    {
      icon: Trash2,
      color: '#f87171',
      id: 'delete',
      title: '5. Your Right to Permanent Account Deletion',
      body: 'You can permanently delete your account and all associated cloud documents at any time from Settings → Backup & data management ("Delete My Account & Cloud Data"). This action erases your Firestore collections, subcollections, preferences, and authentication credentials.'
        + (CONTACT_EMAIL ? ` If you can no longer open the app, email ${CONTACT_EMAIL} from the address you signed up with and ask for your account to be deleted. We delete the account and all its data within 30 days and confirm by email.` : ''),
    },
    {
      icon: Globe,
      color: '#a78bfa',
      id: 'third-parties',
      title: '6. Outside Services the App Contacts',
      body: 'Your data is stored with Google Firebase (sign-in, database and receipt images). To show exchange rates and crypto prices the app fetches public prices from frankfurter.dev and coingecko.com; none of your personal or financial data is sent to them. Bill scanning (photos and PDFs) runs on your device. If you tap Improve with AI (the first time, you are also asked to confirm with Continue), that one bill image or PDF is sent through our Firebase Cloud Function (Mumbai, asia-south1) to Anthropic (Claude), which reads it on its own servers. The function does not store the image or the text it reads. It keeps only a daily count of your AI scans, linked to your account, so the limit of 20 a day can work; the count holds no bill details and is deleted automatically after about two days. Its logs record only the file type, size, AI model name, token counts, a shortened pseudonymous id and whether the scan worked. Under Anthropic\'s API terms, it does not use this data to train its models, but it may keep it for a limited time under its own policy (anthropic.com/legal/privacy). The result comes back to your phone for you to check. Improve with AI is optional; nothing is sent unless you choose it. On the public guide and articles only, Google AdSense shows one small ad (see section 2).',
    },
  ];

  return (
    <PageWrapper>
      {/* Leave room for the phone's status bar (Android app, iOS home-screen app). */}
      <div style={{ maxWidth: 780, margin: '0 auto', padding: 'calc(1.5rem + env(safe-area-inset-top, 0px)) 1rem 4rem' }}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.45rem 0.9rem',
            borderRadius: 8,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            fontSize: '0.82rem',
            marginBottom: '1.25rem',
          }}
        >
          <ArrowLeft size={15} /> Back
        </button>

        <div
          style={{
            padding: '1.75rem',
            borderRadius: 18,
            background: 'var(--bg-surface, rgba(15, 23, 42, 0.85))',
            border: '1px solid var(--border-glass, rgba(255,255,255,0.08))',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '0.75rem' }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'rgba(74, 222, 128, 0.14)',
                border: '1px solid rgba(74, 222, 128, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ShieldCheck size={24} color="#4ade80" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Privacy Policy & Data Rights
              </h1>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                Last updated: December 26, 2026 · Hosted on Google Firebase
              </div>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Vault Manager is built on a privacy-first architecture. Your financial records belong exclusively to you.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {sections.map((sec) => {
            const Icon = sec.icon;
            return (
              <div
                key={sec.title}
                id={sec.id}
                style={{
                  padding: '1.25rem 1.4rem',
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', marginBottom: '0.45rem' }}>
                  <Icon size={18} color={sec.color} />
                  <h2 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {sec.title}
                  </h2>
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  {sec.body}
                </p>
              </div>
            );
          })}
        </div>
        {/* Website only: the consent message lives on the pages that show an ad. */}
        {!isNativeApp() && (
          <p style={{ marginTop: '1rem', fontSize: '0.84rem' }}>
            <a href="/guide/#cookies" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-secondary)' }}>Privacy and cookie settings for ads</a>
          </p>
        )}
      </div>
    </PageWrapper>
  );
};

export default Privacy;
