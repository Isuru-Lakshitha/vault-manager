// "Improve with AI" for Scan a bill: sends one bill to the `scanBill` cloud function
// (Firebase callable, region asia-south1) and returns the AiResult it validated, or { error }.
// The Firebase libraries load only when the button is used.
//
// request = { file?: File, previewDataUrl?: string }, or a File, or a data URL string.
// A PDF file is sent as the PDF; anything else is sent as a JPEG of at most 1600 px.
const REGION = 'asia-south1';
const MAX_SIDE = 1600;
const NOT_SET_UP = "AI reading isn't set up yet";
const FAILED = 'AI reading failed. Try again later.';

export function messageFor(err) {
  const code = String(err?.code || '').replace(/^functions\//, '');
  // A function that was never deployed answers not-found, or fails in a way the SDK reports as internal.
  if (code === 'not-found' || code === 'internal') return NOT_SET_UP;
  if (code === 'resource-exhausted') return err?.message || FAILED;
  if (code === 'unauthenticated') return 'Sign in to use AI reading';
  return FAILED;
}

const base64Of = (dataUrl) => dataUrl.slice(dataUrl.indexOf(',') + 1);

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error || new Error('read failed'));
    r.readAsDataURL(blob);
  });
}

// Shrinks an image (File or data URL) so its longest side is at most 1600 px, as a JPEG.
async function toJpegDataUrl(source) {
  const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source;
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    bitmap.close?.();
  }
}

// -> { mime, base64 } for the callable.
export async function prepareScanData(input) {
  const file = typeof input === 'object' && input ? (input.file || (typeof Blob !== 'undefined' && input instanceof Blob ? input : null)) : null;
  const dataUrl = typeof input === 'string' ? input : input?.previewDataUrl;
  if (file && file.type === 'application/pdf') return { mime: 'application/pdf', base64: base64Of(await readAsDataUrl(file)) };
  const jpeg = await toJpegDataUrl(file || dataUrl);
  return { mime: 'image/jpeg', base64: base64Of(jpeg) };
}

async function callScanBill(data) {
  const [{ getFunctions, httpsCallable }, { app }] = await Promise.all([import('firebase/functions'), import('./firebaseApp.js')]);
  const result = await httpsCallable(getFunctions(app, REGION), 'scanBill')(data);
  return result.data;
}

// deps (for tests): { prepare(input) -> { mime, base64 }, call(data) -> AiResult }
export async function requestAiScan(input, deps = {}) {
  const { prepare = prepareScanData, call = callScanBill } = deps;
  try {
    const data = await prepare(input);
    return await call(data);
  } catch (err) {
    return { error: messageFor(err) };
  }
}
