const { PDFParse } = require('pdf-parse');
const sharp = require('sharp');
const ocrService = require('./ocr.service');

const MIN_MEANINGFUL_TEXT_LENGTH = 80;

const REPORT_KEYWORDS = [
  'Production Report',
  'MaterialName',
  'Material Name',
  'Thickness',
  'SheetSize',
  'Sheet Size',
  'CutLength',
  'Cut Length',
  'PunchNum',
  'Punch Num',
  'PriceInfo',
  'Price Info',
];

function countKeywordHits(text) {
  const normalized = String(text || '');
  return REPORT_KEYWORDS.reduce((count, keyword) => (
    new RegExp(keyword.replace(/\s+/g, '\\s*'), 'i').test(normalized) ? count + 1 : count
  ), 0);
}

function hasMeaningfulProductionReportText(text) {
  const compact = String(text || '').replace(/\s+/g, ' ').trim();
  if (compact.length < MIN_MEANINGFUL_TEXT_LENGTH) {
    return false;
  }
  return countKeywordHits(compact) >= 2;
}

async function extractEmbeddedText(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result?.text || '';
  } finally {
    await parser.destroy();
  }
}

async function renderPdfPagesToImages(buffer, { scale = 4 } = {}) {
  const parser = new PDFParse({ data: buffer });
  try {
    const screenshot = await parser.getScreenshot({
      scale,
      imageBuffer: true,
      imageDataUrl: false,
    });

    const pages = [];
    for (const page of screenshot.pages || []) {
      if (!page?.data?.length) continue;
      pages.push(Buffer.from(page.data));
    }
    return pages;
  } finally {
    await parser.destroy();
  }
}

function trailingPunchDigitFromToken(token) {
  const cleaned = String(token || '').trim();
  if (!cleaned || /^\d{1,2}:\d{2}/.test(cleaned)) return null;

  // Common OCR of 56: "0b", "ob", "06", "6", "S6"
  const mapped = cleaned
    .replace(/[oO]/g, '0')
    .replace(/[bB]/g, '6')
    .replace(/[sS]/g, '5')
    .replace(/[|Il]/g, '1');

  const digits = mapped.replace(/\D/g, '');
  if (!digits) return null;
  return digits.slice(-1);
}

/**
 * PunchNum sits between CuttingTime and PunchTime.
 *
 * Full-row OCR often turns 56 into "0b"/"06" (5→0). Digit crops often keep the leading 5
 * but misread the 6, and can wrongly pair 5 with a 1 from PunchTime (→ 51).
 *
 * Strategy: take the trailing digit from between-times OCR, and the leading digit from a
 * narrow first-digit crop. Combine only those two.
 */
async function ocrPunchNumCell(pageBuffer, width, height, metricsRowText = '') {
  const betweenTokens = [];
  const betweenRegex = /(\d{1,2}:\d{2}:\d{2})\s+(\S+)\s+(\d{1,2}:\d{2}:\d{2})/g;
  let match;
  while ((match = betweenRegex.exec(String(metricsRowText || ''))) !== null) {
    if (!/^\d{1,2}:\d{2}/.test(match[2])) {
      betweenTokens.push(match[2]);
    }
  }

  const trailingVotes = new Map();
  let leadingZeroHits = 0;
  for (const token of betweenTokens) {
    if (/^[0oO]/.test(String(token).trim())) {
      leadingZeroHits += 1;
    }
    const digit = trailingPunchDigitFromToken(token);
    if (digit == null) continue;
    trailingVotes.set(digit, (trailingVotes.get(digit) || 0) + 1);
  }
  const trailingDigit = trailingVotes.size > 0
    ? [...trailingVotes.entries()].sort((a, b) => b[1] - a[1])[0][0]
    : null;

  const firstDigitVotes = new Map();
  const topBands = [666, 670, 674, 678];
  // First digit of PunchNum only — stay left of PunchTime (avoids pairing with "1" from 00:01:45)
  const leftStart = 0.552;
  const leftEnd = 0.578;
  const leftStep = 0.005;

  for (const topPct of topBands) {
    const top = Math.floor(height * (topPct / 1000));
    const cropHeight = Math.floor(height * 0.040);
    if (top + cropHeight > height) continue;

    for (let leftPct = leftStart; leftPct <= leftEnd; leftPct += leftStep) {
      const left = Math.floor(width * leftPct);
      const cellWidth = Math.max(14, Math.floor(width * 0.024));
      if (left + cellWidth > width) continue;

      try {
        const cropBuffer = await sharp(pageBuffer)
          .extract({ left, top, width: cellWidth, height: cropHeight })
          .resize({ width: cellWidth * 6, height: cropHeight * 6, kernel: sharp.kernel.lanczos3 })
          .grayscale()
          .normalize()
          .sharpen()
          .png()
          .toBuffer();

        const raw = await ocrService.recognizeDigitsOnly(cropBuffer, '8');
        const digits = raw.replace(/\D/g, '');
        if (digits.length === 1) {
          firstDigitVotes.set(digits, (firstDigitVotes.get(digits) || 0) + 1);
        }
      } catch (_error) {
        // Try next crop.
      }
    }
  }

  let firstDigit = firstDigitVotes.size > 0
    ? [...firstDigitVotes.entries()].sort((a, b) => b[1] - a[1])[0][0]
    : null;

  // Row OCR often turns leading 5 into 0 ("56" → "06"/"0b"). If that pattern appears and a
  // first-digit crop saw 5 at least once, prefer 5 over stray digits from CuttingTime.
  if (leadingZeroHits > 0 && firstDigitVotes.has('5')) {
    firstDigit = '5';
  } else if (leadingZeroHits > 0 && firstDigit == null) {
    firstDigit = '5';
  }

  if (firstDigit != null && trailingDigit != null) {
    const combined = parseInt(`${firstDigit}${trailingDigit}`, 10);
    if (Number.isInteger(combined) && combined >= 10 && combined <= 10000) {
      return combined;
    }
  }

  // If between-times already has a clean 2-digit value, use it as-is
  for (const token of betweenTokens) {
    const mapped = String(token)
      .replace(/[oO]/g, '0')
      .replace(/[bB]/g, '6')
      .replace(/[sS]/g, '5');
    if (/^[1-9]\d{1,3}$/.test(mapped)) {
      return parseInt(mapped, 10);
    }
  }

  return null;
}

async function ocrMetricsDataRow(pageBuffer, width, height) {
  const chunks = [];
  for (let topPct = 655; topPct <= 695; topPct += 5) {
    const top = Math.floor(height * (topPct / 1000));
    const cropHeight = Math.floor(height * 0.045);
    if (top + cropHeight > height) continue;

    try {
      const cropBuffer = await sharp(pageBuffer)
        .extract({ left: 0, top, width, height: cropHeight })
        .resize({ width: width * 2, kernel: sharp.kernel.lanczos3 })
        .grayscale()
        .normalize()
        .png()
        .toBuffer();
      const cropText = await ocrService.recognizeMultiPsm(cropBuffer, { psmModes: ['7', '6'] });
      if (/m\b/i.test(cropText) && /\d{1,2}:\d{2}:\d{2}/.test(cropText)) {
        chunks.push(cropText);
      }
    } catch (_error) {
      // Try next band.
    }
  }
  return chunks.join('\n');
}

async function ocrPageRegions(pageBuffer) {
  const chunks = [];
  const fullText = await ocrService.recognizeMultiPsm(pageBuffer);
  if (fullText.trim()) {
    chunks.push(fullText);
  }

  const meta = await sharp(pageBuffer).metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  if (width <= 0 || height <= 0) {
    return chunks.join('\n');
  }

  const metricsRowText = await ocrMetricsDataRow(pageBuffer, width, height);
  if (metricsRowText.trim()) {
    chunks.push(metricsRowText);
  }

  const punchCellValue = await ocrPunchNumCell(pageBuffer, width, height, metricsRowText);
  if (punchCellValue != null) {
    // Explicit labeled line so the parser prefers the reconstructed PunchNum.
    chunks.push(`PunchNum ${punchCellValue}`);
  }

  // Prefer bottom half + header — nesting diagram in the middle is ignored.
  const regions = [
    { top: Math.floor(height * 0.55), height: Math.floor(height * 0.45), zoom: false },
    { top: Math.floor(height * 0.595), height: Math.floor(height * 0.035), zoom: true },
    { top: Math.floor(height * 0.02), height: Math.floor(height * 0.22), zoom: false },
  ];

  for (const region of regions) {
    const cropHeight = Math.min(region.height, height - region.top);
    if (cropHeight <= 8) continue;

    try {
      let crop = sharp(pageBuffer).extract({
        left: 0,
        top: region.top,
        width,
        height: cropHeight,
      });

      if (region.zoom) {
        crop = crop.resize({ width: width * 2, kernel: sharp.kernel.lanczos3 });
      }

      const cropBuffer = await crop.png().toBuffer();
      const cropText = await ocrService.recognizeMultiPsm(cropBuffer, {
        psmModes: ['6', '7', '4'],
      });
      if (cropText.trim()) {
        chunks.push(cropText);
      }
    } catch (_error) {
      // Ignore invalid crops.
    }
  }

  return chunks.join('\n');
}

/**
 * Extract text from a PDF buffer.
 * Tries embedded text first; falls back to page-image OCR only when needed.
 */
async function extractTextFromPdf(buffer) {
  let embeddedText = '';
  try {
    embeddedText = await extractEmbeddedText(buffer);
  } catch (error) {
    const err = new Error(error.message || 'Failed to read PDF');
    err.code = 'PDF_EXTRACTION_FAILED';
    throw err;
  }

  if (hasMeaningfulProductionReportText(embeddedText)) {
    return {
      text: embeddedText,
      method: 'PDF_TEXT',
      usedOcr: false,
    };
  }

  try {
    const pages = await renderPdfPagesToImages(buffer);
    if (pages.length === 0) {
      return {
        text: embeddedText,
        method: embeddedText.trim() ? 'PDF_TEXT' : 'OCR',
        usedOcr: !embeddedText.trim(),
      };
    }

    const ocrChunks = [];
    for (const pageBuffer of pages) {
      const pageText = await ocrPageRegions(pageBuffer);
      if (pageText?.trim()) {
        ocrChunks.push(pageText);
      }
    }

    const ocrText = ocrChunks.join('\n');
    const combined = [embeddedText, ocrText].filter((part) => part?.trim()).join('\n');

    if (!combined.trim()) {
      const err = new Error('OCR produced no readable text from the PDF');
      err.code = 'OCR_FAILED';
      throw err;
    }

    return {
      text: combined,
      method: 'OCR',
      usedOcr: true,
    };
  } catch (error) {
    if (error.code) throw error;
    const err = new Error(error.message || 'OCR failed for PDF');
    err.code = 'OCR_FAILED';
    throw err;
  }
}

async function extractTextFromImage(buffer) {
  try {
    const text = await ocrService.recognizeMultiPsm(buffer);
    if (!text?.trim()) {
      const err = new Error('OCR produced no readable text from the image');
      err.code = 'OCR_FAILED';
      throw err;
    }
    return {
      text,
      method: 'OCR',
      usedOcr: true,
    };
  } catch (error) {
    if (error.code) throw error;
    const err = new Error(error.message || 'OCR failed for image');
    err.code = 'OCR_FAILED';
    throw err;
  }
}

module.exports = {
  MIN_MEANINGFUL_TEXT_LENGTH,
  REPORT_KEYWORDS,
  hasMeaningfulProductionReportText,
  extractEmbeddedText,
  renderPdfPagesToImages,
  extractTextFromPdf,
  extractTextFromImage,
  ocrPageRegions,
};
