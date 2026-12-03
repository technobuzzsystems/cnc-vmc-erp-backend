const ATTACHMENT_FOLDER = {
  CUSTOMER_PO: 'customer-po',
  DRAWING_CAD: 'drawings',
  DRAWING_STEP: 'drawings',
  RM_TEST_CERT: 'rm-certs',
  HT_TEST_CERT: 'heat-treatment',
  COATING_CHALLAN: 'coating',
  QC_REPORT: 'qc',
  FINAL_INSPECTION_CERT: 'final-qc',
  DISPATCH_DOC: 'dispatch',
  OTHER: 'other',
};

function sanitizeFilename(filename) {
  const base = String(filename || 'file').split(/[/\\]/).pop() || 'file';
  return base.replace(/[^\w.\-() ]+/g, '_');
}

function buildRouteCardKey(routeCardNo, docType, originalFilename) {
  const folder = ATTACHMENT_FOLDER[String(docType || '').toUpperCase()] || 'other';
  const safeName = sanitizeFilename(originalFilename);
  return `route-cards/${routeCardNo}/${folder}/${Date.now()}-${safeName}`;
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
  return filePath.startsWith('route-cards/') || filePath.startsWith('inquiries/');
}

function isLocalUploadPath(filePath) {
  return Boolean(filePath && filePath.startsWith('/uploads/'));
}

module.exports = {
  ATTACHMENT_FOLDER,
  sanitizeFilename,
  buildRouteCardKey,
  buildInquiryDrawingKey,
  isS3StorageKey,
  isLocalUploadPath,
};
