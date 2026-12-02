# Faster Quick Add + Send feedback — short design (2026-12-02)

## Why
Adding a transaction is the most common action, so every tap saved counts.
Play closed-testing testers need an easy way to report problems from inside the app.

## Approaches considered
**Quick Add**
- **Picked:** Android long-press shortcuts ("Add expense" / "Add income"), the same two
  entries in the PWA manifest, and putting the cursor in the amount box when Quick Add opens.
- Focus the amount box only: smallest change, but misses the Play app, where testers are.
- Also remember the last category: dropped, because the app already guesses the category
  from the note, and a remembered category would often be wrong.

**Feedback**
- **Picked:** save to Firestore under the signed-in user. One tap to send; app version and
  platform are added automatically.
- Open an email to sandipasana789@gmail.com: no backend, but depends on the tester's
  email app and they must press send themselves.

## Design
**Quick Add**
1. Small pure helper `quickAddLink.js`: reads a URL (`/dashboard?action=quick-add&type=income`
   or `vaultmanager://quick-add?type=income`) and returns `{ open, type }`. Unit tested.
2. `App.jsx`: the existing `?action=` check uses the helper; adds a `type` to Quick Add.
   On Android, `@capacitor/app` `getLaunchUrl()` (cold start) and `appUrlOpen`
   (app already running) feed the same helper. Waits for sign-in and PIN unlock as today.
3. `QuickAdd.jsx`: new `initialType` prop sets Expense/Income on open; amount box gets focus
   after the sheet opens. Last-used account memory is already there and stays.
4. Android: `res/xml/shortcuts.xml` with two static shortcuts that open MainActivity with
   `vaultmanager://quick-add?type=…`; labels in English, Sinhala and Tamil string resources.
5. PWA manifest: the existing "Quick Add" shortcut becomes "Add expense" + "Add income"
   (Paste SMS, Bills, Analytics shortcuts stay).

**Send feedback**
1. Settings → new "Send feedback" section with a short form: "What happened?" (required,
   up to 2000 characters) and a Send button. Success and error messages via toast.
2. Saved to `users/{uid}/feedback/{autoId}`: `message`, `app_version`, `platform`
   (`android` | `web`), `ua` (browser/phone info, ≤300 chars), `created_at` (server time).
3. `firestore.rules`: one new isolated `match /feedback/{id}` block inside `users/{userId}`
   — owner can create (validated fields and sizes, `created_at == request.time`), read and
   delete; no updates. Emulator test added. **Rules are not deployed.**
4. `feedback` added to the account export/delete list so deleting an account removes it.
   Privacy page gets one line saying feedback is stored with your account.
5. You read feedback in the Firebase console (Firestore → users → {uid} → feedback).

## Non-goals
No screenshots, no admin inbox screen, no email sending, no new packages.

## Checks
`npm test`, `npm run lint`, `npm run build`, `npm run test:browser` (new tests for the
shortcut URL and the feedback form), `npm run i18n:review`, rules emulator test, phone and
desktop widths in a real browser. Not testable here: the Android long-press on a real phone.
