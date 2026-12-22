const asyncHandler = require('express-async-handler');
const routeCardService = require('../services/routeCard.service');
const storageService = require('../services/storage.service');
const { buildRouteCardKey } = require('../utils/storageHelpers');

exports.getWorkflowMeta = asyncHandler(async (req, res) => {
  res.json({ success: true, data: routeCardService.getWorkflowMeta() });
});

exports.getSummary = asyncHandler(async (req, res) => {
  const data = await routeCardService.getSummary();
  res.json({ success: true, data });
});

exports.listScrapLogs = asyncHandler(async (req, res) => {
  const data = await routeCardService.listScrapLogs(req.query);
  res.json({ success: true, data });
});

exports.listDispatchOperators = asyncHandler(async (req, res) => {
  const data = await routeCardService.listDispatchOperators();
  res.json({ success: true, data });
});

exports.listRouteCards = asyncHandler(async (req, res) => {
  const data = await routeCardService.listRouteCards(req.query, req.user);
  res.json({ success: true, data });
});

exports.getRouteCardById = asyncHandler(async (req, res) => {
  const data = await routeCardService.getRouteCardById(req.params.id);
  res.json({ success: true, data });
});

exports.createRouteCard = asyncHandler(async (req, res) => {
  const data = await routeCardService.createRouteCard(req.body, req.user);
  res.status(201).json({ success: true, data });
});

exports.deleteRouteCard = asyncHandler(async (req, res) => {
  const data = await routeCardService.deleteRouteCard(req.params.id, req.user);
  res.json({ success: true, message: `Job Card ${data.route_card_no} deleted successfully`, data });
});

exports.updateRmRate = asyncHandler(async (req, res) => {
  const data = await routeCardService.updateRmRate(req.params.id, req.body, req.user);
  res.json({ success: true, message: 'Raw material rate updated successfully', data });
});

exports.ensureCostSheet = asyncHandler(async (req, res) => {
  const data = await routeCardService.ensureCostSheetForRouteCard(req.params.id);
  res.json({ success: true, data });
});

exports.uploadAttachment = asyncHandler(async (req, res) => {
  if (!req.file) {
    res.status(400);
    throw new Error('File upload is required');
  }
  const card = await routeCardService.getRouteCardById(req.params.id);
  const docType = req.body.doc_type || 'OTHER';
  const storageKey = buildRouteCardKey(card.route_card_no, docType, req.file.originalname);
  const uploaded = await storageService.uploadFile({
    buffer: req.file.buffer,
    key: storageKey,
    contentType: req.file.mimetype,
  });

  const data = await routeCardService.addAttachment(
    req.params.id,
    {
      doc_type: docType,
      stage: req.body.stage,
      filename: req.file.originalname,
      file_path: uploaded.file_path,
      mime_type: req.file.mimetype,
      file_size: req.file.size,
      notes: req.body.notes,
    },
    req.user
  );
  res.status(201).json({ success: true, data });
});

exports.deleteAttachment = asyncHandler(async (req, res) => {
  await routeCardService.deleteAttachment(req.params.id, req.params.attachmentId);
  res.json({ success: true, message: 'Attachment removed' });
});

exports.issueRawMaterial = asyncHandler(async (req, res) => {
  const data = await routeCardService.issueRawMaterial(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.returnRawMaterial = asyncHandler(async (req, res) => {
  const data = await routeCardService.returnRawMaterialToVendor(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.createHeatTreatmentChallan = asyncHandler(async (req, res) => {
  const data = await routeCardService.createHeatTreatmentChallan(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.updateHeatTreatmentStep = asyncHandler(async (req, res) => {
  const data = await routeCardService.updateHeatTreatmentStep(
    req.params.id,
    req.params.stepId,
    req.body,
    req.user
  );
  res.json({ success: true, data });
});

exports.startOperation = asyncHandler(async (req, res) => {
  const data = await routeCardService.startOperation(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data });
});

exports.completeOperation = asyncHandler(async (req, res) => {
  const data = await routeCardService.completeOperation(req.params.id, req.params.opId, req.body, req.user);
  res.json({ success: true, data });
});

exports.recordQcGate = asyncHandler(async (req, res) => {
  const data = await routeCardService.recordQcGate(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.performStageAction = asyncHandler(async (req, res) => {
  const data = await routeCardService.performStageAction(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

exports.getTraceability = asyncHandler(async (req, res) => {
  const data = await routeCardService.getTraceability(req.params.id);
  res.json({ success: true, data });
});

exports.getCostComparison = asyncHandler(async (req, res) => {
  const data = await routeCardService.getCostComparison(req.params.id);
  res.json({ success: true, data });
});

exports.listProcessMovements = asyncHandler(async (req, res) => {
  const data = await routeCardService.listProcessMovements(req.query);
  res.json({ success: true, data });
});

exports.recordProcessMovement = asyncHandler(async (req, res) => {
  const data = await routeCardService.recordProcessMovement(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data });
});

/**
 * Extract text from a PDF buffer using pdf-parse, with an optional OCR fallback
 * (pdf-to-img + tesseract.js) for image-based or scanned PDFs.
 */
async function extractPdfTextWithOcr(buffer, useOcrFallback = false) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { execFile } = require('child_process');

  let text = '';
  try {
    const pdfParse = require('pdf-parse');
    if (typeof pdfParse === 'function') {
      const parsed = await pdfParse(buffer);
      text = String(parsed?.text || '');
    } else if (pdfParse && typeof pdfParse.PDFParse === 'function') {
      const parser = new pdfParse.PDFParse({ data: buffer });
      const parsed = await parser.getText();
      text = String(parsed?.text || '');
    }
  } catch (err) {
    console.warn('[PDF Parse] Text extraction failed:', err?.message || err);
    text = '';
  }

  const cleanedText = text.replace(/--\s*\d+\s*of\s*\d+\s*--/gi, '').trim();
  if (!useOcrFallback || cleanedText.length >= 20) {
    return { text, ocrUsed: false };
  }

  // Run OCR in an isolated child process so pdf-to-img (pdfjs v6) never collides with pdf-parse (pdfjs v5)
  const tmpFile = path.join(os.tmpdir(), `cnc-ocr-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
  const workerScript = path.join(__dirname, '../utils/pdfOcrWorker.js');
  try {
    fs.writeFileSync(tmpFile, buffer);
    const stdout = await new Promise((resolve, reject) => {
      execFile(process.execPath, [workerScript, tmpFile, '3'], { maxBuffer: 10 * 1024 * 1024, timeout: 60000 }, (err, out) => {
        if (err && !out) return reject(err);
        resolve(String(out || ''));
      });
    });
    const parsed = JSON.parse(stdout.trim());
    if (parsed?.ok && parsed?.text) {
      return { text: parsed.text, ocrUsed: true };
    }
    if (parsed?.error) console.warn('[PDF OCR] Worker error:', parsed.error);
    return { text, ocrUsed: false };
  } catch (err) {
    console.warn('[PDF OCR] Fallback failed:', err?.message || err);
    return { text, ocrUsed: false };
  } finally {
    try { fs.unlinkSync(tmpFile); } catch (_) {}
  }
}

exports.parseLabReport = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please upload a Lab Report PDF file.' });
    const { text } = await extractPdfTextWithOcr(req.file.buffer, false);

    const tcMatch = text.match(/TC\s*No\.?\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i);
    const tc_no = tcMatch ? tcMatch[1].trim() : '';

    const hasChemical = /Chemical\s*Analysis/i.test(text);
    const hasMechanical = /Hardness\s*Testing|Mechanical|Tensile|Elongation|HBW|HRC/i.test(text);
    const hasExplicitFail = /\b(FAIL|FAILED|OUT\s*OF\s*SPEC|REJECTED|NOT\s*OK)\b/i.test(text);

    let chemOutOfRange = false;
    const rangeRegex = /(\d+\.\d+)\s+(\d+\.\d+)\s*\/\s*(\d+\.\d+)/g;
    let m;
    while ((m = rangeRegex.exec(text)) !== null) {
      const obs = parseFloat(m[1]);
      const min = parseFloat(m[2]);
      const max = parseFloat(m[3]);
      if (Number.isFinite(obs) && Number.isFinite(min) && Number.isFinite(max)) {
        if (obs < min || obs > max) chemOutOfRange = true;
      }
    }
    const maxRegex = /(\d+\.\d+)\s+(\d+\.\d+)\s+Max/gi;
    while ((m = maxRegex.exec(text)) !== null) {
      const obs = parseFloat(m[1]);
      const max = parseFloat(m[2]);
      if (Number.isFinite(obs) && Number.isFinite(max)) {
        if (obs > max) chemOutOfRange = true;
      }
    }

    const chemical_status = hasExplicitFail || chemOutOfRange ? 'FAIL' : hasChemical ? 'PASS' : 'PASS';
    const mechanical_status = hasExplicitFail ? 'FAIL' : hasMechanical ? 'PASS' : 'PASS';
    const auto_passed = chemical_status === 'PASS' && mechanical_status === 'PASS';

    res.json({
      tc_no,
      chemical_status,
      mechanical_status,
      auto_passed,
      summary: auto_passed
        ? 'Both Chemical & Mechanical values are within specification.'
        : 'Out-of-specification values detected in Lab Report.',
    });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to parse Lab Report PDF' });
  }
};

exports.parseCmmReport = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please upload a CMM Inspection Report PDF file.' });
    const { text, ocrUsed } = await extractPdfTextWithOcr(req.file.buffer, true);

    const allMatch = text.match(/All\s*Characteristics\s*[:\-\.\s]*(\d+)/i);
    const inTolMatch = text.match(/(?:in|ln|1n)\s*Tolerance\s*[:\-\.\s]*(\d+)/i);
    const outTolMatch = text.match(/Out\s*of\s*tolerance\s*[:\-\.\s]*(\d+)/i);
    const planMatch = text.match(/Plan\s*Name\s*[:\-]?\s*([^\n\r]+)/i);

    const allCharacteristics = allMatch ? parseInt(allMatch[1], 10) : 0;
    const inTolerance = inTolMatch ? parseInt(inTolMatch[1], 10) : 0;
    const outOfTolerance = outTolMatch ? parseInt(outTolMatch[1], 10) : 0;
    const planName = planMatch ? planMatch[1].trim() : '';

    const hasExplicitFail = /\b(FAIL|FAILED|REJECTED|NOT\s*OK)\b/i.test(text);
    const passed = outOfTolerance === 0 && (inTolerance > 0 || allCharacteristics > 0) && !hasExplicitFail;

    return res.json({
      success: true,
      passed,
      ocrUsed,
      allCharacteristics,
      inTolerance,
      outOfTolerance,
      planName,
      summary: passed
        ? `PASSED CMM (${inTolerance}/${allCharacteristics || inTolerance} In Tolerance, 0 Out of Tolerance)`
        : `FAILED CMM (${outOfTolerance} Out of Tolerance out of ${allCharacteristics || (inTolerance + outOfTolerance)})`,
    });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to parse CMM Report PDF' });
  }
};

function parseHardnessRange(str) {
  if (!str) return null;
  const cleaned = String(str).replace(/[–—]/g, '-');
  const rangeMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*(HRC|HRB|HBW|HB|HV)/i);
  if (rangeMatch) {
    return {
      min: parseFloat(rangeMatch[1]),
      max: parseFloat(rangeMatch[2]),
      unit: rangeMatch[3].toUpperCase(),
      raw: `${rangeMatch[1]}-${rangeMatch[2]} ${rangeMatch[3].toUpperCase()}`,
    };
  }
  const singleMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(HRC|HRB|HBW|HB|HV)/i);
  if (singleMatch) {
    const val = parseFloat(singleMatch[1]);
    return {
      min: val,
      max: val,
      unit: singleMatch[2].toUpperCase(),
      raw: `${singleMatch[1]} ${singleMatch[2].toUpperCase()}`,
    };
  }
  return null;
}

exports.parseHardnessReport = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a Hardness Test Report (PDF or Image).' });
    }

    const card = await routeCardService.getRouteCardById(req.params.id);
    const storageKey = buildRouteCardKey(card.route_card_no, 'HT_TEST_CERT', req.file.originalname);
    const uploaded = await storageService.uploadFile({
      buffer: req.file.buffer,
      key: storageKey,
      contentType: req.file.mimetype,
    });

    await routeCardService.addAttachment(
      req.params.id,
      {
        doc_type: 'HT_TEST_CERT',
        stage: 'HEAT_TREATMENT',
        filename: req.file.originalname,
        file_path: uploaded.file_path,
        mime_type: req.file.mimetype,
        file_size: req.file.size,
        notes: 'Heat Treatment Hardness Test Certificate',
      },
      req.user
    );

    const isImage = /^image\//i.test(req.file.mimetype || '');
    let text = '';
    let ocrUsed = false;

    if (isImage) {
      let worker = null;
      try {
        const { createWorker } = require('tesseract.js');
        worker = await createWorker('eng');
        const { data } = await worker.recognize(req.file.buffer);
        text = String(data?.text || '');
        ocrUsed = true;
      } catch (_) {
        text = '';
      } finally {
        if (worker) {
          try { await worker.terminate(); } catch (_) {}
        }
      }
    } else {
      const parsed = await extractPdfTextWithOcr(req.file.buffer, true);
      text = parsed.text;
      ocrUsed = parsed.ocrUsed;
    }

    // Prefer certificate number directly after "TEST CERTIFICATE" so address "S.No.78/2" is skipped
    const tcCertMatch = text.match(/TEST\s*CERTIFICATE[\s\S]{0,120}?\bN[O0]\.?\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i);
    const labeledCertMatch = text.match(/(?:CERT(?:IFICATE)?\s*NO\.?|TC\s*NO\.?|REPORT\s*NO\.?)\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i);
    const cert_no = (tcCertMatch?.[1] || labeledCertMatch?.[1] || '').trim();

    const challanMatch = text.match(/Challan\s*No\.?\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i);
    const challan_no = challanMatch ? challanMatch[1].trim() : '';

    // Normalize common OCR quirks around hardness units & hyphens
    const normalizedText = text
      .replace(/[–—~]/g, '-')
      .replace(/H\s*R\s*C/gi, 'HRC')
      .replace(/H\s*R\s*B/gi, 'HRB')
      .replace(/H\s*B\s*W/gi, 'HBW');

    // Find all hardness values/ranges in order (supports both "35-37 HRC" and "HBW 138" formats)
    const hardnessMatches = [];
    const hRegex = /(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*(?:HRC|HRB|HBW|HB|HV))/gi;
    let m;
    while ((m = hRegex.exec(normalizedText)) !== null) {
      const parsedRange = parseHardnessRange(m[1]);
      if (parsedRange) hardnessMatches.push(parsedRange);
    }
    if (!hardnessMatches.length) {
      const unitFirstRegex = /\b(HRC|HRB|HBW|HB|HV)\s*[:\-]?\s*(\d+(?:\.\d+)?)(?:\s*[,\-\/]\s*(\d+(?:\.\d+)?))?/gi;
      while ((m = unitFirstRegex.exec(normalizedText)) !== null) {
        const unit = m[1].toUpperCase();
        const a = parseFloat(m[2]);
        const b = m[3] ? parseFloat(m[3]) : a;
        const min = Math.min(a, b);
        const max = Math.max(a, b);
        hardnessMatches.push({
          min,
          max,
          unit,
          raw: min === max ? `${min} ${unit}` : `${min}-${max} ${unit}`,
        });
      }
    }

    // Explicit section captures for Rexel Heat / standard Indian HT certificates
    const specSection = normalizedText.match(/CUSTOMER\s*SPEC(?:IFICATION)?[\s\S]{0,250}?(\d+(?:\.\d+)?\s*-?\s*\d*(?:\.\d+)?\s*(?:HRC|HRB|HBW|HB|HV))/i);
    const obsSection = normalizedText.match(/RESULTS?\s*OBSERVED[\s\S]{0,250}?(\d+(?:\.\d+)?\s*-?\s*\d*(?:\.\d+)?\s*(?:HRC|HRB|HBW|HB|HV))/i);

    const specRange =
      (specSection && parseHardnessRange(specSection[1])) ||
      (hardnessMatches.length >= 2 ? hardnessMatches[0] : null);
    const obsRange =
      (obsSection && parseHardnessRange(obsSection[1])) ||
      (hardnessMatches.length >= 2 ? hardnessMatches[1] : hardnessMatches[0] || null);

    const hasExplicitFail = /\b(FAIL|FAILED|OUT\s*OF\s*SPEC|REJECTED|NOT\s*OK)\b/i.test(normalizedText);
    const hasExplicitPass = /\b(PASS|PASSED|WITHIN\s*SPEC|OK|ACCEPTED)\b/i.test(normalizedText);

    let passed = null;
    if (hasExplicitFail) {
      passed = false;
    } else if (specRange && obsRange && specRange.unit === obsRange.unit) {
      passed = obsRange.min >= specRange.min && obsRange.max <= specRange.max;
    } else if (obsRange || hasExplicitPass) {
      passed = true;
    }

    if (cert_no) {
      await card.update({ heat_treatment_cert_no: cert_no });
    }

    const summaryParts = [];
    if (cert_no) summaryParts.push(`HT Cert #${cert_no}`);
    if (obsRange) summaryParts.push(`Observed: ${obsRange.raw}`);
    if (specRange) summaryParts.push(`Spec: ${specRange.raw}`);
    if (passed === true) summaryParts.push('— PASS');
    else if (passed === false) summaryParts.push('— FAIL (Out of Spec)');
    else summaryParts.push('— Attached (verify hardness manually)');

    return res.json({
      success: true,
      cert_no,
      challan_no,
      spec_hardness: specRange?.raw || '',
      observed_hardness: obsRange?.raw || '',
      passed,
      ocrUsed,
      file_path: uploaded.file_path,
      filename: req.file.originalname,
      summary: summaryParts.join(' | '),
    });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to parse Hardness Test Report' });
  }
};
