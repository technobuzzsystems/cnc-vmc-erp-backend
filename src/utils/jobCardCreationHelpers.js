const ATTACHMENT_TYPES = ['DXF', 'DWG', 'NCE', 'NCEX', 'PRODUCTION_REPORT', 'CUSTOMER_DRAWING', 'CUSTOMER_PO', 'PART_QUANTITY_PDF', 'BENDING_DRAWING'];
const CUTTING_RELEASE_ATTACHMENT_TYPES = ['NCE', 'NCEX'];
const PRODUCTION_REPORT_ATTACHMENT_TYPES = ['PRODUCTION_REPORT', 'NESTING_REPORT'];

const ATTACHMENT_EXTENSIONS = {
  DXF: ['.dxf'],
  DWG: ['.dwg'],
  NCE: ['.nce'],
  NCEX: ['.ncex'],
  PRODUCTION_REPORT: ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.lst', '.txt'],
  NESTING_REPORT: ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.lst', '.txt'],
  CUSTOMER_DRAWING: ['.pdf', '.dxf', '.dwg', '.png', '.jpg', '.jpeg', '.lst', '.txt'],
  CUSTOMER_PO: ['.pdf'],
  PART_QUANTITY_PDF: ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif'],
  BENDING_DRAWING: ['.pdf', '.dxf', '.dwg', '.png', '.jpg', '.jpeg'],
};

function getFilenameExtension(filename) {
  const base = String(filename || '').split(/[/\\]/).pop() || '';
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot).toLowerCase() : '';
}

function assertAttachmentExtension(type, filename) {
  const allowed = ATTACHMENT_EXTENSIONS[String(type || '').trim().toUpperCase()];
  if (!allowed || !allowed.length) return;
  const ext = getFilenameExtension(filename);
  if (!allowed.includes(ext)) {
    throw new Error(`${type} only accepts ${allowed.join(', ')} files`);
  }
}

function isJobCardLocked(jobCard) {
  if (!jobCard) return true;
  if (jobCard.cutting_started_at) return true;
  return jobCard.status !== 'Pending';
}

function isJobCardEditable(jobCard) {
  return !isJobCardLocked(jobCard);
}

function formatAttachment(attachment) {
  if (!attachment) return null;
  const plain = attachment.get ? attachment.get({ plain: true }) : attachment;
  return {
    id: plain.id,
    job_card_id: plain.job_card_id,
    attachment_type: plain.attachment_type,
    filename: plain.filename,
    file_path: plain.file_path,
    file_size: plain.file_size,
    uploaded_by: plain.uploaded_by,
    created_at: plain.created_at,
    uploadedByUser: plain.uploadedByUser
      ? {
          id: plain.uploadedByUser.id,
          full_name: plain.uploadedByUser.full_name,
        }
      : null,
  };
}

function hasCuttingProgramFiles(attachments = []) {
  return attachments.some((attachment) => {
    const type = String(attachment?.attachment_type || '').toUpperCase();
    const filename = String(attachment?.filename || '').toLowerCase();
    return CUTTING_RELEASE_ATTACHMENT_TYPES.includes(type) || filename.endsWith('.lst');
  });
}

function hasProductionReport(attachments = []) {
  return attachments.some((attachment) => {
    const type = String(attachment?.attachment_type || '').toUpperCase();
    return PRODUCTION_REPORT_ATTACHMENT_TYPES.includes(type);
  });
}

function meetsCuttingReleaseRequirements(attachments = []) {
  return hasCuttingProgramFiles(attachments);
}

module.exports = {
  ATTACHMENT_TYPES,
  CUTTING_RELEASE_ATTACHMENT_TYPES,
  PRODUCTION_REPORT_ATTACHMENT_TYPES,
  ATTACHMENT_EXTENSIONS,
  assertAttachmentExtension,
  isJobCardLocked,
  isJobCardEditable,
  formatAttachment,
  hasCuttingProgramFiles,
  hasProductionReport,
  meetsCuttingReleaseRequirements,
};
