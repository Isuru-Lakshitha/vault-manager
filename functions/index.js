// Cloud Functions entry. Deploy is done by the owner (see the Scan a bill spec, section 6).
const { onCall } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');
const { handleScanBill } = require('./scanBill');

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
// Change with: claude-sonnet-5-5 or claude-haiku-5-5 (no code change needed).
const SCAN_MODEL = defineString('SCAN_MODEL', { default: 'claude-opus-5-5' });

// Loaded on first call so tests and deploy analysis don't need credentials.
let real;
function realDeps() {
  if (!real) {
    const admin = require('firebase-admin');
    const Anthropic = require('@anthropic-ai/sdk');
    if (!admin.apps.length) admin.initializeApp();
    real = { db: admin.firestore(), Anthropic };
  }
  return {
    anthropic: new real.Anthropic({ apiKey: ANTHROPIC_API_KEY.value() }),
    db: real.db,
    model: SCAN_MODEL.value(),
    now: () => new Date(),
  };
}

exports.scanBill = onCall(
  { region: 'asia-south1', secrets: [ANTHROPIC_API_KEY], memory: '512MiB', timeoutSeconds: 60, maxInstances: 5 },
  (request) => handleScanBill(request, realDeps()),
);
