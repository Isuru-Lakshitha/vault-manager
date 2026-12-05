# Play data-safety checklist: "Improve with AI" bill reading

For you to fill in the Google Play Console form yourself. Nothing here is submitted for you.

**Important:** Google changes the wording of this form from time to time. Read the current wording on each question before you answer. Treat this file as a guide, not as the final answer.

## What the feature does (facts)

- Scanning a bill (photo or PDF) runs on the phone. Nothing leaves the phone.
- Only if the user taps **Improve with AI** and then **Continue**, that one bill (image or PDF) is sent.
- It goes through our Firebase Cloud Function (region asia-south1, Mumbai) to Anthropic's Claude API, which reads it.
- The function does not store the image or the text.
- The function keeps one thing: a daily counter per user (max 20 AI scans a day) in Firestore.
- The result comes back to the phone. The user reviews it before saving.
- It is optional. It never runs on its own.
- Data is sent over HTTPS (encrypted in transit).
- Anthropic's policy: data sent through its API is not used to train its models by default. It may be kept briefly for safety and abuse checks. Do not tell users "nothing is stored by Anthropic". Policy: https://www.anthropic.com/legal/privacy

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
- **Shared** normally means sent to a third party. Google does NOT count a transfer to a **service provider** that processes data on our behalf as "sharing". Anthropic reads the bill only to give us the result, so it acts as our service provider.
- Because of that, you can usually answer **No** to "shared" for the bill data, if Google's current wording still has this exception and you agree it fits.
- If you are not sure, answer **Yes (shared)** for these types. That is the safer choice. Check Google's current help text before you decide.

## Answers for each question

- Is this data collected, shared, or both? Collected. Shared only if you choose the safe route above.
- Is this data processed ephemerally? Yes for the bill image and text. We do not keep them after the request ends.
- Is data collection required or optional? **Optional.** The user can use the app and scan bills without AI.
- Why is it collected? **App functionality** only. Not for ads, not for analytics, not for personalisation.
- Is data encrypted in transit? **Yes.**
- Can users ask for deletion? Yes. This is already covered by the existing account deletion flow and the web link at /privacy#delete. The daily counter is deleted with the account.

## What to change in the form (steps)

1. Open Play Console > your app > Policy and programs > App content > Data safety.
2. Read the current wording on each question before answering.
3. Under Photos and videos, tick **Photos**. Mark: collected, optional, app functionality.
4. Under Files and docs, tick **Files and docs**. Mark: collected, optional, app functionality.
5. Under Financial info, tick **Other financial info** (or the closest current option). Mark: collected, optional, app functionality.
6. Under App activity (or the closest option for usage counts), make sure the daily AI counter is covered. Mark: collected, required for the AI feature only, app functionality.
7. For each type, tick **Data is processed ephemerally** where it is offered (bill image and text).
8. For the "shared" question, decide using the section above (service provider = not "shared", or pick "shared" if unsure).
9. Confirm: **data is encrypted in transit = Yes**.
10. Keep the existing answers for things the app already collects (account, email, transactions). Do not remove them.
11. Check that the privacy policy link still points to the app's privacy page. It has been updated to explain this feature.
12. Save, then submit the form yourself.

## Before you submit

- Re-read Google's current text for "service provider" and "ephemeral". Wording can change.
- If you later turn on logging or storage of bills in the function, this form and the privacy page must change first.
