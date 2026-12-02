const { Op } = require('sequelize');

async function generateInquiryCode(Inquiry, transaction = null) {
  const inquiries = await Inquiry.findAll({
    attributes: ['inquiry_code'],
    where: {
      inquiry_code: { [Op.like]: 'INQ-%' },
    },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });

  let maxSequence = 0;
  for (const inquiry of inquiries) {
    const match = inquiry.inquiry_code?.match(/^INQ-(\d+)$/);
    if (match) {
      maxSequence = Math.max(maxSequence, parseInt(match[1], 10));
    }
  }

  return `INQ-${String(maxSequence + 1).padStart(6, '0')}`;
}

async function generateDrawingCode(Drawing, transaction = null) {
  const drawings = await Drawing.findAll({
    attributes: ['drawing_code'],
    where: { drawing_code: { [Op.like]: 'DRW-%' } },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });

  let maxSequence = 0;
  for (const drawing of drawings) {
    const match = drawing.drawing_code?.match(/^DRW-(\d+)$/);
    if (match) {
      maxSequence = Math.max(maxSequence, parseInt(match[1], 10));
    }
  }

  return `DRW-${String(maxSequence + 1).padStart(6, '0')}`;
}

const INQUIRY_LIST_ATTRIBUTES = [
  'id',
  'inquiry_code',
  'customer_id',
  'company_name',
  'customer_name',
  'mobile',
  'email',
  'gst_number',
  'address',
  'source',
  'status',
  'notes',
  'created_at',
  'updated_at',
];

const CUSTOMER_LIST_ATTRIBUTES = [
  'id',
  'customer_code',
  'name',
  'company_name',
  'contact_person',
  'mobile',
  'email',
  'gst_number',
  'address',
];

const DRAWING_LIST_ATTRIBUTES = [
  'id',
  'drawing_code',
  'inquiry_id',
  'filename',
  'file_type',
  'version',
  'is_approved',
  'approved_by',
  'created_at',
];

const ESTIMATION_LIST_ATTRIBUTES = [
  'id',
  'estimation_code',
  'inquiry_id',
  'drawing_id',
  'material_cost',
  'cutting_cost',
  'bending_cost',
  'labour_cost',
  'machine_cost',
  'gas_cost',
  'overhead_cost',
  'total_estimated_cost',
  'profit_margin_pct',
  'quoted_price',
  'createdAt',
];

function formatDrawingResponse(drawing) {
  if (!drawing) return null;
  const plain = drawing.get ? drawing.get({ plain: true }) : drawing;
  const latestEstimation = Array.isArray(plain.estimations) && plain.estimations.length > 0
    ? plain.estimations[0]
    : null;

  return {
    id: plain.id,
    drawing_code: plain.drawing_code,
    inquiry_id: plain.inquiry_id,
    filename: plain.filename,
    file_path: plain.file_path,
    file_type: plain.file_type,
    version: plain.version,
    is_approved: plain.is_approved,
    approved_by: plain.approved_by,
    created_at: plain.created_at,
    latest_estimation: latestEstimation
      ? {
          id: latestEstimation.id,
          estimation_code: latestEstimation.estimation_code,
          material_cost: parseFloat(latestEstimation.material_cost || 0),
          cutting_cost: parseFloat(latestEstimation.cutting_cost || 0),
          bending_cost: parseFloat(latestEstimation.bending_cost || 0),
          labour_cost: parseFloat(latestEstimation.labour_cost || 0),
          machine_cost: parseFloat(latestEstimation.machine_cost || 0),
          gas_cost: parseFloat(latestEstimation.gas_cost || 0),
          overhead_cost: parseFloat(latestEstimation.overhead_cost || 0),
          total_estimated_cost: parseFloat(latestEstimation.total_estimated_cost || 0),
          profit_margin_pct: parseFloat(latestEstimation.profit_margin_pct || 0),
          quoted_price: parseFloat(latestEstimation.quoted_price || 0),
          created_at: latestEstimation.created_at || latestEstimation.createdAt,
        }
      : null,
  };
}

function formatInquiryListItem(inquiry) {
  const plain = inquiry.get ? inquiry.get({ plain: true }) : inquiry;
  const companyName = plain.customer?.company_name || plain.company_name || null;
  const customerName = plain.customer?.name || plain.customer_name || null;
  const mobile = plain.customer?.mobile || plain.mobile || null;
  const email = plain.customer?.email || plain.email || null;
  const gstNumber = plain.customer?.gst_number || plain.gst_number || null;
  const address = plain.customer?.address || plain.address || null;

  return {
    id: plain.id,
    inquiry_code: plain.inquiry_code,
    customer_id: plain.customer_id ?? null,
    company_name: companyName,
    customer_name: customerName,
    mobile,
    email,
    gst_number: gstNumber,
    address,
    source: plain.source,
    status: plain.status,
    notes: plain.notes,
    created_at: plain.created_at,
    updated_at: plain.updated_at,
    customer: plain.customer
      ? {
          id: plain.customer.id,
          customer_code: plain.customer.customer_code,
          name: plain.customer.name,
          company_name: plain.customer.company_name,
          contact_person: plain.customer.contact_person,
          mobile: plain.customer.mobile,
          email: plain.customer.email,
          gst_number: plain.customer.gst_number,
          address: plain.customer.address,
        }
      : {
          id: null,
          customer_code: null,
          name: customerName,
          company_name: companyName,
          contact_person: customerName,
          mobile,
          email,
          gst_number: gstNumber,
          address,
        },
    drawings: Array.isArray(plain.drawings)
      ? plain.drawings.map(formatDrawingResponse)
      : [],
  };
}

module.exports = {
  generateInquiryCode,
  generateDrawingCode,
  INQUIRY_LIST_ATTRIBUTES,
  CUSTOMER_LIST_ATTRIBUTES,
  DRAWING_LIST_ATTRIBUTES,
  ESTIMATION_LIST_ATTRIBUTES,
  formatDrawingResponse,
  formatInquiryListItem,
};
