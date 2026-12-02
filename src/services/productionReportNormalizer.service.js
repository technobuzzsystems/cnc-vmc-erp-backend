/**
 * Normalize OCR/extracted Production Report values.
 * Extraction-only: never recalculate business totals.
 */

function cleanText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function normalizeOcrText(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[|«»]/g, ' ')
    .replace(/[×]/g, 'x')
    .replace(/(\d),(\d{3})/g, '$1$2')
    // OCR often splits decimals: "2450. 125" → "2450.125"
    .replace(/(\d+)\.\s+(\d+)/g, '$1.$2')
    .replace(/(\d)\s+m\b/gi, '$1m')
    .replace(/(\d)rn\b/gi, '$1m')
    .replace(/Sheet\s+Size/gi, 'SheetSize')
    .replace(/Cut\s+Length/gi, 'CutLength')
    .replace(/Cut\s*[lI1]en[^\d\n]*?(?=\d)/gi, 'CutLength ')
    .replace(/Cutting\s+Size/gi, 'CuttingSize')
    .replace(/Book\s*Size/gi, 'CuttingSize')
    .replace(/Material\s+Name/gi, 'MaterialName')
    .replace(/Punch\s+Num(?!ber)/gi, 'PunchNum')
    .replace(/Num\s+Of\s+Sheet/gi, 'NumOfSheet')
    .replace(/No\s+of\s+Brds?/gi, 'NoOfBrds')
    .replace(/Nested\s*Weight/gi, 'NestedWeight')
    .replace(/Punch\s+Time/gi, 'PunchTime')
    .replace(/Cutting\s+Time/gi, 'CuttingTime')
    .replace(/Total\s+Time/gi, 'TotalTime')
    .replace(/Scrap\s*Rate/gi, 'ScrapRate')
    .replace(/Build\s*Time/gi, 'BuildTime')
    .replace(/Trade\s*Name/gi, 'TradeName')
    .replace(/Job\s*Num/gi, 'JobNum')
    .replace(/Job\s*No(?!m)/gi, 'JobNo')
    .replace(/Client\s*Name/gi, 'ClientName')
    .replace(/Plate\s*Name/gi, 'PlateName')
    .replace(/Plate\s*Num/gi, 'PlateNum')
    .replace(/Waste\s*Weight/gi, 'WasteWeight')
    .replace(/Price\s*Info/gi, 'PriceInfo')
    .replace(/Sheet\s*Price/gi, 'SheetPrice')
    .replace(/Cutting\s*Price/gi, 'CuttingPrice')
    .replace(/Working\s*Price/gi, 'WorkingPrice')
    .replace(/Punch\s*Price/gi, 'PunchPrice');
}

/**
 * Fix common OCR digit mistakes ONLY for known-numeric tokens.
 * Never apply this to material names or free text.
 */
function isTimeToken(token) {
  return /^\d{1,2}:\d{2}(:\d{2})?$/.test(String(token || '').trim());
}

function normalizeNumericOcrToken(token) {
  const cleaned = String(token || '').trim();
  if (!cleaned) return null;

  // Never treat clock times as numeric field values (e.g. 00:01:45 → 145)
  if (cleaned.includes(':') || isTimeToken(cleaned)) {
    return null;
  }

  // Already a clean number
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    return cleaned;
  }

  // Mixed alphanumerics like "4O" / "0b" — map OCR lookalikes only where digits expected
  const charMap = {
    o: '0', O: '0',
    l: '1', I: '1', i: '1', '|': '1',
    S: '5', s: '5',
    b: '6', // lowercase b often OCR for 6
    B: '8',
    Z: '2', z: '2',
  };

  let converted = '';
  for (const ch of cleaned) {
    if (/\d/.test(ch) || ch === '.' || ch === '-') {
      converted += ch;
    } else if (charMap[ch]) {
      converted += charMap[ch];
    } else if (/[a-zA-Z]/.test(ch)) {
      // Unknown letter in a numeric field — skip blindly converting entire strings
      return null;
    }
  }

  if (!converted || !/^-?\d+(?:\.\d+)?$/.test(converted)) {
    return null;
  }
  return converted;
}

function parseNumber(value, { allowZero = true, decimals = null } = {}) {
  if (value === null || value === undefined || value === '') return null;

  let raw = String(value).trim();
  raw = raw.replace(/,/g, '');

  // Strip common units for numeric fields
  raw = raw.replace(/\s*(mm|m|kg|g|%|pcs|pc)\s*$/i, '').trim();

  const ocrFixed = normalizeNumericOcrToken(raw) ?? ( /^-?\d+(?:\.\d+)?$/.test(raw) ? raw : null);
  if (ocrFixed == null) return null;

  const numeric = Number(ocrFixed);
  if (!Number.isFinite(numeric)) return null;
  if (!allowZero && numeric === 0) return 0; // keep zero when printed

  if (decimals != null) {
    return Number(numeric.toFixed(decimals));
  }
  return numeric;
}

function parseInteger(value) {
  const numeric = parseNumber(value, { allowZero: true });
  if (numeric == null) return null;
  return Math.round(numeric);
}

function parseDimensionPair(value) {
  if (value == null) return null;
  const text = String(value);
  const match = text.match(/(\d+(?:\.\d+)?)\s*[xX*×]\s*(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const length = parseNumber(match[1]);
  const width = parseNumber(match[2]);
  if (length == null || width == null) return null;
  return { length, width };
}

function parseTimeToken(value) {
  const text = cleanText(value);
  if (!text) return null;
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(text)) {
    return text.length === 5 ? `${text}:00` : text;
  }
  return null;
}

function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/**
 * CypCut prints dates as DD-MM-YYYY HH:mm:ss. Native Date() treats that as Invalid Date.
 */
function parseReportDate(value) {
  const text = cleanText(value);
  if (!text) return null;

  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const iso = new Date(text);
    return isValidDate(iso) ? iso : null;
  }

  const isoLike = text.match(
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (isoLike) {
    const date = new Date(
      Number(isoLike[1]),
      Number(isoLike[2]) - 1,
      Number(isoLike[3]),
      Number(isoLike[4] || 0),
      Number(isoLike[5] || 0),
      Number(isoLike[6] || 0),
    );
    return isValidDate(date) ? date : null;
  }

  const dmy = text.match(
    /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (dmy) {
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const date = new Date(
      year,
      Number(dmy[2]) - 1,
      Number(dmy[1]),
      Number(dmy[4] || 0),
      Number(dmy[5] || 0),
      Number(dmy[6] || 0),
    );
    return isValidDate(date) ? date : null;
  }

  const native = new Date(text);
  return isValidDate(native) ? native : null;
}

function timeToSeconds(value) {
  const token = parseTimeToken(value);
  if (!token) return null;
  const parts = token.split(':').map((part) => parseInt(part, 10));
  if (parts.some((part) => Number.isNaN(part))) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function emptyPriceRow() {
  return { price: null, count: null, totalPrice: null };
}

function createEmptyReport() {
  return {
    buildTime: null,
    tradeName: null,
    jobNo: null,
    clientName: null,
    plateName: null,
    material: {
      materialName: null,
      thickness: null,
      sheetSize: { length: null, width: null },
      cuttingSize: { length: null, width: null },
      numOfSheet: null,
    },
    production: {
      utilization: null,
      scrapRate: null,
      nestedWeight: null,
      cutLength: null,
      cuttingTime: null,
      punchNum: null,
      punchTime: null,
      totalTime: null,
    },
    pricing: {
      sheetPrice: emptyPriceRow(),
      cuttingPrice: emptyPriceRow(),
      workingPrice: emptyPriceRow(),
      punchPrice: emptyPriceRow(),
      total: null,
    },
  };
}

function formatSheetSize(size) {
  if (!size || size.length == null || size.width == null) return null;
  return `${size.length} x ${size.width}`;
}

function thicknessToDisplay(thickness) {
  if (thickness == null) return null;
  return `${thickness}mm`;
}

/**
 * Map normalized camelCase report into legacy DB / sync fields.
 * Does not invent values — missing stays null / default only where schema requires.
 */
function toLegacyFields(report) {
  const sheetSize = formatSheetSize(report?.material?.sheetSize);
  const cuttingSize = formatSheetSize(report?.material?.cuttingSize);

  return {
    build_time: report?.buildTime || null,
    trade_name: report?.tradeName || null,
    job_num: report?.jobNo || null,
    client_name: report?.clientName || null,
    plate_num: report?.plateName || null,
    material_name: report?.material?.materialName || null,
    thickness: thicknessToDisplay(report?.material?.thickness),
    sheet_size: sheetSize,
    cutting_size: cuttingSize,
    num_of_sheets: report?.material?.numOfSheet,
    utilization_rate: report?.production?.utilization,
    scrap_rate: report?.production?.scrapRate,
    waste_weight_kg: report?.production?.nestedWeight,
    cut_length_m: report?.production?.cutLength,
    cutting_time_seconds: timeToSeconds(report?.production?.cuttingTime) ?? 0,
    punch_num: report?.production?.punchNum,
    punch_time_seconds: timeToSeconds(report?.production?.punchTime) ?? 0,
    total_time_seconds: timeToSeconds(report?.production?.totalTime) ?? 0,
    sheet_price: report?.pricing?.sheetPrice?.totalPrice ?? report?.pricing?.sheetPrice?.price ?? 0,
    cutting_price: report?.pricing?.cuttingPrice?.totalPrice ?? report?.pricing?.cuttingPrice?.price ?? 0,
    working_price: report?.pricing?.workingPrice?.totalPrice ?? report?.pricing?.workingPrice?.price ?? 0,
    punch_price: report?.pricing?.punchPrice?.totalPrice ?? report?.pricing?.punchPrice?.price ?? 0,
    punch_unit_price: report?.pricing?.punchPrice?.price ?? null,
    punch_total_price: report?.pricing?.punchPrice?.totalPrice ?? null,
    total_price: report?.pricing?.total ?? 0,
  };
}

function collectMissingRequired(report) {
  const missing = [];
  const hasSheet = report?.material?.sheetSize?.length && report?.material?.sheetSize?.width;
  const hasCutting = report?.material?.cuttingSize?.length && report?.material?.cuttingSize?.width;
  if (!hasSheet && !hasCutting) {
    missing.push('SheetSize');
  }
  if (report?.production?.cutLength == null) {
    missing.push('CutLength');
  }
  return missing;
}

function collectLowConfidenceFields(confidence = {}) {
  return Object.entries(confidence)
    .filter(([, score]) => score != null && score < 0.7)
    .map(([field]) => field);
}

module.exports = {
  cleanText,
  normalizeOcrText,
  normalizeNumericOcrToken,
  isTimeToken,
  parseNumber,
  parseInteger,
  parseDimensionPair,
  parseTimeToken,
  parseReportDate,
  timeToSeconds,
  createEmptyReport,
  formatSheetSize,
  thicknessToDisplay,
  toLegacyFields,
  collectMissingRequired,
  collectLowConfidenceFields,
};
