# Quick Add shortcuts + Send feedback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open Quick Add straight to Expense/Income from long-press shortcuts with the amount box focused, and let testers send feedback from Settings into Firestore.

**Architecture:** One pure URL helper feeds both the web `?action=` check and the Android deep link. Feedback is a small service + Settings panel writing to `users/{uid}/feedback`, guarded by a new isolated rule block.

**Tech Stack:** React 19, Vite PWA manifest, Capacitor 8 (`@capacitor/app`, already installed), Firestore, `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-quick-add-and-feedback-design.md`

## Global Constraints
- No new packages. Rules are not deployed.
- All new UI text in `src/i18n/messages.js` for `en`, `si`, `ta` (i18n test checks every key).
- Feedback message: required, trimmed, 1–2000 chars. Fields only: `message`, `app_version` (≤40), `platform` (`android`|`web`), `ua` (≤300), `created_at` (== request.time).
- `firestore.rules`: change only by adding `match /feedback/{id}` inside `match /users/{userId}` plus a `validFeedback` function.

## Review Focus
- Shortcut URL with unknown/missing `type` → opens Quick Add on Expense (helper test).
- Whitespace-only feedback → Send disabled, nothing written (browser test).
- Feedback over 2000 chars → textarea `maxLength` stops it; rule rejects 2001 (emulator test).
- Deep link arriving before sign-in / PIN unlock → held until unlocked (pending state in App.jsx).
- Quick Add reopened after a shortcut → normal FAB open starts on Expense again (initialType reset).

---

### Task 1: Quick Add link helper + wiring
**Files:** Create `src/utils/quickAddLink.js`, `test/quickAddLink.test.js`. Modify `src/App.jsx` (~308–316), `src/components/QuickAdd.jsx`, `test/browser/main.jsx`, new `test/browser/quick-add-shortcut.spec.js`.

**Produces:** `parseQuickAddLink(url: string) -> { open: boolean, type: 'Expense'|'Income' }` — accepts `?action=quick-add|paste-sms`, `?add=1`, and `vaultmanager://quick-add`; `type=income` (any case) → Income, else Expense; bad URL → `{open:false,type:'Expense'}`. QuickAdd prop `initialType` (default `'Expense'`).

- [ ] Tests: `/dashboard?action=quick-add` → open Expense; `?action=quick-add&type=income` → Income; `?type=INCOME&add=1` → Income; `vaultmanager://quick-add?type=income` → Income; `/dashboard` → not open; `type=transfer` → Expense; `'::bad'` → not open.
- [ ] Implement helper; run `npm test` → pass.
- [ ] App.jsx: state `quickAddType`; URL check uses helper; on native, `App.getLaunchUrl()` + `appUrlOpen` listener set a pending link, applied once `isAuthenticated && !pinLocked`. FAB/keyboard opens reset type to Expense.
- [ ] QuickAdd: on open set `form.type = initialType`; focus amount input after open (ref forwarded via CurrencyInput `...props`, `setTimeout` ~250 ms for the sheet animation).
- [ ] Harness: Fixture reads `?action=` via helper on mount. Browser test: visit `/test/browser/accounts?action=quick-add&type=income` → dialog open, Income selected, amount focused.

### Task 2: Android + PWA shortcuts
**Files:** Create `android/app/src/main/res/xml/shortcuts.xml`, `res/values-si/strings.xml`, `res/values-ta/strings.xml`; modify `res/values/strings.xml`, `AndroidManifest.xml` (meta-data `android.app.shortcuts` on MainActivity), `vite.config.js` shortcuts.
- [ ] Two static shortcuts (`add_expense`, `add_income`), intent `android.intent.action.VIEW`, data `vaultmanager://quick-add?type=expense|income`, targetPackage `app.vaultmanager.isuru`, targetClass `app.vaultmanager.isuru.MainActivity`, icon `@mipmap/ic_launcher`.
- [ ] PWA: replace "Quick Add Expense" with "Add expense" (`/dashboard?action=quick-add&type=expense`) and "Add income" (`…&type=income`).
- [ ] Verify: `npm run build` and the built manifest contains both; `./gradlew assembleDebug` (JAVA_HOME temurin-21) builds.

### Task 3: Send feedback
**Files:** Create `src/utils/feedbackService.js`, `src/components/FeedbackPanel.jsx`, `test/feedback.test.js`, `test/browser/feedback.spec.js`. Modify `src/pages/Settings.jsx` (new disclosure before ABOUT), `src/utils/accountService.js` (`USER_SUBCOLLECTIONS` += `'feedback'`), `src/pages/Privacy.jsx` (one line), `firestore.rules`, `test/rules.emulator.mjs`, `src/i18n/messages.js`.

**Produces:** `buildFeedback(message, {appVersion, platform, ua}) -> payload` (pure, trims, truncates ua to 300, throws on empty/>2000); `sendFeedback(message) -> Promise<void>` (addDoc with `serverTimestamp()` as `created_at`, throws if signed out).
- [ ] Unit tests for `buildFeedback`: trims; empty → throws; 2001 chars → throws; long ua cut to 300; platform passed through.
- [ ] Emulator tests: alice creates valid feedback in own path; denied for bob's path, extra field, 2001-char message, update.
- [ ] Panel: textarea (label "What happened?", maxLength 2000, char count), Send button disabled while empty/sending; success toast clears the box.
- [ ] Browser test: open Settings → Send feedback → type → Send → toast shown and `window.__vmApi`-side stub record exists under `users/<uid>/feedback/`.

### Task 4: Verify and commit
- [ ] `npm test`, `npm run lint`, `npm run build`, `npm run test:browser`, `npm run i18n:review`, rules emulator test.
- [ ] Phone and desktop widths in a real browser.
- [ ] code-reviewer + test-runner subagents; fix findings; commit.
