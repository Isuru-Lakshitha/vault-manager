// Test-only stand-in for src/utils/aiScan.js, selected by vite.browser.config.js.
// A test may set window.__vmAiScan = (request) => Promise<AiResult | { error }>
// to control timing and results; otherwise it answers like the real placeholder.
export async function requestAiScan(request) {
  if (typeof window.__vmAiScan === 'function') return window.__vmAiScan(request);
  return { error: "AI reading isn't set up yet" };
}
