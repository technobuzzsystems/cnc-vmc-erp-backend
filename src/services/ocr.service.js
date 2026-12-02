const { createWorker } = require('tesseract.js');
const path = require('path');

const CACHE_PATH = path.join(__dirname, '../../.tesseract-cache');

async function withWorker(fn, { whitelist = null, psm = '6' } = {}) {
  const worker = await createWorker('eng', 1, {
    logger: () => {},
    cachePath: CACHE_PATH,
  });

  try {
    const params = { tessedit_pageseg_mode: String(psm) };
    if (whitelist) {
      params.tessedit_char_whitelist = whitelist;
    }
    await worker.setParameters(params);
    return await fn(worker);
  } finally {
    await worker.terminate();
  }
}

async function recognize(buffer, { psm = '6', whitelist = null } = {}) {
  return withWorker(async (worker) => {
    const result = await worker.recognize(buffer);
    return result?.data?.text || '';
  }, { psm, whitelist });
}

async function recognizeWithWords(buffer, { psm = '6', whitelist = null } = {}) {
  return withWorker(async (worker) => {
    const result = await worker.recognize(buffer);
    return {
      text: result?.data?.text || '',
      words: (result?.data?.words || []).map((word) => ({
        text: word.text,
        confidence: word.confidence,
        bbox: word.bbox,
      })),
    };
  }, { psm, whitelist });
}

async function recognizeDigitsOnly(buffer, psm = '8') {
  return recognize(buffer, { psm, whitelist: '0123456789' });
}

/**
 * Run OCR with several page-segmentation modes and merge unique text.
 * Expensive — only call when PDF text extraction is insufficient.
 */
async function recognizeMultiPsm(buffer, { psmModes = ['6', '7', '4', '11'] } = {}) {
  const chunks = [];
  for (const psm of psmModes) {
    try {
      const text = await recognize(buffer, { psm });
      if (text?.trim()) {
        chunks.push(text);
      }
    } catch (_error) {
      // Try next OCR mode.
    }
  }
  return chunks.join('\n');
}

module.exports = {
  recognize,
  recognizeWithWords,
  recognizeDigitsOnly,
  recognizeMultiPsm,
};
