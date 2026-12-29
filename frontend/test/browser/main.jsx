import React, { useState, useEffect, useRef } from 'react';
import PullToRefresh from '../../src/motion/PullToRefresh';
import { initLiquidGlass } from '../../src/motion/liquidGlass';
initLiquidGlass();
import { createRoot } from 'react-dom/client';
import { LazyMotion, domMax } from 'framer-motion';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Accounts from '../../src/pages/Accounts';
import Login from '../../src/pages/Login';
import Landing from '../../src/pages/Landing';
import ShellFixture from './ShellFixture';
import BankSyncModal from '../../src/components/BankSyncModal';
import BillScannerModal from '../../src/components/BillScannerModal';
import Dashboard from '../../src/pages/Dashboard';
import Analytics from '../../src/pages/Analytics';
import Budgets from '../../src/pages/Budgets';
import Goals from '../../src/pages/Goals';
import Bills from '../../src/pages/Bills';
import Loans from '../../src/pages/Loans';
import Investments from '../../src/pages/Investments';
import Recurring from '../../src/pages/Recurring';
import BillsHubTabs from '../../src/components/BillsHubTabs';
import Transactions from '../../src/pages/Transactions';
import CreditCards from '../../src/pages/CreditCards';
import Settings from '../../src/pages/Settings';
import QuickAdd from '../../src/components/QuickAdd';
import InvoiceModal from '../../src/components/InvoiceModal';
import OfflineBanner from '../../src/components/OfflineBanner';
import '../../src/styles/index.css';
import { closeTopBackLayer } from '../../src/utils/backLayers';
import EmailVerification from '../../src/components/EmailVerification';
import PinLock from '../../src/components/PinLock';
import * as appApi from '../../src/utils/api';
import * as appErrorLogger from '../../src/utils/errorLogger';
import * as testDb from './firestore.js';
import { useQuickAddLauncher } from '../../src/utils/useQuickAddLauncher';
// Tests reach the app's own module copies through these. A test that ran
// import('/src/utils/api.js') itself could get a second copy (with its own
// cache) once the dev server has seen a file change, and its data would never
// reach the page.
window.__vmApi = appApi;
window.__vmErrorLogger = appErrorLogger;
window.__vmDb = testDb;
export function Fixture() {
 // Same Quick Add opener as App.jsx: ?action=quick-add&type=income opens it like a home-screen shortcut.
 const {quickAddOpen:quick,quickAddType,openQuickAdd,closeQuickAdd}=useQuickAddLauncher(true);
 const mainRef=useRef(null);
 const refresh=()=>new Promise(r=>{window.__ptrCount=(window.__ptrCount||0)+1;setTimeout(r,600);});
 const [invoices,setInvoices]=useState(false);
 useEffect(()=>{const open=()=>setInvoices(true);window.addEventListener('vm:open-invoices',open);return ()=>window.removeEventListener('vm:open-invoices',open);},[]);
 return <BrowserRouter><Toaster/><OfflineBanner/><header style={{padding:24,display:'flex',flexWrap:'wrap',gap:20}}><strong>Isolated browser test</strong><Link to="/test/browser/dashboard">Dashboard</Link><Link to="/test/browser/accounts">Accounts</Link><Link to="/test/browser/transactions">Transactions</Link><Link to="/test/browser/cards">Cards</Link><Link to="/test/browser/settings">Settings</Link><Link to="/test/browser/analytics">Analytics</Link><Link to="/test/browser/budgets">Budgets</Link><Link to="/test/browser/goals">Goals</Link><Link to="/test/browser/bills">Bills</Link><Link to="/test/browser/loans">Loans</Link><Link to="/test/browser/investments">Investments</Link><Link to="/test/browser/recurring">Recurring</Link><button onClick={()=>openQuickAdd()}>Quick Add</button></header><main ref={mainRef} style={{padding:24}}><PullToRefresh scrollRef={mainRef} onRefresh={refresh}/><Routes><Route path="/test/browser/banksync" element={<BankSyncModal isOpen onClose={()=>{}}/>}/><Route path="/test/browser/scan" element={<BillScannerModal isOpen onClose={()=>{}}/>}/><Route path="/test/browser/shell" element={<ShellFixture/>}/><Route path="/test/browser/login" element={<Login onLogin={()=>{}}/>}/><Route path="/test/browser/landing" element={<Landing/>}/><Route path="/test/browser/verify" element={<EmailVerification user={{email:'new.user@example.com'}} onVerified={()=>{}} onSignOut={()=>{}}/>}/><Route path="/test/browser/pin" element={<PinLock onUnlock={()=>{}} onSignOut={()=>{}}/>}/><Route path="/test/browser/dashboard" element={<Dashboard/>}/><Route path="/test/browser/accounts" element={<Accounts/>}/><Route path="/test/browser/transactions" element={<Transactions/>}/><Route path="/test/browser/cards" element={<CreditCards/>}/><Route path="/test/browser/analytics" element={<Analytics/>}/><Route path="/test/browser/budgets" element={<Budgets/>}/><Route path="/test/browser/goals" element={<Goals/>}/><Route path="/test/browser/bills" element={<BillsHubTabs><Bills/></BillsHubTabs>}/><Route path="/test/browser/loans" element={<Loans/>}/><Route path="/test/browser/investments" element={<Investments/>}/><Route path="/test/browser/recurring" element={<BillsHubTabs><Recurring/></BillsHubTabs>}/><Route path="/test/browser/settings" element={<Settings/>}/><Route path="*" element={<Accounts/>}/></Routes></main><InvoiceModal isOpen={invoices} onClose={()=>setInvoices(false)}/><QuickAdd open={quick} initialType={quickAddType} onClose={closeQuickAdd}/></BrowserRouter>;
}
// Same Back-button handling as src/main.jsx, so the harness can be checked inside the Android app too.
if (window.Capacitor?.isNativePlatform?.()) {
 import('@capacitor/app').then(({App:NativeApp})=>NativeApp.addListener('backButton',({canGoBack})=>{if(closeTopBackLayer())return;const idx=window.history.state?.idx;if(canGoBack||(typeof idx==='number'&&idx>0))window.history.back();else NativeApp.exitApp();}));
}
// Same animation setup as src/main.jsx (components use the light `m` element).
createRoot(document.getElementById('root')).render(<LazyMotion features={domMax}><Fixture/></LazyMotion>);
