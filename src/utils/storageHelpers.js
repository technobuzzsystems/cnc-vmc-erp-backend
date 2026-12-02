const ATTACHMENT_FOLDER = {
  DXF: 'cutting',
  DWG: 'cutting',
  NC: 'cutting',
  NCEX: 'cutting',
  PRODUCTION_REPORT: 'production',
  CUSTOMER_DRAWING: 'bending',
  CUSTOMER_PO: 'customer',
  PART_QUANTITY_PDF: 'part-quantity',
};

function sanitizeFilename(filename) {
  const base = String(filename || 'file').split(/[/\\]/).pop() || 'file';
  return base.replace(/[^\w.\-() ]+/g, '_');
}

function buildJobCardKey(jobNumber, attachmentType, originalFilename) {
  const folder = ATTACHMENT_FOLDER[String(attachmentType || '').toUpperCase()] || 'other';
  const safeName = sanitizeFilename(originalFilename);
  return `job-cards/${jobNumber}/${folder}/${Date.now()}-${safeName}`;
}

function buildInquiryDrawingKey(inquiryId, originalFilename) {
  const inquiryPart = inquiryId ? `inquiry-${inquiryId}` : 'unlinked';
  const safeName = sanitizeFilename(originalFilename);
  return `inquiries/${inquiryPart}/drawings/${Date.now()}-${safeName}`;
}

function isS3StorageKey(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  if (filePath.startsWith('http://') || filePath.startsWith('https://')) return false;
  if (filePath.startsWith('/uploads/')) return false;
  return filePath.startsWith('job-cards/') || filePath.startsWith('inquiries/');
}

function isLocalUploadPath(filePath) {
  return Boolean(filePath && filePath.startsWith('/uploads/'));
}

module.exports = {
  ATTACHMENT_FOLDER,
  sanitizeFilename,
  buildJobCardKey,
  buildInquiryDrawingKey,
  isS3StorageKey,
  isLocalUploadPath,
};
