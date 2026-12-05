export function parseReceiptText(text) {
  const lines=String(text).split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const totals=lines.filter(line=>/^(?:grand\s+total|total(?:\s+(?:due|amount))?|amount\s+due)\b/i.test(line));
  const amounts=totals.map(line=>line.match(/(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?!\d)/g)?.at(-1)).filter(Boolean);
  const unique=[...new Set(amounts.map(value=>Number(value.replaceAll(',',''))))];
  const iso=String(text).match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  const date=iso && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0,10)===iso ? iso : '';
  return {amount:unique.length===1?unique[0]:'',merchant:lines[0]||'',date};
}
export async function recognizeReceipt(image, onProgress) {
  const {createWorker}=await import('tesseract.js');
  // Engine and English data come from the app itself (vite.tesseract.js), not a CDN,
  // so scanning works offline once the files are cached.
  const dir=new URL(import.meta.env.VITE_TESSERACT_DIR,window.location.href).href;
  const worker=await createWorker('eng',1,{workerPath:dir+'worker.min.js',corePath:dir,langPath:dir,workerBlobURL:false,logger:message=>onProgress?.(message.status, message.progress)});
  try {
    // tesseract.js v7 only returns the block tree when asked: blocks > paragraphs > lines.
    const {data}=await worker.recognize(image,{},{text:true,blocks:true});
    const lines=(data.blocks||[]).flatMap(b=>b.paragraphs||[]).flatMap(p=>p.lines||[])
      .map(l=>({text:String(l.text||'').trim(),conf:l.confidence})).filter(l=>l.text);
    return {...parseReceiptText(data.text),text:data.text,confidence:data.confidence,lines};
  }
  finally {await worker.terminate();}
}
