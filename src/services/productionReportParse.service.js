const { ProductionReport, JobCard, JobCardAttachment, Customer, sequelize } = require('../models');
const storageService = require('./storage.service');
const { buildJobCardKey, sanitizeFilename } = require('../utils/storageHelpers');
const { generateFlatCode } = require('../utils/codeHelpers');
const { parseProductionReportFile } = require('./productionReportParser.service');
const normalizer = require('./productionReportNormalizer.service');
const {
  validateProductionReportUpload,
  validateConfirmPayload,
  ERROR_CODES,
} = require('../validations/productionReport.validation');

function userFriendlyError(code, fallback) {
  const messages = {
    [ERROR_CODES.INVALID_FILE_TYPE]: 'Please upload a PDF, JPG, or PNG production report.',
    [ERROR_CODES.FILE_TOO_LARGE]: 'The file is too large. Maximum size is 25MB.',
    [ERROR_CODES.PDF_EXTRACTION_FAILED]: 'Could not read the PDF. Try exporting again or upload a PNG screenshot.',
    [ERROR_CODES.OCR_FAILED]: 'Could not read text from the scanned report. Try a clearer scan or PDF export.',
    [ERROR_CODES.REPORT_FORMAT_NOT_RECOGNIZED]: 'This file does not look like a Laser ERP Production Report.',
    [ERROR_CODES.NO_PRODUCTION_DATA_FOUND]: 'Could not find production data in the report. Please review and enter values manually.',
  };
  return messages[code] || fallback || 'Failed to parse production report.';
}

function mapConfirmToLegacy(data) {
  return normalizer.toLegacyFields(data);
}

function buildDbPayloadFromReport(reportData, meta = {}) {
  const legacy = mapConfirmToLegacy(reportData);
  return {
    build_time: legacy.build_time ? new Date(legacy.build_time) : new Date(),
    trade_name: legacy.trade_name || 'LASER ERP',
    job_num: legacy.job_num || meta.jobNumber || null,
    client_name: legacy.client_name || meta.clientName || null,
    plate_num: legacy.plate_num || null,
    material_name: legacy.material_name || meta.materialName || 'UNKNOWN',
    thickness: legacy.thickness || (meta.thicknessMm != null ? `${meta.thicknessMm}mm` : '0mm'),
    sheet_size: legacy.sheet_size || '0 x 0',
    cutting_size: legacy.cutting_size || null,
    num_of_sheets: legacy.num_of_sheets != null ? legacy.num_of_sheets : 1,
    utilization_rate: legacy.utilization_rate,
    scrap_rate: legacy.scrap_rate,
    waste_weight_kg: legacy.waste_weight_kg,
    cut_length_m: legacy.cut_length_m != null ? legacy.cut_length_m : 0,
    cutting_time_seconds: legacy.cutting_time_seconds || 0,
    punch_num: legacy.punch_num != null ? legacy.punch_num : 0,
    punch_time_seconds: legacy.punch_time_seconds || 0,
    total_time_seconds: legacy.total_time_seconds || 0,
    sheet_price: legacy.sheet_price || 0,
    cutting_price: legacy.cutting_price || 0,
    working_price: legacy.working_price || 0,
    punch_price: legacy.punch_price || 0,
    total_price: legacy.total_price || 0,
    parsing_method: meta.parsingMethod || null,
    parsing_status: meta.parsingStatus || 'PARSED',
    original_filename: meta.originalFilename || null,
    file_mime_type: meta.mimeType || null,
    source_file_path: meta.sourceFilePath || null,
    attachment_id: meta.attachmentId || null,
    raw_extracted_text: meta.rawText ? String(meta.rawText).slice(0, 20000) : null,
    parsed_payload: reportData || null,
    field_confidence: meta.confidence || null,
    created_by: meta.createdBy || null,
  };
}

async function upsertParsedReport(jobCardId, reportData, meta, transaction = null) {
  const payload = buildDbPayloadFromReport(reportData, meta);
  const existing = await ProductionReport.findOne({
    where: { job_card_id: jobCardId },
    transaction,
  });

  if (existing) {
    await existing.update(payload, { transaction });
    return existing;
  }

  return ProductionReport.create({
    report_code: await generateFlatCode(ProductionReport, 'report_code', 'PRD'),
    job_card_id: jobCardId,
    ...payload,
  }, { transaction });
}

async function storeAttachment(jobCard, file, reqUser) {
  const storageKey = buildJobCardKey(jobCard.job_number, 'PRODUCTION_REPORT', file.originalname);
  const uploaded = await storageService.uploadFile({
    buffer: file.buffer,
    key: storageKey,
    contentType: file.mimetype,
  });

  const attachment = await JobCardAttachment.create({
    job_card_id: jobCard.id,
    attachment_type: 'PRODUCTION_REPORT',
    filename: sanitizeFilename(file.originalname),
    file_path: uploaded.file_path,
    file_size: uploaded.size,
    uploaded_by: reqUser?.id || null,
  });

  return attachment;
}

/**
 * Parse an uploaded Production Report.
 * Optionally associates with a job card (stores file in S3 + draft report).
 * Never auto-confirms — user must review and call confirm.
 */
async function parseUploadedReport(file, { jobCardId = null, reqUser = null, persistDraft = true } = {}) {
  const validationErrors = validateProductionReportUpload(file);
  if (validationErrors.length > 0) {
    const first = validationErrors[0];
    const error = new Error(first.message);
    error.code = first.code;
    error.status = 400;
    throw error;
  }

  let jobCard = null;
  let attachment = null;

  if (jobCardId != null && jobCardId !== '') {
    const parsedId = parseInt(jobCardId, 10);
    if (Number.isNaN(parsedId)) {
      const error = new Error('A valid job_card_id is required');
      error.status = 400;
      throw error;
    }

    jobCard = await JobCard.findByPk(parsedId, {
      attributes: ['id', 'job_number', 'material_name', 'thickness_mm', 'customer_id'],
      include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name'] }],
    });
    if (!jobCard) {
      const error = new Error('Job Card not found');
      error.status = 404;
      throw error;
    }

    attachment = await storeAttachment(jobCard, file, reqUser);
  }

  const parsed = await parseProductionReportFile(file.buffer, file.originalname);

  if (parsed.error && !parsed.data) {
    const error = new Error(userFriendlyError(parsed.code, parsed.error));
    error.code = parsed.code || ERROR_CODES.NO_PRODUCTION_DATA_FOUND;
    error.status = 400;
    error.rawTextPreview = parsed.rawTextPreview;
    throw error;
  }

  const reportData = parsed.data || normalizer.createEmptyReport();
  let report = null;

  if (jobCard && persistDraft) {
    report = await upsertParsedReport(jobCard.id, reportData, {
      parsingMethod: parsed.parsingMethod,
      parsingStatus: parsed.error ? 'PARSED' : 'PARSED',
      originalFilename: sanitizeFilename(file.originalname),
      mimeType: file.mimetype,
      sourceFilePath: attachment?.file_path || null,
      attachmentId: attachment?.id || null,
      rawText: parsed.rawText,
      confidence: parsed.confidence,
      createdBy: reqUser?.id,
      jobNumber: jobCard.job_number,
      clientName: jobCard.customer?.company_name || jobCard.customer?.name,
      materialName: jobCard.material_name,
      thicknessMm: jobCard.thickness_mm,
    });
  }

  return {
    data: reportData,
    confidence: parsed.confidence || {},
    lowConfidenceFields: parsed.lowConfidenceFields || [],
    parsingMethod: parsed.parsingMethod || null,
    parsingStatus: 'PARSED',
    warning: parsed.error || null,
    code: parsed.code || null,
    rawTextPreview: parsed.rawTextPreview || null,
    attachment: attachment
      ? {
          id: attachment.id,
          filename: attachment.filename,
          file_path: attachment.file_path,
          file_size: attachment.file_size,
        }
      : null,
    reportId: report?.id || null,
    jobCardId: jobCard?.id || null,
  };
}

async function confirmParsedReport(jobCardId, body, reqUser) {
  const parsedId = parseInt(jobCardId, 10);
  if (Number.isNaN(parsedId)) {
    const error = new Error('A valid job card ID is required');
    error.status = 400;
    throw error;
  }

  const errors = validateConfirmPayload(body?.data || body);
  if (errors.length > 0) {
    const error = new Error(errors.join(', '));
    error.status = 400;
    throw error;
  }

  const jobCard = await JobCard.findByPk(parsedId, {
    attributes: ['id', 'job_number', 'material_name', 'thickness_mm', 'customer_id'],
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'company_name'] }],
  });
  if (!jobCard) {
    const error = new Error('Job Card not found');
    error.status = 404;
    throw error;
  }

  const reportData = body?.data || body;
  const existing = await ProductionReport.findOne({ where: { job_card_id: parsedId } });
  const legacy = normalizer.toLegacyFields(reportData);

  const report = await sequelize.transaction(async (transaction) => {
    const saved = await upsertParsedReport(parsedId, reportData, {
      parsingMethod: body?.parsingMethod || existing?.parsing_method || null,
      parsingStatus: 'CONFIRMED',
      originalFilename: body?.originalFilename || existing?.original_filename || null,
      mimeType: body?.fileMimeType || existing?.file_mime_type || null,
      sourceFilePath: body?.sourceFilePath || existing?.source_file_path || null,
      attachmentId: body?.attachmentId || existing?.attachment_id || null,
      rawText: existing?.raw_extracted_text || null,
      confidence: body?.confidence || existing?.field_confidence || null,
      createdBy: existing?.created_by || reqUser?.id || null,
      jobNumber: reportData.jobNo || jobCard.job_number,
      clientName: reportData.clientName || jobCard.customer?.company_name || jobCard.customer?.name,
      materialName: jobCard.material_name,
      thicknessMm: jobCard.thickness_mm,
    }, transaction);

    return saved;
  });

  return {
    report,
    data: reportData,
    parsingStatus: 'CONFIRMED',
  };
}

module.exports = {
  parseUploadedReport,
  confirmParsedReport,
  userFriendlyError,
  buildDbPayloadFromReport,
  ERROR_CODES,
};
