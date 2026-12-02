const path = require('path');
const pdfExtractionService = require('./pdfExtraction.service');
const normalizer = require('./productionReportNormalizer.service');

function pickMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match;
  }
  return null;
}

function setConfidence(confidence, field, score) {
  if (score == null) return;
  const existing = confidence[field];
  if (existing == null || score > existing) {
    confidence[field] = score;
  }
}

function labeledValue(text, labels, { until = null } = {}) {
  const labelPattern = labels
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'))
    .join('|');
  const stop = until || '(?=\\n|BuildTime|TradeName|JobNo|JobNum|ClientName|PlateName|PlateNum|MaterialName|Thickness|SheetSize|CuttingSize|NumOfSheet|Utilization|ScrapRate|NestedWeight|WasteWeight|CutLength|CuttingTime|PunchNum|PunchTime|TotalTime|SheetPrice|CuttingPrice|WorkingPrice|PunchPrice|PriceInfo|Total\\b|$)';
  // Stay on the same line so "BuildTime:\\nTradeName:" is not captured as the date.
  const regex = new RegExp(`(?:${labelPattern})[ \\t]*[:\\-]?[ \\t]*([^\\n]+?)[ \\t]*${stop}`, 'i');
  return text.match(regex);
}

function extractHeaderFields(text, report, confidence) {
  const buildTimeBefore = pickMatch(text, [
    /(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)\s+BuildTime/i,
    /(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?)\s+BuildTime/i,
  ]);
  const buildTimeAfter = labeledValue(text, ['BuildTime', 'Build Time']);
  const buildTimeRaw = (buildTimeBefore && buildTimeBefore[1]) || (buildTimeAfter && buildTimeAfter[1]);
  const parsedBuildTime = normalizer.parseReportDate(buildTimeRaw);
  if (parsedBuildTime) {
    report.buildTime = parsedBuildTime.toISOString();
    setConfidence(confidence, 'buildTime', 0.9);
  }

  const tradeName = labeledValue(text, ['TradeName', 'Trade Name']);
  if (tradeName) {
    const value = normalizer.cleanText(tradeName[1]);
    if (value && !/^(JobNum|JobNo|ClientName|PlateName|PlateNum)\b/i.test(value)) {
      report.tradeName = value;
      setConfidence(confidence, 'tradeName', 0.9);
    }
  }

  const jobNo = labeledValue(text, ['JobNo', 'Job No', 'JobNum', 'Job Num']);
  if (jobNo) {
    report.jobNo = normalizer.cleanText(jobNo[1]).split(/\s{2,}/)[0];
    setConfidence(confidence, 'jobNo', 0.9);
  }

  const clientName = labeledValue(text, ['ClientName', 'Client Name']);
  if (clientName) {
    const value = normalizer.cleanText(clientName[1]);
    if (value && !/^(PlateName|PlateNum|MaterialName)\b/i.test(value)) {
      report.clientName = value;
      setConfidence(confidence, 'clientName', 0.9);
    }
  }

  const plateName = labeledValue(text, ['PlateName', 'Plate Name', 'PlateNum', 'Plate Num']);
  if (plateName) {
    report.plateName = normalizer.cleanText(plateName[1]).split(/\s{2,}/)[0];
    setConfidence(confidence, 'plateName', 0.9);
  }
}

function extractDimensionPairs(text, { minLength = 500, minWidth = 500 } = {}) {
  const pairs = [];
  const regex = /(\d+(?:\.\d+)?)\s*[xX*×]\s*(\d+(?:\.\d+)?)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const length = normalizer.parseNumber(match[1]);
    const width = normalizer.parseNumber(match[2]);
    if (length == null || width == null || length < minLength || width < minWidth) {
      continue;
    }
    pairs.push({ length, width });
  }
  return pairs;
}

function selectCuttingSizePair(pairs, sheetSize) {
  const candidates = pairs.filter((pair) => !dimensionPairsEqual(pair, sheetSize));
  if (candidates.length === 0) {
    return null;
  }
  // Table order is SheetSize then CuttingSize. Prefer the first pair that is not the sheet.
  return candidates[0];
}

function dimensionPairsEqual(a, b) {
  if (!a || !b) return false;
  return a.length === b.length && a.width === b.width;
}

/**
 * Table layout: header row lists SheetSize + CuttingSize; values are on the next line
 * with two dimension pairs (sheet first, cutting second).
 */
function tryExtractTableLayoutSizes(text, report, confidence) {
  if (!/SheetSize/i.test(text) || !/CuttingSize/i.test(text)) {
    return false;
  }

  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const headerLineIdx = lines.findIndex((line) =>
    /SheetSize/i.test(line) && /CuttingSize/i.test(line)
  );
  if (headerLineIdx < 0) {
    return false;
  }

  const valueLine = lines.slice(headerLineIdx + 1, headerLineIdx + 8).find((line) => {
    if (/SheetSize|CuttingSize|MaterialName|Utilization|BuildTime|PlateName/i.test(line)) {
      return false;
    }
    const pairs = extractDimensionPairs(line, { minLength: 10, minWidth: 10 });
    return pairs.length >= 1 && (/\d+(?:\.\d+)?\s*mm/i.test(line) || pairs.length >= 2);
  });

  if (!valueLine) {
    return false;
  }

  const pairs = extractDimensionPairs(valueLine, { minLength: 10, minWidth: 10 });
  if (pairs.length === 0) {
    return false;
  }

  const sheetPair = pairs.find((pair) => pair.length >= 500 && pair.width >= 500) || pairs[0];
  report.material.sheetSize = sheetPair;
  setConfidence(confidence, 'material.sheetSize', 0.96);

  const cuttingPair = selectCuttingSizePair(pairs, sheetPair);
  if (cuttingPair) {
    report.material.cuttingSize = cuttingPair;
    setConfidence(confidence, 'material.cuttingSize', 0.96);
  }

  return true;
}

/** When CuttingSize regex picks SheetSize by mistake, use the second pair on the value row. */
function reconcileCuttingSizeFromTable(text, report, confidence) {
  const sheet = report.material.sheetSize;
  const cutting = report.material.cuttingSize;
  if (!sheet?.length || !sheet?.width) {
    return;
  }

  const cuttingWrong = !cutting?.length
    || !cutting?.width
    || dimensionPairsEqual(sheet, cutting);

  if (!cuttingWrong) {
    return;
  }

  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const pairs = extractDimensionPairs(line, { minLength: 10, minWidth: 10 });
    if (pairs.length < 2) {
      continue;
    }

    const firstIsSheet = dimensionPairsEqual(pairs[0], sheet);
    const cuttingPair = selectCuttingSizePair(pairs, sheet);
    if (firstIsSheet && cuttingPair) {
      report.material.cuttingSize = cuttingPair;
      setConfidence(confidence, 'material.cuttingSize', 0.94);
      return;
    }
  }
}

function extractMaterialFields(text, report, confidence) {
  const materialMatch = pickMatch(text, [
    /MaterialName\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\s\-_/]*?)(?=\s*(?:Thickness|SheetSize|CuttingSize|CutLength|PunchNum|\n|$))/i,
  ]);
  if (materialMatch) {
    const value = normalizer.cleanText(materialMatch[1]);
    if (value && !/^Thickness$/i.test(value)) {
      // Keep material names as-is (e.g. MS must not become M5)
      report.material.materialName = value.split(/\s{2,}/)[0];
      setConfidence(confidence, 'material.materialName', 0.92);
    }
  } else {
    const known = pickMatch(text, [/\b(MS|SS|CRCA|AL|GI|HR|CR|BRASS|CU)\b/i]);
    if (known) {
      report.material.materialName = known[1].toUpperCase();
      setConfidence(confidence, 'material.materialName', 0.75);
    }
  }

  const thicknessMatch = pickMatch(text, [
    /Thickness\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*mm/i,
    /Thickness[\s\S]{0,30}?(\d+(?:\.\d+)?)\s*mm/i,
    /(?:^|[\s:])(?<![xX*A-]\s*)(\d+(?:\.\d+)?)\s*mm\b/i,
  ]);
  if (thicknessMatch) {
    report.material.thickness = normalizer.parseNumber(thicknessMatch[1]);
    setConfidence(confidence, 'material.thickness', /Thickness/i.test(thicknessMatch[0]) ? 0.95 : 0.8);
  }

  const sheetMatch = pickMatch(text, [
    /SheetSize\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*[xX*×]\s*(\d+(?:\.\d+)?)/i,
    /SheetSize[\s\S]{0,40}?(\d{3,5}(?:\.\d+)?)\s*[xX*×]\s*(\d{3,5}(?:\.\d+)?)/i,
  ]);
  if (sheetMatch) {
    report.material.sheetSize = {
      length: normalizer.parseNumber(sheetMatch[1]),
      width: normalizer.parseNumber(sheetMatch[2]),
    };
    setConfidence(confidence, 'material.sheetSize', 0.95);
  } else {
    // Fallback: largest mm-scale pair commonly printed as sheet size (e.g. 2500 x 1250)
    const pairs = extractDimensionPairs(text)
      .filter((pair) => pair.length >= 500 && pair.width >= 500);
    if (pairs.length > 0) {
      pairs.sort((a, b) => (b.length * b.width) - (a.length * a.width));
      report.material.sheetSize = pairs[0];
      setConfidence(confidence, 'material.sheetSize', 0.75);
    }
  }

  const cuttingMatch = pickMatch(text, [
    /CuttingSize\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*[xX*×]\s*(\d+(?:\.\d+)?)/i,
  ]);
  if (cuttingMatch) {
    report.material.cuttingSize = {
      length: normalizer.parseNumber(cuttingMatch[1]),
      width: normalizer.parseNumber(cuttingMatch[2]),
    };
    setConfidence(confidence, 'material.cuttingSize', 0.9);
  }

  // Table header row: prefer value-line pairs (sheet then cutting)
  tryExtractTableLayoutSizes(text, report, confidence);
  reconcileCuttingSizeFromTable(text, report, confidence);

  const sheetsMatch = pickMatch(text, [
    /NoOfBrds\s*[:\-]?\s*(\d{1,4})\b/i,
    /No\.?\s*of\s*Brds?\s*[:\-]?\s*(\d{1,4})\b/i,
    /NumOfSheet\s*[:\-]?\s*(\d{1,4})\b/i,
    /No\.?\s*Of\s*Sheets?\s*[:\-\/]?\s*(\d{1,4})\b/i,
  ]);
  if (sheetsMatch) {
    report.material.numOfSheet = normalizer.parseInteger(sheetsMatch[1]);
    setConfidence(confidence, 'material.numOfSheet', 0.95);
  } else {
    // Table layout: header on one line, values on the next:
    // MaterialName Thickness SheetSize CuttingSize NumOfSheet
    // SS304 8mm 3000 x 1500 2950.000 x 1450.000 3
    const headerIdx = text.search(/NumOfSheet/i);
    if (headerIdx >= 0) {
      const afterHeader = text.slice(headerIdx);
      const valueLine = afterHeader.split('\n').slice(1, 6).find((line) =>
        /\d+(?:\.\d+)?\s*mm/i.test(line) && /[xX*×]/.test(line)
      );
      if (valueLine) {
        const trailing = valueLine.trim().match(/(\d{1,4})\s*$/);
        const sheets = trailing ? normalizer.parseInteger(trailing[1]) : null;
        if (sheets != null && sheets > 0) {
          report.material.numOfSheet = sheets;
          setConfidence(confidence, 'material.numOfSheet', 0.9);
        }
      }
    }

    if (report.material.numOfSheet == null) {
      const tableRow = pickMatch(text, [
        /\b(?:MS|SS\d*|CRCA|AL|GI|HR|CR|BRASS|CU)[A-Za-z0-9]*\b[^\n]*?\d+(?:\.\d+)?\s*mm\s+\d+(?:\.\d+)?\s*[xX*×]\s*\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s*[xX*×]\s*\d+(?:\.\d+)?\s+(\d{1,4})\s*$/im,
      ]);
      if (tableRow) {
        const sheets = normalizer.parseInteger(tableRow[1]);
        if (sheets != null && sheets > 0) {
          report.material.numOfSheet = sheets;
          setConfidence(confidence, 'material.numOfSheet', 0.85);
        }
      }
    }
  }
}

function extractProductionFields(text, report, confidence) {
  const utilization = pickMatch(text, [
    /Utilization\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*%?/i,
  ]);
  if (utilization) {
    report.production.utilization = normalizer.parseNumber(utilization[1]);
    setConfidence(confidence, 'production.utilization', 0.9);
  }

  const scrapRate = pickMatch(text, [
    /ScrapRate\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*%?/i,
  ]);
  if (scrapRate) {
    report.production.scrapRate = normalizer.parseNumber(scrapRate[1]);
    setConfidence(confidence, 'production.scrapRate', 0.9);
  }

  const nestedWeight = pickMatch(text, [
    /(?:NestedWeight|WasteWeight)[ \t]*[:\-]?[ \t]*(\d+(?:\.\d+)?)[ \t]*kg/i,
    /NestedWeight[ \t]*[:\-]?[ \t]*(\d+(?:\.\d+)?)/i,
  ]);
  if (nestedWeight) {
    report.production.nestedWeight = normalizer.parseNumber(nestedWeight[1], { decimals: 3 });
    setConfidence(confidence, 'production.nestedWeight', 0.9);
  }

  const cutLength = pickMatch(text, [
    /CutLength[^\d]*?(\d+(?:\.\d+)?)\s*m\b/i,
    /CutLength[^\d]*?(\d+(?:\.\d+)?)/i,
    /(\d+\.\d{2,3})\s*m\b/i,
  ]);
  if (cutLength) {
    // Extract printed value only — do not convert or recalculate
    report.production.cutLength = normalizer.parseNumber(cutLength[1], { decimals: 3 });
    setConfidence(confidence, 'production.cutLength', /m\b/i.test(cutLength[0]) ? 0.96 : 0.8);
  }

  // Metrics data row: Util% Scrap% WeightKg CutLength m CuttingTime PunchNum PunchTime TotalTime
  extractMetricsDataRow(text, report, confidence);

  const cuttingTime = pickMatch(text, [
    /CuttingTime\s*[:\-]?\s*(\d{1,2}:\d{2}(?::\d{2})?)/i,
  ]);
  if (cuttingTime && !report.production.cuttingTime) {
    report.production.cuttingTime = normalizer.parseTimeToken(cuttingTime[1]);
    setConfidence(confidence, 'production.cuttingTime', 0.92);
  }

  const punchTime = pickMatch(text, [
    /PunchTime\s*[:\-]?\s*(\d{1,2}:\d{2}(?::\d{2})?)/i,
  ]);
  if (punchTime && !report.production.punchTime) {
    report.production.punchTime = normalizer.parseTimeToken(punchTime[1]);
    setConfidence(confidence, 'production.punchTime', 0.92);
  }

  const totalTime = pickMatch(text, [
    /TotalTime\s*[:\-]?\s*(\d{1,2}:\d{2}(?::\d{2})?)/i,
  ]);
  if (totalTime && !report.production.totalTime) {
    report.production.totalTime = normalizer.parseTimeToken(totalTime[1]);
    setConfidence(confidence, 'production.totalTime', 0.92);
  }

  extractPunchNum(text, report, confidence);
}

function extractSlashMetricsRow(text, report, confidence) {
  // Machine reports often print "/" for unused Util/Scrap/Weight:
  // / / / 2.750m 00:01:48 40 00:00:20 00:02:08
  const slashRow = pickMatch(text, [
    /(?:\/\s+){1,3}(\d+(?:\.\d+)?)\s*m\s+(\d{1,2}:\d{2}:\d{2})\s+(\S+)\s+(\d{1,2}:\d{2}:\d{2})\s+(\d{1,2}:\d{2}:\d{2})/i,
    /(\d+(?:\.\d+)?)\s*m\s+(\d{1,2}:\d{2}:\d{2})\s+(\S+)\s+(\d{1,2}:\d{2}:\d{2})\s+(\d{1,2}:\d{2}:\d{2})/i,
  ]);
  if (!slashRow) return false;

  if (report.production.cutLength == null) {
    report.production.cutLength = normalizer.parseNumber(slashRow[1], { decimals: 3 });
    setConfidence(confidence, 'production.cutLength', 0.93);
  }
  if (!report.production.cuttingTime) {
    report.production.cuttingTime = normalizer.parseTimeToken(slashRow[2]);
    setConfidence(confidence, 'production.cuttingTime', 0.9);
  }
  const punchToken = slashRow[3];
  if (report.production.punchNum == null && punchToken && !normalizer.isTimeToken(punchToken)) {
    const ocrFixed = normalizer.normalizeNumericOcrToken(punchToken);
    const parsed = normalizer.parseInteger(ocrFixed || punchToken);
    if (parsed != null) {
      report.production.punchNum = parsed;
      setConfidence(confidence, 'production.punchNum', parsed >= 10 ? 0.92 : 0.7);
    }
  }
  if (!report.production.punchTime) {
    report.production.punchTime = normalizer.parseTimeToken(slashRow[4]);
    setConfidence(confidence, 'production.punchTime', 0.9);
  }
  if (!report.production.totalTime) {
    report.production.totalTime = normalizer.parseTimeToken(slashRow[5]);
    setConfidence(confidence, 'production.totalTime', 0.9);
  }
  return true;
}

function extractMetricsDataRow(text, report, confidence) {
  const metrics = pickMatch(text, [
    /(\d+(?:\.\d+)?)\s*%\s+(\d+(?:\.\d+)?)\s*%\s+(\d+(?:\.\d+)?)\s*Kg\s*[|]?\s*(\d+(?:\.\d+)?)\s*m\s+(\d{1,2}:\d{2}:\d{2})\s+(\S+)\s+(\d{1,2}:\d{2}:\d{2})\s+(\d{1,2}:\d{2}:\d{2})/i,
    /(\d+(?:\.\d+)?)\s*%\s+(\d+(?:\.\d+)?)\s*%\s+(\d+(?:\.\d+)?)\s*Kg\s*[|]?\s*(\d+(?:\.\d+)?)\s*m\s+(\d{1,2}:\d{2}:\d{2})\s+(\d{1,2}:\d{2}:\d{2})\s+(\d{1,2}:\d{2}:\d{2})/i,
  ]);
  if (!metrics) {
    extractSlashMetricsRow(text, report, confidence);
    return;
  }

  if (report.production.utilization == null) {
    report.production.utilization = normalizer.parseNumber(metrics[1]);
    setConfidence(confidence, 'production.utilization', 0.85);
  }
  if (report.production.scrapRate == null) {
    report.production.scrapRate = normalizer.parseNumber(metrics[2]);
    setConfidence(confidence, 'production.scrapRate', 0.85);
  }
  if (report.production.nestedWeight == null) {
    report.production.nestedWeight = normalizer.parseNumber(metrics[3], { decimals: 3 });
    setConfidence(confidence, 'production.nestedWeight', 0.85);
  }
  if (report.production.cutLength == null) {
    report.production.cutLength = normalizer.parseNumber(metrics[4], { decimals: 3 });
    setConfidence(confidence, 'production.cutLength', 0.9);
  }
  if (!report.production.cuttingTime) {
    report.production.cuttingTime = normalizer.parseTimeToken(metrics[5]);
    setConfidence(confidence, 'production.cuttingTime', 0.9);
  }

  // Row with PunchNum present between times
  if (metrics.length >= 9) {
    const token = metrics[6];
    if (!normalizer.isTimeToken(token)) {
      const ocrFixed = normalizer.normalizeNumericOcrToken(token);
      const parsed = normalizer.parseInteger(ocrFixed || token);
      if (parsed != null) {
        // Leading-zero / single-digit readings (06, 0b, 6) are often truncated OCR of values like 56
        const weak = parsed < 10 || /^[0oO]/.test(String(token).trim());
        report.production.punchNum = parsed;
        setConfidence(confidence, 'production.punchNum', weak ? 0.5 : (ocrFixed && ocrFixed !== token ? 0.7 : 0.88));
      }
    }
    if (!report.production.punchTime) {
      report.production.punchTime = normalizer.parseTimeToken(metrics[7]);
      setConfidence(confidence, 'production.punchTime', 0.9);
    }
    if (!report.production.totalTime) {
      report.production.totalTime = normalizer.parseTimeToken(metrics[8]);
      setConfidence(confidence, 'production.totalTime', 0.9);
    }
  } else {
    if (!report.production.punchTime) {
      report.production.punchTime = normalizer.parseTimeToken(metrics[6]);
      setConfidence(confidence, 'production.punchTime', 0.85);
    }
    if (!report.production.totalTime) {
      report.production.totalTime = normalizer.parseTimeToken(metrics[7]);
      setConfidence(confidence, 'production.totalTime', 0.85);
    }
  }
}

function extractPunchNum(text, report, confidence) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  let best = report.production.punchNum != null
    ? { value: report.production.punchNum, confidence: confidence['production.punchNum'] || 0.5 }
    : null;

  const consider = (value, score) => {
    if (value == null || value < 0) return;
    if (!best || score > best.confidence || (score === best.confidence && value >= 10 && best.value < 10)) {
      best = { value, confidence: score };
    }
  };

  const holeMatch = text.match(/Hole\s*time\/count\s*[:\-]?\s*[\d:.]+\s*\/\s*(\d+)/i) || text.match(/Hole\s*time[^\d]+[\d:.]+\s*\/\s*(\d+)/i);
  if (holeMatch) {
    const parsed = normalizer.parseInteger(holeMatch[1]);
    if (parsed != null) consider(parsed, 0.95);
  }

  for (const line of lines) {
    const exact = line.match(/^PunchNum\s+(\S+)$/i);
    if (!exact) continue;
    if (normalizer.isTimeToken(exact[1])) continue;
    const ocrFixed = normalizer.normalizeNumericOcrToken(exact[1]);
    const parsed = normalizer.parseInteger(ocrFixed || exact[1]);
    // Cropped digit OCR injects a clean "PunchNum N" line — prefer 2+ digit values highly
    if (parsed != null) {
      const score = (ocrFixed && ocrFixed !== exact[1])
        ? 0.72
        : (parsed >= 10 ? 0.97 : 0.9);
      consider(parsed, score);
    }
  }

  const labeled = pickMatch(text, [
    /PunchNum[^\dOIlS]{0,8}(\d{1,5}|[0-9OIlSbB]{1,5})\b/i,
  ]);
  if (labeled && !normalizer.isTimeToken(labeled[1])) {
    const ocrFixed = normalizer.normalizeNumericOcrToken(labeled[1]);
    const parsed = normalizer.parseInteger(ocrFixed || labeled[1]);
    if (parsed != null) {
      consider(parsed, ocrFixed && ocrFixed !== labeled[1] ? 0.7 : 0.9);
    }
  }

  // Metrics row: CuttingTime PunchNum PunchTime — skip clock tokens
  const betweenTimes = text.matchAll(
    /(\d{1,2}:\d{2}:\d{2})\s+(\S+)\s+(\d{1,2}:\d{2}:\d{2})/g
  );
  for (const match of betweenTimes) {
    const token = match[2];
    if (normalizer.isTimeToken(token)) continue;
    const ocrFixed = normalizer.normalizeNumericOcrToken(token);
    const parsed = normalizer.parseInteger(ocrFixed || token);
    if (parsed != null) {
      // Single-digit between-times readings are often truncated OCR of 56 → 6/06
      consider(parsed, parsed >= 10 ? 0.8 : 0.55);
    }
  }

  if (best) {
    report.production.punchNum = best.value;
    setConfidence(confidence, 'production.punchNum', best.confidence);
  }
}

function extractPriceRow(text, label) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const labelRegex = new RegExp(label, 'i');

  for (let index = 0; index < lines.length; index += 1) {
    if (!labelRegex.test(lines[index])) continue;

    const blockNumbers = [];
    for (let rowIndex = index; rowIndex <= Math.min(index + 4, lines.length - 1); rowIndex += 1) {
      if (
        rowIndex > index
        && /SheetPrice|CuttingPrice|WorkingPrice|PunchPrice|PriceInfo|^Total\b/i.test(lines[rowIndex])
        && !labelRegex.test(lines[rowIndex])
      ) {
        break;
      }
      const numbers = [...lines[rowIndex].matchAll(/(\d+(?:\.\d+)?)/g)].map((match) => match[1]);
      // Skip the first number if it's part of a repeated label context — keep all printed numbers
      if (rowIndex === index) {
        const afterLabel = lines[rowIndex].replace(labelRegex, '');
        const afterNums = [...afterLabel.matchAll(/(\d+(?:\.\d+)?)/g)].map((match) => match[1]);
        blockNumbers.push(...afterNums);
      } else {
        blockNumbers.push(...numbers);
      }
    }

    if (blockNumbers.length >= 3) {
      return {
        price: normalizer.parseNumber(blockNumbers[0], { decimals: 3 }),
        count: normalizer.parseNumber(blockNumbers[1], { decimals: 3 }),
        totalPrice: normalizer.parseNumber(blockNumbers[2], { decimals: 3 }),
        confidence: 0.9,
      };
    }

    if (blockNumbers.length === 1) {
      return {
        price: normalizer.parseNumber(blockNumbers[0], { decimals: 3 }),
        count: null,
        totalPrice: normalizer.parseNumber(blockNumbers[0], { decimals: 3 }),
        confidence: 0.7,
      };
    }

    if (blockNumbers.length === 2) {
      return {
        price: normalizer.parseNumber(blockNumbers[0], { decimals: 3 }),
        count: normalizer.parseNumber(blockNumbers[1], { decimals: 3 }),
        totalPrice: null,
        confidence: 0.75,
      };
    }
  }

  return null;
}

function extractPricingFields(text, report, confidence) {
  const sheetPrice = extractPriceRow(text, 'SheetPrice');
  if (sheetPrice) {
    report.pricing.sheetPrice = {
      price: sheetPrice.price,
      count: sheetPrice.count,
      totalPrice: sheetPrice.totalPrice,
    };
    setConfidence(confidence, 'pricing.sheetPrice', sheetPrice.confidence);
  }

  const cuttingPrice = extractPriceRow(text, 'CuttingPrice');
  if (cuttingPrice) {
    report.pricing.cuttingPrice = {
      price: cuttingPrice.price,
      count: cuttingPrice.count,
      totalPrice: cuttingPrice.totalPrice,
    };
    setConfidence(confidence, 'pricing.cuttingPrice', cuttingPrice.confidence);
  }

  const workingPrice = extractPriceRow(text, 'WorkingPrice');
  if (workingPrice) {
    report.pricing.workingPrice = {
      price: workingPrice.price,
      count: workingPrice.count,
      totalPrice: workingPrice.totalPrice,
    };
    setConfidence(confidence, 'pricing.workingPrice', workingPrice.confidence);
  }

  const punchPrice = extractPriceRow(text, 'PunchPrice');
  if (punchPrice) {
    report.pricing.punchPrice = {
      price: punchPrice.price,
      count: punchPrice.count,
      totalPrice: punchPrice.totalPrice,
    };
    setConfidence(confidence, 'pricing.punchPrice', punchPrice.confidence);
  }

  // Grand total under PriceInfo — prefer line starting with Total after price section
  const totalMatch = pickMatch(text, [
    /PriceInfo[\s\S]{0,400}?^Total\s+(\d+(?:\.\d+)?)/im,
    /\bTotal\s+(\d+(?:\.\d+)?)\s*$/im,
  ]);
  if (totalMatch) {
    report.pricing.total = normalizer.parseNumber(totalMatch[1], { decimals: 3 });
    setConfidence(confidence, 'pricing.total', 0.85);
  }
}

function isLstFormat(text) {
  return /\[(?:HEADER|RAW_MATERIAL|MATERIAL_SPECS|NC_PROGRAMS|PARTS|MANUFACTURING_ORDERS)\]/i.test(text)
    || (/SETUP_PLAN\s*[:=]/i.test(text) && /TOTAL_SHEETS\s*[:=]/i.test(text))
    || (/TOTAL_RUN_TIME\s*[:=]/i.test(text) && /THICKNESS/i.test(text));
}

function extractLstFields(text, report, confidence) {
  const lines = text.split(/\r?\n/);
  const kv = {};
  let currentSection = '';
  const parts = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;

    const secMatch = line.match(/^\[(.*?)\]$/);
    if (secMatch) {
      currentSection = secMatch[1].toUpperCase();
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_]+)\s*[:=]\s*(.*)$/);
    if (kvMatch && currentSection !== 'PARTS') {
      const key = kvMatch[1].toUpperCase();
      const val = kvMatch[2].trim();
      kv[key] = val;
      continue;
    }

    if (currentSection === 'PARTS') {
      const qtyMatch = line.match(/\b(\d{1,5})\s+(\d+(?:\.\d+)?)\s*[xX*×]\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)/);
      if (qtyMatch) {
        const prefixTokens = line.slice(0, qtyMatch.index).trim().split(/\s+/).filter(Boolean);
        const partNo = prefixTokens.length >= 2 ? prefixTokens[1] : (prefixTokens[0] || `Part ${parts.length + 1}`);
        const orderNo = prefixTokens.length >= 4 ? prefixTokens[3] : null;
        parts.push({
          partNo,
          orderNo,
          qty: parseInt(qtyMatch[1], 10),
          length: parseFloat(qtyMatch[2]),
          width: parseFloat(qtyMatch[3]),
          weight: parseFloat(qtyMatch[4]),
          cutLengthMm: parseFloat(qtyMatch[5]),
          pierces: parseInt(qtyMatch[6], 10),
        });
      }
    }
  }

  const jobNo = kv.SETUP_PLAN || kv.JOB_NO || kv.JOB_NUM || kv.JOBNO;
  if (jobNo) {
    report.jobNo = jobNo;
    setConfidence(confidence, 'jobNo', 0.98);
  }
  const plateName = kv.WORKPLACE || kv.MACHINE || kv.PLATENAME;
  if (plateName) {
    report.plateName = plateName;
    setConfidence(confidence, 'plateName', 0.95);
  }
  if (kv.TARGET_DATE || kv.DATE) {
    const d = normalizer.parseReportDate(kv.TARGET_DATE || kv.DATE);
    if (d) {
      report.buildTime = d.toISOString();
      setConfidence(confidence, 'buildTime', 0.95);
    }
  }

  const materialName = kv.MATERIAL_NAME || kv.MATERIAL || kv.MATERIAL_CODE;
  if (materialName) {
    report.material.materialName = materialName;
    setConfidence(confidence, 'material.materialName', 0.98);
  }

  const thickness = normalizer.parseNumber(kv.THICKNESS_MM || kv.THICKNESS);
  if (thickness != null) {
    report.material.thickness = thickness;
    setConfidence(confidence, 'material.thickness', 0.98);
  }

  let sheetLen = normalizer.parseNumber(kv.SHEET_LENGTH_MM || kv.SHEET_LENGTH);
  let sheetWid = normalizer.parseNumber(kv.SHEET_WIDTH_MM || kv.SHEET_WIDTH);
  if ((sheetLen == null || sheetWid == null) && kv.RAW_SHEET_DIMENSIONS) {
    const dimMatch = kv.RAW_SHEET_DIMENSIONS.match(/(\d+(?:\.\d+)?)\s*[xX*×]\s*(\d+(?:\.\d+)?)/);
    if (dimMatch) {
      sheetLen = normalizer.parseNumber(dimMatch[1]);
      sheetWid = normalizer.parseNumber(dimMatch[2]);
    }
  }
  if (sheetLen != null && sheetWid != null) {
    report.material.sheetSize = { length: sheetLen, width: sheetWid };
    report.material.cuttingSize = { length: sheetLen, width: sheetWid };
    setConfidence(confidence, 'material.sheetSize', 0.98);
    setConfidence(confidence, 'material.cuttingSize', 0.95);
  }

  const numOfSheet = parseInt(kv.TOTAL_SHEETS || kv.SHEET_QUANTITY || kv.NUM_OF_SHEET || kv.NUMOFSHEET, 10);
  if (Number.isFinite(numOfSheet) && numOfSheet > 0) {
    report.material.numOfSheet = numOfSheet;
    setConfidence(confidence, 'material.numOfSheet', 0.98);
  }

  const waste = normalizer.parseNumber(kv.AVG_WASTE_PCT || kv.WASTE_PCT || kv.WASTE || kv.SCRAP_RATE);
  if (waste != null) {
    report.production.scrapRate = waste;
    report.production.utilization = Number((100 - waste).toFixed(2));
    setConfidence(confidence, 'production.scrapRate', 0.95);
    setConfidence(confidence, 'production.utilization', 0.95);
  }

  const totalTime = kv.TOTAL_RUN_TIME || kv.TOTAL_TIME || kv.RUN_TIME || kv.DURATION;
  if (totalTime) {
    report.production.totalTime = totalTime;
    report.production.cuttingTime = totalTime;
    setConfidence(confidence, 'production.totalTime', 0.95);
    setConfidence(confidence, 'production.cuttingTime', 0.95);
  }

  let totalCutLengthM = null;
  let totalPierces = 0;

  if (kv.TOTAL_CUT_LENGTH_M || kv.CUT_LENGTH_M) {
    totalCutLengthM = normalizer.parseNumber(kv.TOTAL_CUT_LENGTH_M || kv.CUT_LENGTH_M);
  } else if (kv.TOTAL_CUT_LENGTH_MM || kv.CUT_LENGTH_MM) {
    const mm = normalizer.parseNumber(kv.TOTAL_CUT_LENGTH_MM || kv.CUT_LENGTH_MM);
    if (mm != null) totalCutLengthM = Number((mm / 1000).toFixed(2));
  } else if (parts.length > 0) {
    const totalCutMm = parts.reduce((sum, p) => sum + (p.qty * p.cutLengthMm), 0);
    totalCutLengthM = Number((totalCutMm / 1000).toFixed(2));
    totalPierces = parts.reduce((sum, p) => sum + (p.qty * p.pierces), 0);
  }

  if (totalCutLengthM == null) {
    const orderCutMatches = text.matchAll(/CutLength:\s*(\d+(?:\.\d+)?)\s*mm/gi);
    let sumOrderMm = 0;
    for (const m of orderCutMatches) {
      sumOrderMm += parseFloat(m[1]);
    }
    if (sumOrderMm > 0) {
      totalCutLengthM = Number((sumOrderMm / 1000).toFixed(2));
    }
  }

  if (totalCutLengthM != null && totalCutLengthM > 0) {
    report.production.cutLength = totalCutLengthM;
    setConfidence(confidence, 'production.cutLength', 0.98);
  }

  const explicitPierces = parseInt(kv.PIERCES || kv.PUNCH_NUM || kv.PUNCHNUM, 10);
  if (Number.isFinite(explicitPierces) && explicitPierces > 0) {
    report.production.punchNum = explicitPierces;
    setConfidence(confidence, 'production.punchNum', 0.98);
  } else if (totalPierces > 0) {
    report.production.punchNum = totalPierces;
    setConfidence(confidence, 'production.punchNum', 0.95);
  }

  const pkgWeight = normalizer.parseNumber(kv.PACKAGE_WEIGHT_KG || kv.SHEET_WEIGHT_KG);
  if (pkgWeight != null && report.material.numOfSheet) {
    report.production.nestedWeight = Number((pkgWeight * report.material.numOfSheet).toFixed(2));
    setConfidence(confidence, 'production.nestedWeight', 0.95);
  }

  if (parts.length > 0) {
    report.parts = parts;
  }
  const totalPartsCount = parseInt(kv.TOTAL_PARTS, 10) || parts.reduce((sum, p) => sum + (p.qty || 0), 0);
  if (totalPartsCount > 0) {
    report.totalParts = totalPartsCount;
  }
}

function isTrumpfManufacturingOrderFormat(text) {
  return /Manufacturing\s*orders/i.test(text)
    || /Manufacturing\s*instructions/i.test(text)
    || /Weight\s+production\s+package/i.test(text)
    || /Scrap\s+production\s+package/i.test(text)
    || /Raw\s+sheet\s+production\s+package/i.test(text);
}

function extractTrumpfManufacturingOrderFields(text, report, confidence) {
  // 1. Job / Main program name (e.g., NANDED_1MM_MS_01310_1)
  const orderMatch = pickMatch(text, [
    /Manufacturing\s*orders\s*[:\-]?\s*\n?\s*([A-Za-z0-9_.\-]{4,})/i,
    /Main\s*program\s*[:\-]?\s*\n?\s*([A-Za-z0-9_.\-]{4,})/i,
    /\b([A-Z]{2,}_[0-9]+MM_[A-Z0-9_]+)\b/i,
  ]);
  if (orderMatch) {
    report.jobNo = normalizer.cleanText(orderMatch[1]);
    setConfidence(confidence, 'jobNo', 0.9);
  }

  // 2. Material & Raw Material (e.g. 1.0038, ST0M0100---, MS)
  const matMatch = pickMatch(text, [
    /Material\s*[:\-]\s*\n?\s*([0-9]+\.[0-9]{3,4}|[A-Za-z0-9\-_]+)/i,
    /Raw\s*material\s*[:\-]?\s*\n?\s*(ST[A-Za-z0-9\-_]+)/i,
    /\b(ST0?M\d{3,4})/i,
  ]);
  if (matMatch) {
    const rawMat = normalizer.cleanText(matMatch[1]);
    report.material.materialName = /1\.0038|ST0?M/i.test(rawMat) ? 'MS' : rawMat;
    setConfidence(confidence, 'material.materialName', 0.9);
  } else if (/_MS_/i.test(text)) {
    report.material.materialName = 'MS';
    setConfidence(confidence, 'material.materialName', 0.85);
  }

  // 3. Sheet Dimensions & Thickness
  // Clean format: "2000.00 x 910.00 x 1.00 mm" or package code "ST0M0100---2000x0910"
  const dim3Match = text.match(/(\d{3,5}(?:\.\d+)?)\s*[xX*×]\s*(\d{3,5}(?:\.\d+)?)\s*[xX*×]\s*(\d{1,2}(?:\.\d+)?)\s*mm/i);
  const pkgDimMatch = text.match(/(\d{4})\s*[xX*×]\s*0?(\d{3,4})\b/i);
  const ocrDimMatch = text.match(/\b(\d{4})00(\d{3,4})00\s*[xX*×]\s*(\d)00\s*mm/i);

  if (dim3Match) {
    const len = normalizer.parseNumber(dim3Match[1]);
    const wid = normalizer.parseNumber(dim3Match[2]);
    const thk = normalizer.parseNumber(dim3Match[3]);
    if (len && wid) {
      report.material.sheetSize = { length: len, width: wid };
      setConfidence(confidence, 'material.sheetSize', 0.95);
    }
    if (thk) {
      report.material.thickness = thk;
      setConfidence(confidence, 'material.thickness', 0.95);
    }
  } else if (ocrDimMatch) {
    const len = parseFloat(ocrDimMatch[1]);
    const wid = parseFloat(ocrDimMatch[2]);
    const thk = parseFloat(ocrDimMatch[3]);
    report.material.sheetSize = { length: len, width: wid };
    report.material.thickness = thk;
    setConfidence(confidence, 'material.sheetSize', 0.9);
    setConfidence(confidence, 'material.thickness', 0.9);
  } else if (pkgDimMatch) {
    const len = parseFloat(pkgDimMatch[1]);
    const wid = parseFloat(pkgDimMatch[2]);
    report.material.sheetSize = { length: len, width: wid };
    setConfidence(confidence, 'material.sheetSize', 0.9);
  }

  if (report.material.thickness == null) {
    const thkFromCode = text.match(/ST0?M0(\d)(\d{2})/i) || text.match(/_(\d+(?:\.\d+)?)MM_/i);
    if (thkFromCode) {
      report.material.thickness = thkFromCode[2] != null
        ? parseFloat(`${thkFromCode[1]}.${thkFromCode[2]}`)
        : parseFloat(thkFromCode[1]);
      setConfidence(confidence, 'material.thickness', 0.85);
    }
  }

  // 4. Minimum blank / Cutting size (e.g. 1938.96 x 899.43 mm)
  const blankMatch = pickMatch(text, [
    /Minimum\s*blank\s*[:\-]?\s*\n?\s*(\d{3,5}(?:\.\d+)?)\s*[xX*×]\s*(\d{3,5}(?:\.\d+)?)/i,
    /(\d{3,4}\.\d{2})\s*[xX*×\s]\s*(\d{3,4}\.\d{2})\s*(?:mm|on)/i,
  ]);
  if (blankMatch) {
    report.material.cuttingSize = {
      length: normalizer.parseNumber(blankMatch[1]),
      width: normalizer.parseNumber(blankMatch[2]),
    };
    setConfidence(confidence, 'material.cuttingSize', 0.9);
  } else if (report.material.sheetSize) {
    report.material.cuttingSize = { ...report.material.sheetSize };
    setConfidence(confidence, 'material.cuttingSize', 0.85);
  }

  // 5. Rpt / Number of sheets
  const rptMatch = text.match(/\bRpt\s*[:\-]?\s*(\d{1,4})\b/i);
  report.material.numOfSheet = rptMatch ? parseInt(rptMatch[1], 10) : 1;
  setConfidence(confidence, 'material.numOfSheet', rptMatch ? 0.95 : 0.8);

  // 6. Weight & Scrap
  const weightMatch = text.match(/Weight\s*production\s*package\s*[:\-]?\s*\n?\s*(\d+(?:\.\d+)?)\s*kg/i);
  if (weightMatch) {
    report.production.nestedWeight = normalizer.parseNumber(weightMatch[1]);
    setConfidence(confidence, 'material.nestedWeight', 0.92);
  }

  const scrapMatch = text.match(/Scrap\s*production\s*package\s*[:\-]?\s*\n?\s*(\d+(?:\.\d+)?)\s*%/i);
  if (scrapMatch) {
    const scrap = normalizer.parseNumber(scrapMatch[1]);
    if (scrap != null) {
      report.production.scrapRate = scrap;
      report.production.utilization = Number((100 - scrap).toFixed(2));
      setConfidence(confidence, 'production.scrapRate', 0.95);
      setConfidence(confidence, 'production.utilization', 0.95);
    }
  }

  // 7. Duration (e.g. 00:04:12 or OCR 000412)
  const durMatch = pickMatch(text, [
    /Duration\s*[:\-]?\s*\n?\s*(\d{2}:\d{2}:\d{2})/i,
    /\b(\d{2}:\d{2}:\d{2})\s*\[h:min:s\]/i,
    /Dur[a-z]*\s*[:\-]?\s*\n?\s*(\d{2})(\d{2})(\d{2})\b/i,
  ]);
  if (durMatch) {
    const formattedTime = durMatch[2]
      ? `${durMatch[1]}:${durMatch[2]}:${durMatch[3]}`
      : durMatch[1];
    report.production.cuttingTime = formattedTime;
    report.production.totalTime = formattedTime;
    setConfidence(confidence, 'production.cuttingTime', 0.9);
    setConfidence(confidence, 'production.totalTime', 0.9);
  }

  // 8. Cutting length (e.g. 24925.66 mm or OCR 24025 66 mm)
  const cutLenMatch = pickMatch(text, [
    /Cutting\s*length\s*[:\-]?\s*\n?\s*(\d+(?:\.\d+)?)\s*mm/i,
    /(?:Cutting|Guting)\s*[a-z]*\s*[:\-]?\s*\n?\s*(\d{4,6})[\s.](\d{2})\s*mm/i,
    /\b(\d{4,6}\.\d{2})\s*mm\b/i,
  ]);
  if (cutLenMatch) {
    const rawMm = cutLenMatch[2]
      ? parseFloat(`${cutLenMatch[1]}.${cutLenMatch[2]}`)
      : parseFloat(cutLenMatch[1]);
    if (Number.isFinite(rawMm) && rawMm > 0) {
      report.production.cutLength = Number((rawMm / 1000).toFixed(2));
      setConfidence(confidence, 'production.cutLength', 0.92);
    }
  }

  // 9. Parts table rows (e.g. "1 OR87207 part2_07 part2_02.geo 15 15")
  const parts = [];
  const partRowRegex = /\b(OR\d+)\s+([A-Za-z0-9_.\-]+)\s+([A-Za-z0-9_.\-]+\.geo)\s+(\d+)\s+(\d+)/gi;
  let pm;
  while ((pm = partRowRegex.exec(text)) !== null) {
    parts.push({
      orderNo: pm[1],
      partNo: pm[2],
      geoFile: pm[3],
      qty: parseInt(pm[5] || pm[4], 10),
    });
  }
  if (parts.length > 0) {
    report.parts = parts;
    report.totalParts = parts.reduce((s, p) => s + (p.qty || 0), 0);
  }
}

function looksLikeProductionReport(text) {
  return pdfExtractionService.hasMeaningfulProductionReportText(text)
    || /Production\s*Report/i.test(text)
    || (/CutLength/i.test(text) && /SheetSize/i.test(text))
    || (/\d+(?:\.\d+)?\s*m\b/i.test(text) && /PunchNum/i.test(text))
    // New machine format: "Cut len.(m)" + "Book Size"
    || (/Cut\s*len\.\s*\(m\)/i.test(text) && /Book\s*Size/i.test(text))
    // Fallback: has both a Cut length value and Hole/Piercing info
    || (/Cut\s*len\.\s*\(m\)/i.test(text) && /Hole\s*time/i.test(text))
    || isTrumpfManufacturingOrderFormat(text)
    || isLstFormat(text);
}

/**
 * Parse raw extracted text into normalized Production Report JSON.
 * DATA EXTRACTION ONLY — never recalculates printed values.
 */
function parseProductionReportText(text) {
  if (!text || !String(text).trim()) {
    return {
      error: 'No readable text found in production report file.',
      code: 'NO_PRODUCTION_DATA_FOUND',
    };
  }

  const normalized = normalizer.normalizeOcrText(text);
  if (!looksLikeProductionReport(normalized)) {
    return {
      error: 'Uploaded file does not look like a Production Report.',
      code: 'REPORT_FORMAT_NOT_RECOGNIZED',
      rawTextPreview: normalized.slice(0, 1200),
    };
  }

  const report = normalizer.createEmptyReport();
  const confidence = {};

  if (isLstFormat(normalized)) {
    extractLstFields(normalized, report, confidence);
  } else if (isTrumpfManufacturingOrderFormat(normalized)) {
    extractTrumpfManufacturingOrderFields(normalized, report, confidence);
  } else {
    extractHeaderFields(normalized, report, confidence);
    extractMaterialFields(normalized, report, confidence);
    extractProductionFields(normalized, report, confidence);
    extractPricingFields(normalized, report, confidence);
  }

  const missing = normalizer.collectMissingRequired(report);
  const legacy = normalizer.toLegacyFields(report);
  const lowConfidenceFields = normalizer.collectLowConfidenceFields(confidence);

  if (missing.length > 0) {
    return {
      error: `Could not read ${missing.join(', ')} from production report. Confirm values below or upload a clearer PDF export.`,
      code: 'NO_PRODUCTION_DATA_FOUND',
      data: report,
      confidence,
      lowConfidenceFields,
      partial: legacy,
      rawTextPreview: normalized.slice(0, 1200),
    };
  }

  return {
    data: report,
    confidence,
    lowConfidenceFields,
    // Legacy shape for existing sync / cost calculation
    ...legacy,
    rawTextPreview: normalized.slice(0, 1200),
  };
}

async function extractTextFromFile(buffer, filename) {
  const ext = path.extname(String(filename || '')).toLowerCase();

  if (['.lst', '.txt'].includes(ext)) {
    return {
      text: buffer.toString('utf-8'),
      method: 'text',
      usedOcr: false,
    };
  }

  if (ext === '.pdf') {
    return pdfExtractionService.extractTextFromPdf(buffer);
  }

  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff'].includes(ext)) {
    return pdfExtractionService.extractTextFromImage(buffer);
  }

  const err = new Error(`Unsupported production report file type: ${ext || 'unknown'}`);
  err.code = 'INVALID_FILE_TYPE';
  throw err;
}

async function parseProductionReportFile(buffer, filename) {
  try {
    const extraction = await extractTextFromFile(buffer, filename);
    const parsed = parseProductionReportText(extraction.text);
    return {
      ...parsed,
      parsingMethod: extraction.method,
      rawText: extraction.text,
    };
  } catch (error) {
    return {
      error: error.message || 'Failed to read production report file.',
      code: error.code || 'PDF_EXTRACTION_FAILED',
    };
  }
}

/** @deprecated Kept for sync helpers that expect finalizeParsedFields */
function finalizeParsedFields(text) {
  const parsed = parseProductionReportText(text);
  if (parsed.error && parsed.partial) {
    return parsed.partial;
  }
  if (parsed.error) {
    return {};
  }
  return normalizer.toLegacyFields(parsed.data);
}

module.exports = {
  parseProductionReportText,
  parseProductionReportFile,
  finalizeParsedFields,
  normalizeOcrText: normalizer.normalizeOcrText,
  extractTextFromFile,
};
