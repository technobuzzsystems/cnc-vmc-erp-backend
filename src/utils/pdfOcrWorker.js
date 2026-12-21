/**
 * Isolated OCR worker for scanned / image-based PDFs.
 * Runs in a separate Node process so pdf-to-img (pdfjs-dist v6) never collides
 * with pdf-parse (pdfjs-dist v5) GlobalWorkerOptions in the main API process.
 *
 * Usage: node pdfOcrWorker.js <absolute-path-to-pdf> [maxPages]
 */
const fs = require('fs');

if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function withResolvers() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

(async () => {
  const filePath = process.argv[2];
  const maxPages = Math.max(1, parseInt(process.argv[3] || '3', 10));
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('PDF file path missing');
  }

  const buffer = fs.readFileSync(filePath);
  const { pdf } = await import('pdf-to-img');
  const { createWorker } = require('tesseract.js');

  let worker = null;
  try {
    worker = await createWorker('eng');
    const document = await pdf(buffer, { scale: 2 });
    const chunks = [];
    let pageCount = 0;
    for await (const imageBuffer of document) {
      pageCount += 1;
      const { data } = await worker.recognize(imageBuffer);
      if (data?.text) chunks.push(data.text);
      if (pageCount >= maxPages) break;
    }
    process.stdout.write(JSON.stringify({ ok: true, text: chunks.join('\n') }));
  } finally {
    if (worker) {
      try { await worker.terminate(); } catch (_) {}
    }
  }
})().catch((err) => {
  process.stdout.write(JSON.stringify({ ok: false, error: err?.message || String(err) }));
  process.exit(1);
});
