import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Landmark, ShieldCheck, ArrowRight, ArrowLeftRight, Target, Receipt, HandCoins, TrendingUp,
  Upload, CalendarCheck, WifiOff, Lock, EyeOff, KeyRound, ArrowUp,
} from 'lucide-react';
import useTilt3D from '../motion/useTilt3D';
import { useDeferred3d } from '../three/useDeferred3d';
import './landing.css';

// Three.js vault (shared with the sign-in page, own chunk): wide screens only, once idle.
const VaultScene = lazy(() => import('../three/VaultScene'));

// Signed-out visitors see the sign-in form on any app address; this one opens sign-up.
const SIGN_UP = '/dashboard?signup=1';
const SIGN_IN = '/dashboard';

const FEATURES = [
  { icon: ArrowLeftRight, title: 'Accounts in any currency', text: 'Bank, cash and card accounts with transfers and fees kept in step, totalled in your own currency.' },
  { icon: Target, title: 'Budgets that warn you', text: 'A monthly limit per category, with a heads-up at 80% and again at 100%.' },
  { icon: Receipt, title: 'Bills and reminders', text: 'Due dates, recurring bills and a calendar, so nothing slips past.' },
  { icon: HandCoins, title: 'Loans, cards and goals', text: 'Loans and IOUs, credit card balances and payoff, and savings goals with a daily target.' },
  { icon: TrendingUp, title: 'Investments', text: 'Shares, unit trusts, gold and fixed deposits, with their value and profit or loss.' },
  { icon: Upload, title: 'Import instead of typing', text: 'Bank statements (OFX, QFX, QIF) and CSV files, or paste a bank SMS to fill in a transaction.' },
  { icon: CalendarCheck, title: 'Close the month', text: 'Check your balances against the bank and review the month before you move on.' },
  { icon: WifiOff, title: 'Works offline', text: 'Install it on your phone or computer. Your records open offline, and new entries wait as drafts to sync.' },
];

const PRIVACY = [
  { icon: ShieldCheck, title: 'Only you can read it', text: 'Your data is stored under your account, and the database only lets your account read it.' },
  { icon: Lock, title: 'Never sold', text: 'Your financial data is not sold or shared with advertisers or data brokers.' },
  { icon: EyeOff, title: 'PIN lock and privacy mode', text: 'Lock the app with a PIN, and hide amounts when someone is looking over your shoulder.' },
  { icon: KeyRound, title: 'Two-factor sign-in and encrypted backups', text: 'Use an authenticator app to sign in, and encrypt backups on your device before saving them.' },
];

// Plain HTML pages in public/ (not app routes), so they need normal links.
const READING = [
  { href: '/articles/monthly-budget/', title: 'How to make a monthly budget you can keep', text: 'Start from what you really spent, with a worked example in rupees.' },
  { href: '/articles/safe-to-spend/', title: 'How much can I safely spend?', text: 'Why your bank balance is not your spending money, and the sum that is.' },
  { href: '/articles/pay-off-debt/', title: 'Which debt should I pay first?', text: 'Highest interest or smallest balance: three debts compared.' },
];

// Flat 3D-styled card: shown on phones, while the WebGL vault loads, and where 3D is off.
function VaultCard() {
  return (
    <div className="login-card3d lp-card" data-tilt>
      <div className="login-card3d-bg"><span className="orb" /><span className="orb is-alt" /><span className="grid" /></div>
      <div className="z1 login-card3d-top"><span>Net worth</span><Landmark size={18} /></div>
      <div className="z3 login-card3d-value">Your money,<br />in one place</div>
      <div className="z2 login-card3d-bars"><i style={{ '--w': '72%' }} /><i style={{ '--w': '46%' }} /><i style={{ '--w': '88%' }} /></div>
      <div className="z1 login-card3d-foot"><span>Accounts · Budgets · Goals</span><ShieldCheck size={15} /></div>
    </div>
  );
}

function FeatureList({ items, className }) {
  return (
    <ul className={className}>
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title}>
          <span className="lp-icon" aria-hidden="true"><Icon size={18} /></span>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  );
}

// Round "back to top" button: shows once the visitor has scrolled down a screen.
function BackToTop({ focusRef }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    // On phones the app's styles make <body> the scroller, not the window, and
    // element scroll events don't bubble: listen in the capture phase for both.
    const onScroll = () => setShown(Math.max(window.scrollY, document.body.scrollTop) > window.innerHeight * 0.8);
    onScroll();
    const opts = { passive: true, capture: true };
    document.addEventListener('scroll', onScroll, opts);
    return () => document.removeEventListener('scroll', onScroll, opts);
  }, []);
  const toTop = () => {
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    document.body.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    focusRef.current?.focus({ preventScroll: true });
  };
  return (
    <button type="button" className={`lp-top${shown ? ' is-shown' : ''}`} onClick={toTop}
      aria-label="Back to top" title="Back to top" tabIndex={shown ? 0 : -1} aria-hidden={!shown}>
      <ArrowUp size={20} aria-hidden="true" />
    </button>
  );
}

export default function Landing() {
  const pageRef = useRef(null);
  const logoRef = useRef(null);
  useTilt3D(pageRef, { max: 12 });
  const show3d = useDeferred3d();
  const card = <VaultCard />;

  return (
    <div className="lp" ref={pageRef}>
      <a href="#lp-main" className="skip-link">Skip to content</a>

      <header className="lp-nav">
        <Link to="/" className="lp-logo" ref={logoRef}><span className="lp-logo-mark" aria-hidden="true"><Landmark size={17} /></span>Vault Manager</Link>
        <nav aria-label="Main" className="lp-nav-links">
          <a href="#features" className="lp-hide-sm">Features</a>
          <a href="#privacy" className="lp-hide-sm">Privacy</a>
          <a href="/guide/" className="lp-hide-sm">Guide</a>
          <Link to={SIGN_IN}>Sign in</Link>
          <Link to={SIGN_UP} className="btn btn-primary lp-btn-sm">Create free account</Link>
        </nav>
      </header>

      <main id="lp-main">
        <section className="lp-hero" aria-labelledby="lp-title">
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">Personal finance, private by design</p>
            <h1 id="lp-title">All your money, in one private vault.</h1>
            <p className="lp-lead">
              Track your accounts, spending, budgets, bills, loans and goals in any currency, on your phone
              or computer, even offline.
            </p>
            <div className="lp-ctas">
              <Link to={SIGN_UP} className="btn btn-primary lp-btn">Create free account <ArrowRight size={17} aria-hidden="true" /></Link>
              <Link to={SIGN_IN} className="btn btn-secondary lp-btn">Sign in</Link>
            </div>
            <p className="lp-note">Not ready for an account? <Link to={SIGN_IN}>Try it as a guest</Link>, with no sign-up, and save your data to an account later.</p>
          </div>
          <div className="lp-hero-visual" aria-hidden="true">
            {show3d ? (
              <Suspense fallback={card}>
                <VaultScene className="lp-vault" fallback={card} />
              </Suspense>
            ) : card}
          </div>
        </section>

        <section className="lp-shots" aria-labelledby="lp-shots-title">
          <h2 id="lp-shots-title" className="lp-visually-hidden">Screens from the app</h2>
          <figure className="lp-shot lp-shot--desk">
            <img className="lp-img-dark" src="/landing/dashboard-desktop.jpg" width="1200" height="750" loading="lazy" decoding="async"
              alt="Dashboard in dark mode: net worth, safe-to-spend, this month's income and spending, and recent activity" />
            <img className="lp-img-light" src="/landing/dashboard-light.jpg" width="1200" height="750" loading="lazy" decoding="async"
              alt="Dashboard in light mode: net worth, safe-to-spend, this month's income and spending, and recent activity" />
            <figcaption>The Dashboard: what you own, what you owe, and what is safe to spend today.</figcaption>
          </figure>
          <figure className="lp-shot lp-shot--phone">
            <img src="/landing/budgets-phone.jpg" width="540" height="919" loading="lazy" decoding="async"
              alt="Budgets on a phone, showing the categories closest to their monthly limit" />
            <figcaption>Budgets on a phone.</figcaption>
          </figure>
        </section>

        <section id="features" className="lp-section" aria-labelledby="lp-features-title">
          <div className="lp-section-head">
            <h2 id="lp-features-title">Everything your money touches</h2>
            <p>One place for the accounts you have, the money you owe and the plans you are saving for.</p>
          </div>
          <FeatureList items={FEATURES} className="lp-grid" />
        </section>

        <section id="privacy" className="lp-section lp-privacy" aria-labelledby="lp-privacy-title">
          <div className="lp-section-head">
            <h2 id="lp-privacy-title">Private by design</h2>
            <p>Money is personal. Vault Manager is built so your records stay yours.</p>
          </div>
          <FeatureList items={PRIVACY} className="lp-grid lp-grid--two" />
          <p className="lp-privacy-link"><Link to="/privacy">Read the privacy policy</Link></p>
        </section>

        <section className="lp-section" aria-labelledby="lp-reading-title">
          <div className="lp-section-head">
            <h2 id="lp-reading-title">Read before you start</h2>
            <p>Practical articles you can use with or without the app.</p>
          </div>
          <ul className="lp-grid lp-grid--two">
            {READING.map(({ href, title, text }) => (
              <li key={href}>
                <h3><a href={href}>{title}</a></h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
          <p className="lp-privacy-link"><a href="/articles/">All articles</a></p>
        </section>

        <section className="lp-final" aria-labelledby="lp-final-title">
          <h2 id="lp-final-title">Start with one account and one budget.</h2>
          <p>A short checklist walks you through the first steps. It takes about two minutes.</p>
          <div className="lp-ctas lp-ctas--center">
            <Link to={SIGN_UP} className="btn btn-primary lp-btn">Create free account <ArrowRight size={17} aria-hidden="true" /></Link>
            <Link to={SIGN_IN} className="btn btn-secondary lp-btn">Sign in</Link>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span>© {new Date().getFullYear()} Vault Manager</span>
        <nav aria-label="Footer" className="lp-footer-links">
          <a href="/about/">About</a>
          <a href="/guide/">Guide</a>
          <a href="/articles/">Articles</a>
          <a href="/contact/">Contact</a>
          <Link to="/privacy">Privacy policy</Link>
          <Link to={SIGN_IN}>Sign in</Link>
        </nav>
      </footer>
      <BackToTop focusRef={logoRef} />
    </div>
  );
}
