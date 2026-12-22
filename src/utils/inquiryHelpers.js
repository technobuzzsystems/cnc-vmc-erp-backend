const { Op } = require('sequelize');

async function generateInquiryCode(Inquiry, transaction = null) {
  const inquiries = await Inquiry.findAll({
    attributes: ['inquiry_code'],
    where: { inquiry_code: { [Op.like]: 'QT-%' } },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });

  let maxSequence = 0;
  for (const inquiry of inquiries) {
    const match = inquiry.inquiry_code?.match(/^QT-(\d+)$/);
    if (match) {
      maxSequence = Math.max(maxSequence, parseInt(match[1], 10));
    }
  }

  return `QT-${String(maxSequence + 1).padStart(6, '0')}`;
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
  'part_name',
  'part_number',
  'material_grade',
  'quantity',
  'revision_no',
  'valid_until',
  'customer_po_no',
  'customer_po_date',
  'customer_po_file_url',
  'source',
  'status',
  'notes',
  'process_flow',
  'quote_type',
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
  'file_path',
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
  'revision_no',
  'quantity',
  'rm_weight_kg',
  'rm_rate_per_kg',
  'material_cost',
  'heat_treatment_cost',
  'roughing_hours',
  'roughing_rate',
  'roughing_cost',
  'rusting_cost',
  'cnc_hours',
  'cnc_rate',
  'cnc_cost',
  'vmc_hours',
  'vmc_rate',
  'vmc_cost',
  'coating_cost',
  'marking_cost',
  'overhead_cost',
  'total_estimated_cost',
  'profit_margin_pct',
  'quoted_price',
  'unit_price',
  'remarks',
  'currency',
  'exchange_rate',
  'cost_breakdown',
  'created_at',
];

function formatEstimationResponse(est) {
  if (!est) return null;
  const plain = est.get ? est.get({ plain: true }) : est;
  return {
    id: plain.id,
    estimation_code: plain.estimation_code,
    inquiry_id: plain.inquiry_id,
    drawing_id: plain.drawing_id,
    revision_no: plain.revision_no || 1,
    quantity: parseInt(plain.quantity || 1, 10),
    rm_weight_kg: parseFloat(plain.rm_weight_kg || 0),
    rm_rate_per_kg: parseFloat(plain.rm_rate_per_kg || 0),
    material_cost: parseFloat(plain.material_cost || 0),
    heat_treatment_cost: parseFloat(plain.heat_treatment_cost || 0),
    roughing_hours: parseFloat(plain.roughing_hours || 0),
    roughing_rate: parseFloat(plain.roughing_rate || 0),
    roughing_cost: parseFloat(plain.roughing_cost || 0),
    rusting_cost: parseFloat(plain.rusting_cost || plain.roughing_cost || 0),
    cnc_hours: parseFloat(plain.cnc_hours || 0),
    cnc_rate: parseFloat(plain.cnc_rate || 0),
    cnc_cost: parseFloat(plain.cnc_cost || 0),
    vmc_hours: parseFloat(plain.vmc_hours || 0),
    vmc_rate: parseFloat(plain.vmc_rate || 0),
    vmc_cost: parseFloat(plain.vmc_cost || 0),
    coating_cost: parseFloat(plain.coating_cost || 0),
    marking_cost: parseFloat(plain.marking_cost || 0),
    overhead_cost: parseFloat(plain.overhead_cost || 0),
    total_estimated_cost: parseFloat(plain.total_estimated_cost || 0),
    profit_margin_pct: parseFloat(plain.profit_margin_pct || 0),
    quoted_price: parseFloat(plain.quoted_price || 0),
    unit_price: parseFloat(plain.unit_price || 0),
    remarks: plain.remarks || null,
    currency: plain.currency || 'INR',
    exchange_rate: parseFloat(plain.exchange_rate || 1),
    cost_breakdown: plain.cost_breakdown || null,
    created_at: plain.created_at || plain.createdAt,
  };
}

function formatDrawingResponse(drawing) {
  if (!drawing) return null;
  const plain = drawing.get ? drawing.get({ plain: true }) : drawing;
  const latestEstimation =
    Array.isArray(plain.estimations) && plain.estimations.length > 0 ? plain.estimations[0] : null;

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
    latest_estimation: formatEstimationResponse(latestEstimation),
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
  const estimations = Array.isArray(plain.estimations) ? plain.estimations.map(formatEstimationResponse) : [];
  const routeCards = Array.isArray(plain.routeCards) ? plain.routeCards : [];
  const isInvoiced = routeCards.some((rc) => Boolean(rc?.invoice_id));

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
    part_name: plain.part_name || null,
    part_number: plain.part_number || null,
    material_grade: plain.material_grade || null,
    quantity: parseInt(plain.quantity || 1, 10),
    revision_no: plain.revision_no || 1,
    valid_until: plain.valid_until || null,
    customer_po_no: plain.customer_po_no || null,
    customer_po_date: plain.customer_po_date || null,
    customer_po_file_url: plain.customer_po_file_url || null,
    source: plain.source,
    status: plain.status,
    notes: plain.notes,
    process_flow: plain.process_flow || null,
    quote_type: plain.quote_type || 'SINGLE_PART',
    is_invoiced: isInvoiced,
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
    drawings: Array.isArray(plain.drawings) ? plain.drawings.map(formatDrawingResponse) : [],
    estimations,
    latest_estimation: estimations[0] || null,
  };
}

module.exports = {
  generateInquiryCode,
  generateDrawingCode,
  INQUIRY_LIST_ATTRIBUTES,
  CUSTOMER_LIST_ATTRIBUTES,
  DRAWING_LIST_ATTRIBUTES,
  ESTIMATION_LIST_ATTRIBUTES,
  formatEstimationResponse,
  formatDrawingResponse,
  formatInquiryListItem,
};
