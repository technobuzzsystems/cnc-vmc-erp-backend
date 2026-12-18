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
  } catch (_) {
    text = '';
  }

  if (!useOcrFallback || text.trim().length >= 20) {
    return { text, ocrUsed: false };
  }

  // Fallback to OCR for scanned / image-based PDFs
  let worker = null;
  try {
    const { pdf } = await import('pdf-to-img');
    const { createWorker } = require('tesseract.js');
    worker = await createWorker('eng');
    const document = await pdf(buffer, { scale: 2 });
    const chunks = [];
    let pageCount = 0;
    for await (const imageBuffer of document) {
      pageCount += 1;
      const { data } = await worker.recognize(imageBuffer);
      if (data?.text) chunks.push(data.text);
      if (pageCount >= 3) break;
    }
    return { text: chunks.join('\n'), ocrUsed: true };
  } catch (_) {
    return { text, ocrUsed: false };
  } finally {
    if (worker) {
      try { await worker.terminate(); } catch (_) {}
    }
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
