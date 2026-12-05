# Play data-safety checklist: "Improve with AI" bill reading

For you to fill in the Google Play Console form yourself. Nothing here is submitted for you.

**Important:** Google changes the wording of this form from time to time. Read the current wording on each question before you answer. Treat this file as a guide, not as the final answer.

## What the feature does (facts)

- Scanning a bill (photo or PDF) runs on the phone. Nothing leaves the phone.
- Only if the user taps **Improve with AI** is that one bill (image or PDF) sent. The first time, they must also confirm with **Continue** on a short explainer.
- It goes through our Firebase Cloud Function (region asia-south1, Mumbai) to Anthropic's Claude API, which reads it on Anthropic's own servers.
- The function does not store the image or the text.
- The function keeps one thing: a daily counter per user (max 20 AI scans a day) in Firestore, holding the user id, date and count. No bill data. Each counter has an `expireAt` time two days later; a Firestore TTL policy on `expireAt` in `aiScanUsage` deletes it (you must turn this on once before going live, for `aiScanUsage` and for `aiScanTotals`, the all-users daily total that holds no user data).
- Function logs hold only file type, size, token counts, a shortened hashed id and the outcome. No bill content.
- The result comes back to the phone. The user reviews it before saving.
- It is optional. It never runs on its own.
- Data is sent over HTTPS (encrypted in transit).
- Anthropic's policy: under its API terms, data sent through the API is not used to train its models. It may be kept for a limited time under its own policy (for example safety and abuse checks). Do not tell users "nothing is stored by Anthropic". Policy: https://www.anthropic.com/legal/privacy

## Data types to declare

| Data type in Play form | Why | Collected? | Shared? |
|---|---|---|---|
| Photos and videos > Photos | The bill image, if it is a photo | Yes | See "Shared" below |
| Files and docs > Files and docs | The bill, if it is a PDF | Yes | See "Shared" below |
| Financial info > Other financial info | Amounts, billers and dates on the bill | Yes | See "Shared" below |
| App activity (or similar "usage" type) | The daily AI scan counter tied to the account | Yes | No |

Notes:
- Pick the closest type if Google's list has changed. "Purchase history" is for what the user bought. A bill or receipt can fit there too. Choose the one that matches Google's current description.
- The counter is a number linked to the user's account. It is collected by us. It is not sent to Anthropic.

## Collected vs shared

- **Collected** means data leaves the phone to us or our server. The bill content does reach our function, so mark it as collected.
- **Shared** normally means sent to a third party. Google does not count a transfer to a **service provider** that processes data on our behalf as "sharing". Anthropic reads the bill only to give us the result, so it can be seen as our service provider.
- **Recommended: answer Yes (shared)** for the bill data types. This is the safe, conservative choice.
- Answer **No** only if you read Google's current service-provider wording and are sure it fits.

## Ephemeral processing

- Google treats data that is processed only in memory, briefly, and not kept as "ephemeral", and does not count it as collected.
- Our function fits this (it stores and logs no bill content). But Anthropic may keep the data for a limited time, so it is not clearly ephemeral end to end.
- **Recommended: do not tick "processed ephemerally"** for Photos, Files and docs, or Financial info. Declare them as collected.

## Answers for each question

- Is this data collected, shared, or both? Recommended: **both** (see above).
- Is this data processed ephemerally? Recommended: **No** (see "Ephemeral processing").
- Is data collection required or optional? **Optional.** The user can use the app and scan bills without AI.
- Why is it collected? **App functionality** only. Not for ads, not for analytics, not for personalisation.
- Is data encrypted in transit? **Yes.**
- Can users ask for deletion? Yes. This is already covered by the existing account deletion flow and the web link at /privacy#delete. The daily counter is not removed by in-app deletion, but it holds no bill data and the TTL policy deletes it about two days after the scan.

## What to change in the form (steps)

1. Open Play Console > your app > Policy and programs > App content > Data safety.
2. Read the current wording on each question before answering.
3. Under Photos and videos, tick **Photos**. Mark: collected, optional, app functionality.
4. Under Files and docs, tick **Files and docs**. Mark: collected, optional, app functionality.
5. Under Financial info, tick **Other financial info** (or the closest current option). Mark: collected, optional, app functionality.
6. Under App activity (or the closest option for usage counts), make sure the daily AI counter is covered. Mark: collected, optional, app functionality.
7. Do **not** tick "Data is processed ephemerally" for the bill types (see "Ephemeral processing").
8. For the "shared" question, answer **Yes (shared)** for the bill types unless you are sure the service-provider exception fits.
9. Confirm: **data is encrypted in transit = Yes**.
10. Keep the existing answers for things the app already collects (account, email, transactions). Do not remove them.
11. Check that the privacy policy link still points to the app's privacy page. It has been updated to explain this feature.
12. Save, then submit the form yourself.

## Before you submit

- Re-read Google's current text for "service provider" and "ephemeral". Wording can change.
- If you later turn on logging or storage of bills in the function, this form and the privacy page must change first.
