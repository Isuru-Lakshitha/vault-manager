// "Improve with AI" for Scan a bill. Placeholder until the cloud reader is set up:
// it always answers with an error, so the review form is never changed.
// Resolves to { error: string } or a validated AiResult (see billReview.mergeAi).
export async function requestAiScan() {
  return { error: "AI reading isn't set up yet" };
}
