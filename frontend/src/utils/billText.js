// Gets text lines out of a bill file (PDF or photo) on the device.
// Output feeds parseBill() in billParser.js. Browser-only parts (canvas, pdf.js,
// tesseract) are loaded lazily so none of them land in the entry chunk.
import { recognizeReceipt } from './receiptOcr.js';

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_PAGES = 3;
const MIN_PAGE_CHARS = 20;
const OCR_MAX_SIDE = 2000;
const PREVIEW_MAX_SIDE = 900;
const MAX_PREVIEW_CHARS = 700000;
// A small file can decode to a huge bitmap; refuse above this many pixels.
const MAX_IMAGE_PIXELS = 40 * 1000 * 1000;
// Scanned PDF pages are drawn at 2x, but never with a side bigger than this.
const PDF_RENDER_MAX_SIDE = 4000;

const BAD_TYPE = 'Choose a JPG, PNG or PDF';
const HEIC_MSG = "This photo format can't be opened here. Choose JPG or PNG, or set your camera to 'Most compatible'.";
const TOO_DETAILED = 'Image is too detailed. Crop to the bill and retry.';

const isPdf = (f) => f?.type === 'application/pdf' || /\.pdf$/i.test(f?.name || '');
const isHeic = (f) => /^image\/hei[cf]$/i.test(f?.type || '') || /\.hei[cf]$/i.test(f?.name || '');
const isImage = (f) => /^image\//i.test(f?.type || '') || /\.(jpe?g|png|webp|hei[cf])$/i.test(f?.name || '');

// Pure. Returns an error message, or '' when the file may be read.
export function checkBillFile(file) {
  if (!file) return BAD_TYPE;
  const size = Number(file.size) || 0;
  if (isPdf(file)) return size > MAX_PDF_BYTES ? 'This PDF is larger than 10 MB. Choose a smaller file.' : '';
  if (isImage(file)) return size > MAX_IMAGE_BYTES ? 'This photo is larger than 25 MB. Choose a smaller one.' : '';
  return BAD_TYPE;
}

// Pure. pdf.js text items -> one string per visual line, top to bottom,
// items on a line sorted left to right. Items within 2 units of y share a line.
export function linesFromPdfItems(items) {
  const rows = [];
  const sorted = (items || [])
    .filter((it) => it && typeof it.str === 'string' && it.str.trim() && Array.isArray(it.transform))
    .map((it) => ({ str: it.str.trim(), x: it.transform[4], y: it.transform[5] }))
    .sort((a, b) => b.y - a.y);
  for (const it of sorted) {
    const row = rows.find((r) => Math.abs(r.y - it.y) <= 2);
    if (row) row.items.push(it);
    else rows.push({ y: it.y, items: [it] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.x - b.x).map((i) => i.str).join(' '));
}

// ---- browser-only helpers ----

function scaleTo(w, h, maxSide) {
  const k = Math.min(1, maxSide / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Grayscale + simple contrast stretch (1% tails clipped), in place.
function enhance(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = g;
    hist[g]++;
  }
  const total = d.length / 4;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && (acc += hist[lo]) < total * 0.01) lo++;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) < total * 0.01) hi--;
  if (hi - lo >= 20) {
    const k = 255 / (hi - lo);
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, (d[i] - lo) * k));
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// Copy of a canvas/bitmap/img scaled so the long side is <= maxSide, white background.
function scaledCanvas(source, sw, sh, maxSide) {
  const [w, h] = scaleTo(sw, sh, maxSide);
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return c;
}

// 900 px JPEG data URL, same size rule as the old receipt modal.
function previewOf(source, sw, sh) {
  const c = scaledCanvas(source, sw, sh, PREVIEW_MAX_SIDE);
  let url = c.toDataURL('image/jpeg', 0.72);
  if (url.length > MAX_PREVIEW_CHARS) url = c.toDataURL('image/jpeg', 0.4);
  if (url.length > MAX_PREVIEW_CHARS) throw new Error(TOO_DETAILED);
  return url;
}

async function decodeImage(file) {
  const fail = () => new Error(isHeic(file) ? HEIC_MSG : BAD_TYPE);
  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(file);
      return { source: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close?.() };
    }
  } catch { /* fall back to <img> */ }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) throw fail();
    return { source: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw fail();
  }
}

export async function readImage(file) {
  const dec = await decodeImage(file);
  try {
    if (dec.w * dec.h > MAX_IMAGE_PIXELS) throw new Error(TOO_DETAILED);
    const previewDataUrl = previewOf(dec.source, dec.w, dec.h);
    const ocrCanvas = enhance(scaledCanvas(dec.source, dec.w, dec.h, OCR_MAX_SIDE));
    const { lines } = await recognizeReceipt(ocrCanvas);
    return { lines, source: 'ocr', previewDataUrl };
  } finally {
    dec.done();
  }
}

export async function readPdf(file) {
  // Both imports stay inside this function: pdf.js and its worker are lazy chunks.
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const data = new Uint8Array(await file.arrayBuffer());
  // pdfjs-dist v6: cleanup lives on the loading task (PDFDocumentProxy has no destroy()).
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    task.destroy().catch(() => {});
    if (e?.name === 'PasswordException') throw new Error('This PDF is password protected. Open it, save a copy without a password and retry.');
    throw new Error('This PDF could not be opened. Choose another file.');
  }
  try {
    const lines = [];
    let usedOcr = false;
    let previewDataUrl = '';
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const textLines = linesFromPdfItems(content.items).map((text) => ({ text, conf: 100 }));
      const scanned = textLines.reduce((sum, l) => sum + l.text.length, 0) < MIN_PAGE_CHARS;
      if (scanned || n === 1) {
        const vp1 = page.getViewport({ scale: 1 });
        const side = Math.max(vp1.width, vp1.height);
        const vp = page.getViewport({ scale: scanned ? Math.min(2, PDF_RENDER_MAX_SIDE / side) : PREVIEW_MAX_SIDE / side });
        const canvas = canvasOf(Math.ceil(vp.width), Math.ceil(vp.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (n === 1) previewDataUrl = previewOf(canvas, canvas.width, canvas.height);
        if (scanned) {
          const res = await recognizeReceipt(enhance(scaledCanvas(canvas, canvas.width, canvas.height, OCR_MAX_SIDE)));
          lines.push(...res.lines);
          usedOcr = true;
          page.cleanup();
          continue;
        }
      }
      lines.push(...textLines);
      page.cleanup();
    }
    return { lines, source: usedOcr ? 'ocr' : 'pdf', previewDataUrl };
  } finally {
    await task.destroy().catch(() => {});
  }
}

export async function readBillFile(file) {
  const problem = checkBillFile(file);
  if (problem) throw new Error(problem);
  return isPdf(file) ? readPdf(file) : readImage(file);
}
