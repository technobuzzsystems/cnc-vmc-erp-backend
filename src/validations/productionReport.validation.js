const path = require('path');

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'text/plain',
  'application/octet-stream',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.lst', '.txt']);

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

const ERROR_CODES = {
  INVALID_FILE_TYPE: 'INVALID_FILE_TYPE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  PDF_EXTRACTION_FAILED: 'PDF_EXTRACTION_FAILED',
  OCR_FAILED: 'OCR_FAILED',
  REPORT_FORMAT_NOT_RECOGNIZED: 'REPORT_FORMAT_NOT_RECOGNIZED',
  NO_PRODUCTION_DATA_FOUND: 'NO_PRODUCTION_DATA_FOUND',
};

function validateProductionReportUpload(file) {
  const errors = [];

  if (!file) {
    errors.push({ code: ERROR_CODES.INVALID_FILE_TYPE, message: 'File is required' });
    return errors;
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    errors.push({
      code: ERROR_CODES.FILE_TOO_LARGE,
      message: `File exceeds maximum size of ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB`,
    });
  }

  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    errors.push({
      code: ERROR_CODES.INVALID_FILE_TYPE,
      message: `Invalid file extension. Allowed: ${[...ALLOWED_EXTENSIONS].join(', ')}`,
    });
  }

  if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
    // Some browsers send empty/odd MIME — soft-fail only when extension is also invalid
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      errors.push({
        code: ERROR_CODES.INVALID_FILE_TYPE,
        message: `Invalid MIME type. Allowed: application/pdf, image/png, image/jpeg`,
      });
    }
  }

  return errors;
}

function validateConfirmPayload(data) {
  const errors = [];
  if (!data || typeof data !== 'object') {
    errors.push('Request body is required');
    return errors;
  }

  const material = data.material || {};
  const production = data.production || {};

  if (!material.materialName || !String(material.materialName).trim()) {
    errors.push('material.materialName is required');
  }
  if (material.thickness == null || material.thickness === '') {
    errors.push('material.thickness is required');
  }
  if (material.sheetSize?.length == null || material.sheetSize?.width == null) {
    errors.push('material.sheetSize length and width are required');
  }
  if (production.cutLength == null || production.cutLength === '') {
    errors.push('production.cutLength is required');
  }
  if (production.punchNum == null || production.punchNum === '') {
    errors.push('production.punchNum is required');
  }

  return errors;
}

module.exports = {
  ALLOWED_MIME_TYPES,
  ALLOWED_EXTENSIONS,
  MAX_FILE_SIZE_BYTES,
  ERROR_CODES,
  validateProductionReportUpload,
  validateConfirmPayload,
};
