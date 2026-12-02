const { ProductionReport, JobCard, JobCardAttachment, sequelize } = require('../models');
const { Op } = require('sequelize');
const storageService = require('./storage.service');
const { parseProductionReportFile, finalizeParsedFields } = require('./productionReportParser.service');
const { generateFlatCode } = require('../utils/codeHelpers');
const normalizer = require('./productionReportNormalizer.service');

const { parseSheetSize } = require('../utils/sheetInventoryHelpers');

const PRODUCTION_ATTACHMENT_TYPES = ['PRODUCTION_REPORT', 'NESTING_REPORT'];

function isStoredCuttingSizeValid(sheetSize, cuttingSize) {
  const sheet = sheetSize?.trim();
  const cutting = cuttingSize?.trim();
  if (!sheet || !cutting) {
    return false;
  }

  const sheetParsed = parseSheetSize(sheet);
  const cuttingParsed = parseSheetSize(cutting);
  if (sheetParsed.error || cuttingParsed.error) {
    return false;
  }

  if (cuttingParsed.length_mm < 10 || cuttingParsed.width_mm < 10) {
    return false;
  }

  if (
    cuttingParsed.length_mm === sheetParsed.length_mm
    && cuttingParsed.width_mm === sheetParsed.width_mm
  ) {
    return false;
  }

  return true;
}

async function findProductionReportAttachment(jobCardId) {
  const attachment = await JobCardAttachment.findOne({
    where: {
      job_card_id: jobCardId,
      attachment_type: { [Op.in]: PRODUCTION_ATTACHMENT_TYPES },
    },
    order: [['created_at', 'DESC']],
  });
  if (attachment) {
    return attachment;
  }
  return JobCardAttachment.findOne({
    where: {
      job_card_id: jobCardId,
      filename: { [Op.iLike]: '%.lst' },
    },
    order: [['created_at', 'DESC']],
  });
}

function buildReportPayload(parsed, jobCard, meta = {}) {
  const fromData = parsed?.data ? normalizer.toLegacyFields(parsed.data) : parsed;
  const parsedDate = fromData.build_time ? new Date(fromData.build_time) : new Date();
  const safeBuildTime = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  return {
    build_time: normalizer.parseReportDate(fromData.build_time) || new Date(),
    trade_name: fromData.trade_name || 'LASER ERP',
    job_num: fromData.job_num || jobCard.job_number,
    client_name: fromData.client_name || null,
    plate_num: fromData.plate_num || null,
    material_name: fromData.material_name || jobCard.material_name,
    thickness: fromData.thickness || `${jobCard.thickness_mm}mm`,
    sheet_size: fromData.sheet_size || fromData.cutting_size,
    cutting_size: fromData.cutting_size || null,
    num_of_sheets: fromData.num_of_sheets != null ? fromData.num_of_sheets : 1,
    utilization_rate: fromData.utilization_rate ?? null,
    scrap_rate: fromData.scrap_rate ?? null,
    waste_weight_kg: fromData.waste_weight_kg ?? null,
    cut_length_m: fromData.cut_length_m,
    punch_num: fromData.punch_num ?? 0,
    cutting_time_seconds: fromData.cutting_time_seconds || 0,
    punch_time_seconds: fromData.punch_time_seconds || 0,
    total_time_seconds: fromData.total_time_seconds || 0,
    sheet_price: fromData.sheet_price || 0,
    cutting_price: fromData.cutting_price || 0,
    working_price: fromData.working_price || 0,
    punch_price: fromData.punch_total_price ?? fromData.punch_price ?? fromData.punch_unit_price ?? 0,
    total_price: fromData.total_price || 0,
    parsing_method: meta.parsingMethod || parsed?.parsingMethod || null,
    parsing_status: meta.parsingStatus || 'PARSED',
    original_filename: meta.originalFilename || null,
    file_mime_type: meta.mimeType || null,
    source_file_path: meta.sourceFilePath || null,
    attachment_id: meta.attachmentId || null,
    raw_extracted_text: meta.rawText ? String(meta.rawText).slice(0, 20000) : null,
    parsed_payload: parsed?.data || null,
    field_confidence: parsed?.confidence || null,
  };
}

function isCompleteParsedReport(parsed) {
  const legacy = parsed?.data ? normalizer.toLegacyFields(parsed.data) : parsed;
  const hasSize = Boolean(legacy?.sheet_size || legacy?.cutting_size);
  return Boolean(hasSize && legacy?.cut_length_m != null);
}

function parseCuttingSizeMm(value) {
  const match = String(value || '').match(/(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const length = Number(match[1]);
  const width = Number(match[2]);
  if (!Number.isFinite(length) || !Number.isFinite(width) || length < 10 || width < 10) {
    return null;
  }
  return { length, width };
}

async function applyCuttingSizeToJobCard(jobCardId, cuttingSize, transaction = null) {
  const parsed = parseCuttingSizeMm(cuttingSize);
  if (!parsed) return;
  await JobCard.update({
    part_length_mm: parsed.length,
    part_width_mm: parsed.width,
  }, { where: { id: jobCardId }, transaction });
}

async function saveProductionReportRecord(jobCardId, parsed, jobCard, meta = {}, transaction = null) {
  const payload = buildReportPayload(parsed, jobCard, meta);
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

async function ensureProductionReportFromAttachment(jobCardId, { forceReparse = false } = {}) {
  const parsedJobCardId = parseInt(jobCardId, 10);
  if (Number.isNaN(parsedJobCardId)) {
    return { report: null, error: 'Invalid job card ID' };
  }

  if (!forceReparse) {
    const existing = await ProductionReport.findOne({ where: { job_card_id: parsedJobCardId } });
    if (existing?.cut_length_m != null && existing?.punch_num != null) {
      return { report: existing, source: 'database' };
    }
  }

  const attachment = await findProductionReportAttachment(parsedJobCardId);
  if (!attachment) {
    return {
      report: null,
      error: 'Upload a production report (PDF or PNG) on the job card before calculating costs.',
    };
  }

  let buffer;
  try {
    buffer = await storageService.getFileBuffer(attachment.file_path);
  } catch (error) {
    return { report: null, error: `Failed to read production report file: ${error.message}` };
  }

  const parsed = await parseProductionReportFile(buffer, attachment.filename);

  // If the uploaded report is an image/PDF (e.g. post-cutting Manufacturing Order sheet)
  // and a .lst file is also attached to this job card, merge part dimensions & missing metrics from .lst
  if (parsed?.data && !String(attachment.filename || '').toLowerCase().endsWith('.lst')) {
    try {
      const lstAttachment = await JobCardAttachment.findOne({
        where: {
          job_card_id: parsedJobCardId,
          filename: { [Op.iLike]: '%.lst' },
        },
        order: [['created_at', 'DESC']],
      });
      if (lstAttachment && lstAttachment.id !== attachment.id) {
        const lstBuffer = await storageService.getFileBuffer(lstAttachment.file_path);
        const lstParsed = await parseProductionReportFile(lstBuffer, lstAttachment.filename);
        if (lstParsed?.data) {
          if (!parsed.data.parts?.length && lstParsed.data.parts?.length) {
            parsed.data.parts = lstParsed.data.parts;
            parsed.data.totalParts = lstParsed.data.totalParts;
          }
          if (!parsed.data.material?.materialName && lstParsed.data.material?.materialName) {
            parsed.data.material.materialName = lstParsed.data.material.materialName;
          }
          if (parsed.data.production?.scrapRate == null && lstParsed.data.production?.scrapRate != null) {
            parsed.data.production.scrapRate = lstParsed.data.production.scrapRate;
            parsed.data.production.utilization = lstParsed.data.production.utilization;
          }
          if (parsed.data.production?.punchNum == null && lstParsed.data.production?.punchNum != null) {
            parsed.data.production.punchNum = lstParsed.data.production.punchNum;
          }
        }
      }
    } catch (_err) {
      // Ignore fallback enrichment errors
    }
  }

  const jobCard = await JobCard.findByPk(parsedJobCardId, {
    attributes: ['id', 'job_number', 'material_name', 'thickness_mm', 'customer_id'],
  });
  if (!jobCard) {
    return { report: null, error: 'Job card not found' };
  }

  const meta = {
    parsingMethod: parsed.parsingMethod,
    parsingStatus: parsed.error ? 'PARTIAL' : 'PARSED',
    originalFilename: attachment.filename,
    sourceFilePath: attachment.file_path,
    attachmentId: attachment.id,
    rawText: parsed.rawText,
  };

  const legacy = parsed?.data ? normalizer.toLegacyFields(parsed.data) : parsed;
  const usable = isCompleteParsedReport(parsed)
    || Boolean(
      (legacy?.cut_length_m != null)
      && (legacy?.sheet_size || legacy?.cutting_size)
    );

  if (parsed.error && !usable) {
    return {
      report: null,
      error: parsed.error,
      code: parsed.code,
      attachment_id: attachment.id,
      rawTextPreview: parsed.rawTextPreview,
      partial: parsed.partial || legacy,
      data: parsed.data || null,
      confidence: parsed.confidence || null,
    };
  }

  const parsedForSave = parsed.error
    ? { ...legacy, ...parsed, data: parsed.data }
    : parsed;

  try {
    const report = await sequelize.transaction(async (transaction) => {
      const saved = await saveProductionReportRecord(parsedJobCardId, parsedForSave, jobCard, meta, transaction);
      const savedLegacy = parsed?.data ? normalizer.toLegacyFields(parsed.data) : (legacy || {});

      await applyCuttingSizeToJobCard(
        parsedJobCardId,
        savedLegacy.cutting_size || saved.cutting_size,
        transaction,
      );

      return saved;
    });

    return {
      report,
      source: 'attachment',
      attachment_id: attachment.id,
      data: parsed.data || null,
      confidence: parsed.confidence || null,
      parsingMethod: parsed.parsingMethod,
      warning: parsed.error || null,
    };
  } catch (error) {
    return {
      report: null,
      error: error.message,
      code: error.code || 'PRODUCTION_REPORT_SAVE_FAILED',
      attachment_id: attachment.id,
      data: parsed.data || null,
      confidence: parsed.confidence || null,
      partial: parsed.partial || legacy,
    };
  }
}

async function saveProductionReportMetrics(jobCardId, metrics, reqUser = null) {
  const parsedJobCardId = parseInt(jobCardId, 10);
  const jobCard = await JobCard.findByPk(parsedJobCardId, {
    attributes: ['id', 'job_number', 'material_name', 'thickness_mm'],
  });
  if (!jobCard) {
    return null;
  }

  const sheetSize = metrics.sheet_size?.trim()
    || (metrics.material?.sheetSize
      ? normalizer.formatSheetSize(metrics.material.sheetSize)
      : null);

  const parsed = {
    sheet_size: sheetSize,
    cut_length_m: metrics.cut_length_m != null
      ? Number(metrics.cut_length_m)
      : (metrics.production?.cutLength != null ? Number(metrics.production.cutLength) : null),
    punch_num: metrics.punch_num != null && metrics.punch_num !== ''
      ? Math.round(Number(metrics.punch_num))
      : (metrics.production?.punchNum != null ? Math.round(Number(metrics.production.punchNum)) : null),
    thickness: metrics.thickness?.trim()
      || (metrics.material?.thickness != null ? `${metrics.material.thickness}mm` : `${jobCard.thickness_mm}mm`),
    num_of_sheets: metrics.num_of_sheets != null
      ? parseInt(metrics.num_of_sheets, 10)
      : (metrics.material?.numOfSheet != null ? parseInt(metrics.material.numOfSheet, 10) : 1),
    material_name: metrics.material_name?.trim()
      || metrics.material?.materialName?.trim()
      || jobCard.material_name,
    cutting_size: metrics.cutting_size?.trim()
      || (metrics.material?.cuttingSize ? normalizer.formatSheetSize(metrics.material.cuttingSize) : null),
    plate_num: metrics.plate_num?.trim() || metrics.plateName?.trim() || null,
  };

  parsed.sheet_size = parsed.sheet_size || parsed.cutting_size;

  if (!isCompleteParsedReport(parsed)) {
    throw new Error('Cutting size, CutLength, and PunchNum are required.');
  }

  if (parsed.punch_num == null) {
    parsed.punch_num = 0;
  }

  return sequelize.transaction(async (transaction) => {
    const report = await saveProductionReportRecord(parsedJobCardId, parsed, jobCard, {
      parsingStatus: 'CONFIRMED',
    }, transaction);

    await applyCuttingSizeToJobCard(parsedJobCardId, parsed.cutting_size || parsed.sheet_size, transaction);

    return report;
  });
}

module.exports = {
  PRODUCTION_ATTACHMENT_TYPES,
  findProductionReportAttachment,
  ensureProductionReportFromAttachment,
  saveProductionReportMetrics,
  isCompleteParsedReport,
  isStoredCuttingSizeValid,
  buildReportPayload,
  finalizeParsedFields,
};

