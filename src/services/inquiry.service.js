const { sequelize, Inquiry, Drawing, Estimation, Customer, RouteCard } = require('../models');
const { Op } = require('sequelize');
const {
  validateInquiryCreate,
  validateInquirySearch,
  validateDrawingUpload,
  validateEstimationInput,
} = require('../validations/inquiry.validation');
const { generateFlatCode } = require('../utils/codeHelpers');
const { generateCustomerCode } = require('../utils/customerHelpers');
const { parsePagination, parseSortOrder } = require('../utils/queryHelpers');
const { roundMoney } = require('../utils/mathHelpers');
const {
  generateInquiryCode,
  generateDrawingCode,
  INQUIRY_LIST_ATTRIBUTES,
  CUSTOMER_LIST_ATTRIBUTES,
  DRAWING_LIST_ATTRIBUTES,
  ESTIMATION_LIST_ATTRIBUTES,
  formatDrawingResponse,
  formatEstimationResponse,
  formatInquiryListItem,
} = require('../utils/inquiryHelpers');
const routeCardService = require('./routeCard.service');

const ALLOWED_SORT_FIELDS = ['created_at', 'status', 'source'];

function listIncludes() {
  return [
    {
      model: Customer,
      as: 'customer',
      attributes: CUSTOMER_LIST_ATTRIBUTES,
      required: false,
    },
    {
      model: Drawing,
      as: 'drawings',
      attributes: DRAWING_LIST_ATTRIBUTES,
      separate: true,
      order: [['version', 'DESC']],
      include: [
        {
          model: Estimation,
          as: 'estimations',
          attributes: ESTIMATION_LIST_ATTRIBUTES,
          separate: true,
          order: [['id', 'DESC']],
        },
      ],
    },
    {
      model: Estimation,
      as: 'estimations',
      attributes: ESTIMATION_LIST_ATTRIBUTES,
      separate: true,
      order: [['id', 'DESC']],
    },
    {
      model: RouteCard,
      as: 'routeCards',
      attributes: ['id', 'invoice_id'],
      separate: true,
    },
  ];
}

function isAdminUser(user) {
  const roleCode = String(user?.role_code || user?.role || '').toUpperCase();
  return roleCode === 'ADMIN';
}

async function isInquiryInvoiced(inquiryId) {
  const invoicedCard = await RouteCard.findOne({
    where: { inquiry_id: inquiryId, invoice_id: { [Op.ne]: null } },
    attributes: ['id'],
  });
  return Boolean(invoicedCard);
}

function buildListWhere({ search, status, source, customer_id }) {
  const where = {};
  if (status) where.status = status;
  if (source) where.source = source;
  if (customer_id) where.customer_id = parseInt(customer_id, 10);

  if (search) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { inquiry_code: { [Op.iLike]: term } },
      { part_name: { [Op.iLike]: term } },
      { part_number: { [Op.iLike]: term } },
      { notes: { [Op.iLike]: term } },
      { company_name: { [Op.iLike]: term } },
      { customer_name: { [Op.iLike]: term } },
      { mobile: { [Op.iLike]: term } },
      { '$customer.company_name$': { [Op.iLike]: term } },
      { '$customer.name$': { [Op.iLike]: term } },
    ];
  }

  return where;
}

async function list({
  search,
  status,
  source,
  customer_id,
  page = 1,
  limit = 10,
  sortBy = 'created_at',
  sortOrder = 'DESC',
}) {
  const queryErrors = validateInquirySearch({ search, status, source, customer_id, page, limit, sortBy, sortOrder });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const { page: parsedPage, limit: parsedLimit, offset } = parsePagination({ page, limit });
  const normalizedSortBy = ALLOWED_SORT_FIELDS.includes(sortBy) ? sortBy : 'created_at';
  const normalizedSortOrder = parseSortOrder(sortOrder);
  const where = buildListWhere({ search, status, source, customer_id });

  const { count, rows } = await Inquiry.findAndCountAll({
    where,
    attributes: INQUIRY_LIST_ATTRIBUTES,
    include: listIncludes(),
    limit: parsedLimit,
    offset,
    order: [[normalizedSortBy, normalizedSortOrder]],
    distinct: true,
    subQuery: false,
  });

  return {
    total: count,
    page: parsedPage,
    limit: parsedLimit,
    inquiries: rows.map(formatInquiryListItem),
  };
}

async function getById(id) {
  const inquiry = await Inquiry.findByPk(parseInt(id, 10), {
    attributes: INQUIRY_LIST_ATTRIBUTES,
    include: listIncludes(),
  });
  return inquiry ? formatInquiryListItem(inquiry) : null;
}

async function promoteInquiryCustomer(inquiryId, transaction = null) {
  const inquiry = await Inquiry.findByPk(inquiryId, { transaction });
  if (!inquiry) return null;
  if (inquiry.customer_id) return inquiry.customer_id;

  let customer = null;
  if (inquiry.mobile && inquiry.mobile.trim()) {
    customer = await Customer.findOne({ where: { mobile: inquiry.mobile.trim() }, transaction });
  }
  if (!customer && inquiry.company_name && inquiry.company_name.trim()) {
    customer = await Customer.findOne({
      where: { company_name: { [Op.iLike]: inquiry.company_name.trim() } },
      transaction,
    });
  }

  if (!customer) {
    const generatedCode = await generateCustomerCode();
    customer = await Customer.create(
      {
        customer_code: generatedCode,
        company_name: inquiry.company_name?.trim() || inquiry.customer_name?.trim() || 'Customer',
        name: inquiry.customer_name?.trim() || inquiry.company_name?.trim() || null,
        contact_person: inquiry.customer_name?.trim() || null,
        mobile: inquiry.mobile?.trim() || '0000000000',
        email: inquiry.email?.trim() || null,
        gst_number: inquiry.gst_number?.trim() || null,
        address: inquiry.address?.trim() || null,
        outstanding_amount: 0.0,
      },
      { transaction }
    );
  }

  await inquiry.update({ customer_id: customer.id }, { transaction });
  return customer.id;
}

async function create(data) {
  const errors = validateInquiryCreate(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  let matchedCustomer = null;
  if (data.customer_id) {
    matchedCustomer = await Customer.findByPk(parseInt(data.customer_id, 10), {
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
    if (!matchedCustomer) throw new Error('Customer not found');
  } else if (data.mobile && String(data.mobile).trim()) {
    matchedCustomer = await Customer.findOne({
      where: { mobile: String(data.mobile).trim() },
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
  } else if (data.company_name && String(data.company_name).trim()) {
    matchedCustomer = await Customer.findOne({
      where: { company_name: { [Op.iLike]: String(data.company_name).trim() } },
      attributes: ['id', 'name', 'company_name', 'mobile', 'email', 'gst_number', 'address', 'is_blocked', 'blocked_reason'],
    });
  }

  if (matchedCustomer) {
    const { assertCustomerNotBlocked } = require('./customerBlock.service');
    assertCustomerNotBlocked(matchedCustomer);
  }

  const quotationFormat = String(data.quotation_format || 'DOMESTIC').toUpperCase() === 'EXPORT' ? 'EXPORT' : 'DOMESTIC';
  const exportCountry = quotationFormat === 'EXPORT' && data.country ? String(data.country).trim() : null;
  const hsnSac = data.hsn_sac ? String(data.hsn_sac).trim() : null;

  const inquiry = await Inquiry.create({
    inquiry_code: await generateInquiryCode(Inquiry),
    customer_id: matchedCustomer ? matchedCustomer.id : null,
    company_name: data.company_name?.trim() || matchedCustomer?.company_name || null,
    customer_name: data.customer_name?.trim() || matchedCustomer?.name || null,
    mobile: data.mobile?.trim() || matchedCustomer?.mobile || null,
    email: data.email?.trim() || matchedCustomer?.email || null,
    gst_number: data.gst_number?.trim() || matchedCustomer?.gst_number || null,
    address: data.address?.trim() || matchedCustomer?.address || null,
    part_name: data.part_name?.trim() || null,
    part_number: data.part_number?.trim() || null,
    material_grade: data.material_grade?.trim() || null,
    quantity: Math.max(1, parseInt(data.quantity || 1, 10)),
    valid_until: data.valid_until || null,
    source: data.source || 'Manual',
    status: data.status || 'Draft',
    notes: data.notes?.trim() || null,
    quote_type: data.quote_type === 'ASSEMBLY' ? 'ASSEMBLY' : 'SINGLE_PART',
    process_flow: {
      quotation_format: quotationFormat,
      ...(exportCountry ? { country: exportCountry } : {}),
      ...(hsnSac ? { hsn_sac: hsnSac } : {}),
    },
  });

  return getById(inquiry.id);
}

async function uploadDrawing({ inquiry_id, filename, file_type, version, file_path }) {
  const parsedInquiryId = inquiry_id ? parseInt(inquiry_id, 10) : null;
  const errors = validateDrawingUpload({ inquiry_id: parsedInquiryId, file_type });
  if (errors.length > 0) throw new Error(errors.join(', '));
  if (!file_path) throw new Error('File upload is required');

  if (parsedInquiryId) {
    const inquiry = await Inquiry.findByPk(parsedInquiryId, { attributes: ['id'] });
    if (!inquiry) throw new Error('Inquiry not found');
  }

  const drawing = await Drawing.create({
    drawing_code: await generateDrawingCode(Drawing),
    inquiry_id: parsedInquiryId,
    filename: filename.trim(),
    file_path,
    file_type: String(file_type).toUpperCase(),
    version: parseInt(version, 10) || 1,
    is_approved: false,
  });

  return formatDrawingResponse(drawing);
}

async function approveDrawing(id, approvedBy) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) return null;

  const drawing = await Drawing.findByPk(parsedId, { attributes: DRAWING_LIST_ATTRIBUTES });
  if (!drawing) return null;

  await drawing.update({ is_approved: true, approved_by: approvedBy });

  if (drawing.inquiry_id) {
    await promoteInquiryCustomer(drawing.inquiry_id);
    await Inquiry.update(
      { status: 'Approved' },
      { where: { id: drawing.inquiry_id, status: { [Op.notIn]: ['Rejected', 'Converted'] } } }
    );
  }

  return formatDrawingResponse(drawing);
}

async function updateStatus(id, { status, notes }) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) throw new Error('Invalid inquiry ID');

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) throw new Error('Inquiry not found');

  if (status === 'Approved') {
    await promoteInquiryCustomer(parsedId);
  }

  const updates = { status };
  if (notes !== undefined) updates.notes = notes;
  await inquiry.update(updates);

  return getById(parsedId);
}

async function updateDeliveryTerms(inquiryId, { notes }) {
  const parsedId = parseInt(inquiryId, 10);
  if (Number.isNaN(parsedId)) {
    const err = new Error('Invalid inquiry ID');
    err.statusCode = 400;
    throw err;
  }

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) {
    const err = new Error('Inquiry not found');
    err.statusCode = 404;
    throw err;
  }

  const cleaned = typeof notes === 'string' ? notes.trim() : '';
  await inquiry.update({ notes: cleaned || null });
  return getById(parsedId);
}

const DEFAULT_PROCESS_SEQUENCE = ['HEAT_TREATMENT', 'RUSTING', 'CNC_QC', 'VMC_QC', 'COATING'];
const COMPULSORY_VENDOR_STAGES = ['LASER_CUTTING', 'WATERJET_CUTTING', 'PROFILE_CUTTING'];
const ALLOWED_PROCESS_STAGES = [
  ...DEFAULT_PROCESS_SEQUENCE,
  'ROUGHING',
  'MILLING',
  'LASER_CUTTING',
  'WATERJET_CUTTING',
  'PROFILE_CUTTING',
  'MARKING',
  'CUSTOM',
];

const STAGE_DEFAULT_NAMES = {
  HEAT_TREATMENT: 'Heat Treatment',
  RUSTING: 'Rusting',
  CNC_QC: 'CNC',
  VMC_QC: 'VMC',
  COATING: 'Coating',
  ROUGHING: 'Roughing',
  MILLING: 'Milling',
  LASER_CUTTING: 'Laser Cutting',
  WATERJET_CUTTING: 'Waterjet Cutting',
  PROFILE_CUTTING: 'Profile Cutting',
  MARKING: 'Marking',
  CUSTOM: 'Custom Process',
};

function normalizeProcessSequence(seq) {
  if (!Array.isArray(seq)) return [...DEFAULT_PROCESS_SEQUENCE];
  const valid = seq.filter((k) => DEFAULT_PROCESS_SEQUENCE.includes(k));
  const missing = DEFAULT_PROCESS_SEQUENCE.filter((k) => !valid.includes(k));
  return [...new Set([...valid, ...missing])];
}

function normalizeProcessSteps(rawSteps, payload = {}) {
  if (Array.isArray(rawSteps) && rawSteps.length > 0) {
    const counts = {};
    const normalized = [];
    for (let i = 0; i < rawSteps.length; i++) {
      const s = rawSteps[i] || {};
      const stage = String(s.stage || '').toUpperCase();
      if (!ALLOWED_PROCESS_STAGES.includes(stage)) continue;
      counts[stage] = (counts[stage] || 0) + 1;
      const defaultLabel = `${STAGE_DEFAULT_NAMES[stage]} #${counts[stage]}`;
      const mode = COMPULSORY_VENDOR_STAGES.includes(stage)
        ? 'VENDOR'
        : stage === 'COATING'
          ? s.mode === 'IN_HOUSE'
            ? 'IN_HOUSE'
            : 'VENDOR'
          : ['HEAT_TREATMENT', 'RUSTING', 'ROUGHING', 'MILLING', 'MARKING', 'CUSTOM'].includes(stage)
            ? s.mode === 'VENDOR'
              ? 'VENDOR'
              : 'IN_HOUSE'
            : 'IN_HOUSE';
      const subType =
        stage === 'RUSTING'
          ? String(s.sub_type || 'Anti-Rust Oil Dip').trim()
          : stage === 'COATING'
            ? String(s.sub_type || 'Black Oxide').trim()
            : stage === 'MARKING'
              ? String(s.sub_type || 'Laser Marking').trim()
              : stage === 'HEAT_TREATMENT' && s.sub_type
                ? String(s.sub_type).trim()
                : null;
      const pricingBasis = ['HOURLY', 'AREA_MM', 'DIRECT'].includes(String(s.pricing_basis || '').toUpperCase())
        ? String(s.pricing_basis).toUpperCase()
        : 'DIRECT';
      const htSubSteps =
        stage === 'HEAT_TREATMENT' && Array.isArray(s.ht_sub_steps)
          ? s.ht_sub_steps
              .filter((sub) => sub && String(sub.name || '').trim())
              .map((sub, subIdx) => ({
                uid: String(sub.uid || `ht_sub_${subIdx + 1}`),
                name: String(sub.name).trim(),
                spec: sub.spec ? String(sub.spec).trim() : '',
              }))
          : null;
      normalized.push({
        step_no: normalized.length + 1,
        uid: String(s.uid || `step_${normalized.length + 1}_${stage.toLowerCase()}`),
        stage,
        label: String(s.label || '').trim() || defaultLabel,
        mode,
        sub_type: subType,
        pricing_basis: pricingBasis,
        vendor_id: mode === 'VENDOR' && s.vendor_id ? Number(s.vendor_id) : null,
        department: mode === 'IN_HOUSE' && s.department ? String(s.department).trim() : null,
        ...(htSubSteps ? { ht_sub_steps: htSubSteps } : {}),
      });
    }
    return normalized;
  }

  // Legacy fallback: convert boolean flags + process_sequence into steps array
  const seq = normalizeProcessSequence(payload.process_sequence);
  const steps = [];
  for (const stage of seq) {
    const enabled =
      stage === 'HEAT_TREATMENT'
        ? Boolean(payload.heat_treatment_required)
        : stage === 'RUSTING'
          ? Boolean(payload.rusting_required)
          : stage === 'CNC_QC'
            ? payload.cnc_required !== false
            : stage === 'VMC_QC'
              ? payload.vmc_required !== false
              : Boolean(payload.coating_required);
    if (!enabled) continue;
    const mode =
      stage === 'HEAT_TREATMENT'
        ? payload.heat_treatment_mode === 'VENDOR' ? 'VENDOR' : 'IN_HOUSE'
        : stage === 'RUSTING'
          ? payload.rusting_mode === 'VENDOR' ? 'VENDOR' : 'IN_HOUSE'
          : stage === 'COATING'
            ? payload.coating_mode === 'IN_HOUSE' ? 'IN_HOUSE' : 'VENDOR'
            : 'IN_HOUSE';
    steps.push({
      step_no: steps.length + 1,
      uid: `step_${steps.length + 1}_${stage.toLowerCase()}`,
      stage,
      label: `${STAGE_DEFAULT_NAMES[stage]} #1`,
      mode,
      sub_type:
        stage === 'RUSTING'
          ? String(payload.rusting_type || 'Anti-Rust Oil Dip').trim()
          : stage === 'COATING'
            ? String(payload.coating_type || 'Black Oxide').trim()
            : null,
      vendor_id:
        stage === 'HEAT_TREATMENT' && mode === 'VENDOR' && payload.heat_treatment_vendor_id
          ? Number(payload.heat_treatment_vendor_id)
          : stage === 'RUSTING' && mode === 'VENDOR' && payload.rusting_vendor_id
            ? Number(payload.rusting_vendor_id)
            : stage === 'COATING' && mode === 'VENDOR' && payload.coating_vendor_id
              ? Number(payload.coating_vendor_id)
              : null,
      department:
        stage === 'HEAT_TREATMENT' && mode === 'IN_HOUSE'
          ? String(payload.heat_treatment_department || '').trim() || null
          : stage === 'RUSTING' && mode === 'IN_HOUSE'
            ? String(payload.rusting_department || '').trim() || null
            : stage === 'COATING' && mode === 'IN_HOUSE'
              ? String(payload.coating_department || '').trim() || null
              : null,
    });
  }
  return steps;
}

async function saveProcessFlow(id, payload = {}) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) {
    const err = new Error('Invalid quotation ID');
    err.statusCode = 400;
    throw err;
  }

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) {
    const err = new Error('Quotation / Inquiry not found');
    err.statusCode = 404;
    throw err;
  }
  if (['Approved', 'Converted'].includes(inquiry.status)) {
    const err = new Error('Quotation is already approved and locked; Process Flow cannot be edited.');
    err.statusCode = 400;
    throw err;
  }

  const steps = normalizeProcessSteps(payload.steps, payload);
  if (steps.length === 0) {
    const err = new Error('Please add at least one manufacturing process step to the Job Card Process Flow.');
    err.statusCode = 400;
    throw err;
  }

  const firstOf = (stage) => steps.find((s) => s.stage === stage) || null;
  const htStep = firstOf('HEAT_TREATMENT');
  const rustStep = firstOf('RUSTING');
  const cncStep = firstOf('CNC_QC');
  const vmcStep = firstOf('VMC_QC');
  const coatStep = firstOf('COATING');

  const existingFormat =
    String(payload.quotation_format || inquiry.process_flow?.quotation_format || 'DOMESTIC').toUpperCase() === 'EXPORT'
      ? 'EXPORT'
      : 'DOMESTIC';
  const existingCountry =
    existingFormat === 'EXPORT'
      ? (payload.country !== undefined ? String(payload.country || '').trim() || null : inquiry.process_flow?.country || null)
      : null;

  const existingHsn =
    payload.hsn_sac !== undefined
      ? String(payload.hsn_sac || '').trim() || null
      : inquiry.process_flow?.hsn_sac || null;

  const flow = {
    steps,
    quotation_format: existingFormat,
    ...(existingCountry ? { country: existingCountry } : {}),
    ...(existingHsn ? { hsn_sac: existingHsn } : {}),
    heat_treatment_required: Boolean(htStep),
    heat_treatment_mode: htStep?.mode || 'IN_HOUSE',
    heat_treatment_vendor_id: htStep?.vendor_id || null,
    heat_treatment_department: htStep?.department || null,
    rusting_required: Boolean(rustStep),
    rusting_type: rustStep?.sub_type || 'Anti-Rust Oil Dip',
    rusting_mode: rustStep?.mode || 'IN_HOUSE',
    rusting_vendor_id: rustStep?.vendor_id || null,
    rusting_department: rustStep?.department || null,
    cnc_required: Boolean(cncStep),
    vmc_required: Boolean(vmcStep),
    coating_required: Boolean(coatStep),
    coating_type: coatStep ? coatStep.sub_type || 'Black Oxide' : 'None',
    coating_mode: coatStep?.mode || 'VENDOR',
    coating_vendor_id: coatStep?.vendor_id || null,
    coating_department: coatStep?.department || null,
    process_sequence: normalizeProcessSequence(steps.map((s) => s.stage)),
    configured_at: new Date().toISOString(),
  };

  await inquiry.update({ process_flow: flow });
  return getById(parsedId);
}

async function updateDeliveryTerms(inquiryId, { notes }) {
  const parsedId = parseInt(inquiryId, 10);
  if (Number.isNaN(parsedId)) {
    const err = new Error('Invalid inquiry ID');
    err.statusCode = 400;
    throw err;
  }

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) {
    const err = new Error('Inquiry not found');
    err.statusCode = 404;
    throw err;
  }

  const cleaned = typeof notes === 'string' ? notes.trim() : '';
  await inquiry.update({ notes: cleaned || null });
  return getById(parsedId);
}

/**
 * Stage 1: Flexible Single-Part & Multi-Part Assembly Quotation Cost Calculator
 * Supports:
 * - Repeating Multi-Pass Process Steps (e.g., CNC #1 -> Heat Treat -> CNC #2 -> VMC -> CNC #3)
 * - 1-Part Quotation OR Multi-Part Assembly (BOM) Quotation
 * - Dual RM Mode: (Raw Wt * Rate - Scrap Wt * Scrap Rate) OR Direct RM Cost
 * - Dual Process Mode: (Minutes * Rate/min) OR Direct Rs (respects saved Process Flow)
 * - Editable Overhead % (RM Transport, Testing, Conversion, Cutting, Rejection, FG Transport, Packing, Profit)
 * - Bought-Out Parts & Other Ops / Special Process
 * - Manual Final Quoted Price Override & Multi-Currency (INR / USD / EUR)
 */
async function calculateEstimation(data, user = null) {
  const errors = validateEstimationInput(data);
  if (errors.length > 0) throw new Error(errors.join(', '));

  let drawing = null;
  if (data.drawing_id) {
    drawing = await Drawing.findByPk(parseInt(data.drawing_id, 10), { attributes: ['id', 'inquiry_id'] });
    if (!drawing) throw new Error('Drawing not found');
  }

  const inquiry_id = data.inquiry_id ? parseInt(data.inquiry_id, 10) : drawing?.inquiry_id || null;
  const inquiry = inquiry_id ? await Inquiry.findByPk(inquiry_id) : null;

  if (inquiry) {
    const invoiced = await isInquiryInvoiced(inquiry.id);
    if (invoiced) {
      const err = new Error('GST Invoice is already created for this Job Card; Cost Sheet is locked.');
      err.statusCode = 400;
      throw err;
    }
    if (['Approved', 'Converted'].includes(inquiry.status) && !isAdminUser(user)) {
      const err = new Error('Quotation is already approved and locked; only Admin can edit prices before invoicing.');
      err.statusCode = 400;
      throw err;
    }
  }

  if (inquiry && !inquiry.process_flow) {
    const err = new Error('Please select and save the Job Card Process Flow first before opening the Cost Sheet.');
    err.statusCode = 400;
    throw err;
  }

  const flow = inquiry?.process_flow || null;
  const flowSteps = Array.isArray(flow?.steps) && flow.steps.length > 0 ? flow.steps : null;
  const allowHt = flow ? Boolean(flow.heat_treatment_required) : true;
  const allowRust = flow ? Boolean(flow.rusting_required) : true;
  const allowCnc = flow ? flow.cnc_required !== false : true;
  const allowVmc = flow ? flow.vmc_required !== false : true;
  const allowCoat = flow ? Boolean(flow.coating_required) : true;

  const quantity = Math.max(1, parseInt(data.quantity ?? inquiry?.quantity ?? 1, 10));
  const currency = ['INR', 'USD', 'EUR'].includes(String(data.currency || 'INR').toUpperCase())
    ? String(data.currency || 'INR').toUpperCase()
    : 'INR';
  const exchange_rate =
    currency === 'INR' ? 1 : Math.max(0.0001, Number(data.exchange_rate || (currency === 'USD' ? 84 : 90)));

  const priorCount = inquiry_id ? await Estimation.count({ where: { inquiry_id } }) : 0;
  const revision_no = priorCount + 1;

  // Flexible Multi-Part / Single-Part Itemized Costing Path
  if (Array.isArray(data.items) && data.items.length > 0) {
    const quote_type =
      data.quote_type === 'ASSEMBLY' || data.items.length > 1
        ? 'ASSEMBLY'
        : inquiry?.quote_type === 'ASSEMBLY'
          ? 'ASSEMBLY'
          : 'SINGLE_PART';

    const rawOvh = data.overheads || {};
    const overheads = {
      rm_transport_pct: Math.max(0, Number(rawOvh.rm_transport_pct ?? 2)),
      rm_testing_pct: Math.max(0, Number(rawOvh.rm_testing_pct ?? 1)),
      rm_conversion_pct: Math.max(0, Number(rawOvh.rm_conversion_pct ?? 0.25)),
      rm_cutting_pct: Math.max(0, Number(rawOvh.rm_cutting_pct ?? 1)),
      rejection_pct: Math.max(0, Number(rawOvh.rejection_pct ?? 10)),
      fg_transport_pct: Math.max(0, Number(rawOvh.fg_transport_pct ?? 3)),
      packing_pct: Math.max(0, Number(rawOvh.packing_pct ?? 1.5)),
      profit_margin_pct: Math.max(0, Number(rawOvh.profit_margin_pct ?? data.profit_margin_pct ?? 20)),
    };

    const computedItems = data.items.map((raw, idx) => {
      const qty_per_assembly = quote_type === 'ASSEMBLY' ? Math.max(1, Number(raw.qty_per_assembly || 1)) : 1;
      const rm_mode = raw.rm_mode === 'DIRECT' ? 'DIRECT' : 'WEIGHT';
      const raw_weight_kg = Math.max(0, Number(raw.raw_weight_kg || 0));
      const rm_rate_per_kg = Math.max(0, Number(raw.rm_rate_per_kg || 0));
      const scrap_weight_kg = Math.max(0, Number(raw.scrap_weight_kg || 0));
      const scrap_rate_per_kg = Math.max(0, Number(raw.scrap_rate_per_kg || 0));
      const direct_rm_cost = Math.max(0, Number(raw.direct_rm_cost || 0));

      const net_rm_cost =
        rm_mode === 'DIRECT'
          ? roundMoney(direct_rm_cost)
          : roundMoney(Math.max(0, raw_weight_kg * rm_rate_per_kg - scrap_weight_kg * scrap_rate_per_kg));

      const rm_transport_cost = roundMoney((net_rm_cost * overheads.rm_transport_pct) / 100);
      const rm_testing_cost = roundMoney((net_rm_cost * overheads.rm_testing_pct) / 100);
      const rm_conversion_cost = roundMoney((net_rm_cost * overheads.rm_conversion_pct) / 100);
      const rm_cutting_cost = roundMoney((net_rm_cost * overheads.rm_cutting_pct) / 100);
      const rm_addons_cost = roundMoney(rm_transport_cost + rm_testing_cost + rm_conversion_cost + rm_cutting_cost);

      let cnc_mode = raw.cnc_mode === 'DIRECT' ? 'DIRECT' : 'TIME';
      let cnc_mins = 0;
      let cnc_rate_per_min = 6;
      let direct_cnc_cost = 0;
      let cnc_cost = 0;

      let vmc_mode = raw.vmc_mode === 'DIRECT' ? 'DIRECT' : 'TIME';
      let vmc_mins = 0;
      let vmc_rate_per_min = 13.33;
      let direct_vmc_cost = 0;
      let vmc_cost = 0;

      let ht_mode = raw.ht_mode === 'WEIGHT' ? 'WEIGHT' : 'DIRECT';
      let ht_rate_per_kg = 50;
      let direct_ht_cost = 0;
      let heat_treatment_cost = 0;

      let rusting_cost = 0;
      let coating_cost = 0;
      let extra_step_ops_cost = 0;
      let computedStepCosts = null;

      // Multi-Pass Repeating Step-by-Step Costing (matches inquiry.process_flow.steps!)
      if (Array.isArray(raw.step_costs) && raw.step_costs.length > 0) {
        const rawByUid = new Map(raw.step_costs.map((sc) => [String(sc.uid || ''), sc]));
        const targetSteps = flowSteps || raw.step_costs;

        computedStepCosts = targetSteps.map((stepDef, sIdx) => {
          const input = rawByUid.get(String(stepDef.uid || '')) || raw.step_costs[sIdx] || {};
          const stage = String(stepDef.stage || input.stage || '').toUpperCase();
          const label = String(stepDef.label || input.label || `${STAGE_DEFAULT_NAMES[stage] || stage} #${sIdx + 1}`).trim();

          let calcMode = 'DIRECT';
          let mins = 0;
          let rate_per_min = 0;
          let weight_rate_per_kg = 0;
          let direct_cost = 0;
          let cost = 0;

          if (stage === 'CNC_QC' || stage === 'VMC_QC') {
            calcMode = input.calc_mode === 'DIRECT' ? 'DIRECT' : 'TIME';
            mins = Math.max(0, Number(input.mins || 0));
            rate_per_min = Math.max(0, Number(input.rate_per_min ?? (stage === 'CNC_QC' ? 6 : 13.33)));
            direct_cost = Math.max(0, Number(input.direct_cost || 0));
            cost = calcMode === 'DIRECT' ? roundMoney(direct_cost) : roundMoney(mins * rate_per_min);
            if (stage === 'CNC_QC') {
              cnc_mins += mins;
              cnc_cost = roundMoney(cnc_cost + cost);
            } else {
              vmc_mins += mins;
              vmc_cost = roundMoney(vmc_cost + cost);
            }
          } else if (stage === 'HEAT_TREATMENT') {
            calcMode = input.calc_mode === 'WEIGHT' ? 'WEIGHT' : 'DIRECT';
            weight_rate_per_kg = Math.max(0, Number(input.weight_rate_per_kg ?? 50));
            direct_cost = Math.max(0, Number(input.direct_cost || 0));
            cost = calcMode === 'WEIGHT' ? roundMoney(raw_weight_kg * weight_rate_per_kg) : roundMoney(direct_cost);
            heat_treatment_cost = roundMoney(heat_treatment_cost + cost);
          } else if (stage === 'RUSTING') {
            calcMode = 'DIRECT';
            direct_cost = Math.max(0, Number(input.direct_cost || 0));
            cost = roundMoney(direct_cost);
            rusting_cost = roundMoney(rusting_cost + cost);
          } else if (stage === 'COATING') {
            calcMode = 'DIRECT';
            direct_cost = Math.max(0, Number(input.direct_cost || 0));
            cost = roundMoney(direct_cost);
            coating_cost = roundMoney(coating_cost + cost);
          } else {
            // ROUGHING, MILLING, LASER_CUTTING, WATERJET_CUTTING, PROFILE_CUTTING, CUSTOM
            calcMode = ['HOURLY', 'AREA_MM', 'DIRECT'].includes(String(input.calc_mode || '').toUpperCase())
              ? String(input.calc_mode).toUpperCase()
              : 'DIRECT';
            const hours = Math.max(0, Number(input.hours || 0));
            const rate_per_hour = Math.max(0, Number(input.rate_per_hour || 0));
            const area_mm = Math.max(0, Number(input.area_mm || 0));
            const rate_per_mm = Math.max(0, Number(input.rate_per_mm || 0));
            direct_cost = Math.max(0, Number(input.direct_cost || 0));
            if (calcMode === 'HOURLY') {
              cost = roundMoney(hours * rate_per_hour);
            } else if (calcMode === 'AREA_MM') {
              cost = roundMoney(area_mm * rate_per_mm);
            } else {
              cost = roundMoney(direct_cost);
            }
            extra_step_ops_cost = roundMoney(extra_step_ops_cost + cost);
          }

          return {
            step_no: sIdx + 1,
            uid: String(stepDef.uid || input.uid || `step_${sIdx + 1}`),
            stage,
            label,
            calc_mode: calcMode,
            mins,
            rate_per_min,
            hours: Math.max(0, Number(input.hours || 0)),
            rate_per_hour: Math.max(0, Number(input.rate_per_hour || 0)),
            area_mm: Math.max(0, Number(input.area_mm || 0)),
            rate_per_mm: Math.max(0, Number(input.rate_per_mm || 0)),
            weight_rate_per_kg,
            direct_cost,
            cost,
          };
        });
      } else {
        // Legacy per-stage flat inputs
        cnc_mins = allowCnc ? Math.max(0, Number(raw.cnc_mins || 0)) : 0;
        cnc_rate_per_min = allowCnc ? Math.max(0, Number(raw.cnc_rate_per_min ?? 6)) : 0;
        direct_cnc_cost = allowCnc ? Math.max(0, Number(raw.direct_cnc_cost || 0)) : 0;
        cnc_cost = allowCnc
          ? cnc_mode === 'DIRECT'
            ? roundMoney(direct_cnc_cost)
            : roundMoney(cnc_mins * cnc_rate_per_min)
          : 0;

        vmc_mins = allowVmc ? Math.max(0, Number(raw.vmc_mins || 0)) : 0;
        vmc_rate_per_min = allowVmc ? Math.max(0, Number(raw.vmc_rate_per_min ?? 13.33)) : 0;
        direct_vmc_cost = allowVmc ? Math.max(0, Number(raw.direct_vmc_cost || 0)) : 0;
        vmc_cost = allowVmc
          ? vmc_mode === 'DIRECT'
            ? roundMoney(direct_vmc_cost)
            : roundMoney(vmc_mins * vmc_rate_per_min)
          : 0;

        ht_rate_per_kg = allowHt ? Math.max(0, Number(raw.ht_rate_per_kg ?? 50)) : 0;
        direct_ht_cost = allowHt ? Math.max(0, Number(raw.direct_ht_cost ?? raw.heat_treatment_cost ?? 0)) : 0;
        heat_treatment_cost = allowHt
          ? ht_mode === 'WEIGHT'
            ? roundMoney(raw_weight_kg * ht_rate_per_kg)
            : roundMoney(direct_ht_cost)
          : 0;

        rusting_cost = allowRust ? roundMoney(Math.max(0, Number(raw.rusting_cost || 0))) : 0;
        coating_cost = allowCoat ? roundMoney(Math.max(0, Number(raw.coating_cost || 0))) : 0;
      }

      const other_ops_cost = roundMoney(Math.max(0, Number(raw.other_ops_cost || 0)));
      const marking_cost = roundMoney(Math.max(0, Number(raw.marking_cost || 0)));
      const bought_out_cost = roundMoney(Math.max(0, Number(raw.bought_out_cost || 0)));

      const base_cost = roundMoney(
        net_rm_cost +
          rm_addons_cost +
          cnc_cost +
          vmc_cost +
          heat_treatment_cost +
          rusting_cost +
          coating_cost +
          extra_step_ops_cost +
          other_ops_cost +
          marking_cost
      );

      const rejection_cost = roundMoney((base_cost * overheads.rejection_pct) / 100);
      const fg_transport_cost = roundMoney(((base_cost + rejection_cost) * overheads.fg_transport_pct) / 100);
      const packing_cost = roundMoney(((base_cost + rejection_cost + fg_transport_cost) * overheads.packing_pct) / 100);
      const mfg_cost_before_profit = roundMoney(base_cost + rejection_cost + fg_transport_cost + packing_cost);
      const profit_cost = roundMoney((mfg_cost_before_profit * overheads.profit_margin_pct) / 100);

      const item_unit_rate_inr = roundMoney(mfg_cost_before_profit + profit_cost + bought_out_cost);
      const line_total_inr = roundMoney(item_unit_rate_inr * qty_per_assembly);

      return {
        item_no: idx + 1,
        part_name: String(raw.part_name || inquiry?.part_name || `Part ${idx + 1}`).trim(),
        part_number: String(raw.part_number || '').trim() || null,
        drawing_no: String(raw.drawing_no || '').trim() || null,
        material_grade: String(raw.material_grade || inquiry?.material_grade || '').trim() || null,
        material_shape: String(raw.material_shape || 'Round Bar').trim(),
        size_text: String(raw.size_text || '').trim() || null,
        qty_per_assembly,
        rm_mode,
        raw_weight_kg,
        rm_rate_per_kg,
        scrap_weight_kg,
        scrap_rate_per_kg,
        direct_rm_cost,
        net_rm_cost,
        rm_addons_cost,
        cnc_mode,
        cnc_mins,
        cnc_rate_per_min,
        direct_cnc_cost,
        cnc_cost,
        vmc_mode,
        vmc_mins,
        vmc_rate_per_min,
        direct_vmc_cost,
        vmc_cost,
        ht_mode,
        ht_rate_per_kg,
        direct_ht_cost,
        heat_treatment_cost,
        rusting_cost,
        coating_cost,
        step_costs: computedStepCosts,
        other_ops_label: String(raw.other_ops_label || '').trim() || null,
        other_ops_cost,
        marking_cost,
        bought_out_cost,
        rejection_cost,
        fg_transport_cost,
        packing_cost,
        mfg_cost_before_profit,
        profit_cost,
        item_unit_rate_inr,
        line_total_inr,
      };
    });

    // Aggregate to Estimation summary columns (for 100% compatibility with Dashboard, Reports & Route Cards)
    const sumField = (fn) => roundMoney(computedItems.reduce((acc, it) => acc + fn(it) * it.qty_per_assembly, 0));

    const totalRmWeightPerUnit = Number(
      computedItems.reduce((acc, it) => acc + it.raw_weight_kg * it.qty_per_assembly, 0).toFixed(3)
    );
    const totalMaterialPerUnit = sumField((it) => it.net_rm_cost);
    const totalHtPerUnit = sumField((it) => it.heat_treatment_cost);
    const totalRustPerUnit = sumField((it) => it.rusting_cost);
    const totalCncCostPerUnit = sumField((it) => it.cnc_cost);
    const totalVmcCostPerUnit = sumField((it) => it.vmc_cost);
    const totalCoatPerUnit = sumField((it) => it.coating_cost);
    const totalMarkingPerUnit = sumField((it) => it.marking_cost);
    const totalOverheadPerUnit = sumField(
      (it) => it.rm_addons_cost + it.rejection_cost + it.fg_transport_cost + it.packing_cost + it.other_ops_cost + it.bought_out_cost
    );
    const totalCostPerUnit = sumField((it) => it.mfg_cost_before_profit + it.bought_out_cost);
    const calcUnitRateInr = roundMoney(computedItems.reduce((acc, it) => acc + it.line_total_inr, 0));
    const calcQuotedTotalInr = roundMoney(calcUnitRateInr * quantity);

    const manualOverrideRaw = data.manual_quoted_price != null && data.manual_quoted_price !== '' ? Number(data.manual_quoted_price) : null;
    const hasManualOverride = manualOverrideRaw != null && !Number.isNaN(manualOverrideRaw) && manualOverrideRaw > 0;
    const finalQuotedTotalInr = hasManualOverride ? roundMoney(manualOverrideRaw) : calcQuotedTotalInr;
    const finalUnitPriceInr = roundMoney(finalQuotedTotalInr / quantity);

    const totalCncHours = Number(
      computedItems.reduce((acc, it) => acc + (it.cnc_mins / 60) * it.qty_per_assembly, 0).toFixed(2)
    );
    const totalVmcHours = Number(
      computedItems.reduce((acc, it) => acc + (it.vmc_mins / 60) * it.qty_per_assembly, 0).toFixed(2)
    );

    const cost_breakdown = {
      quote_type,
      currency,
      exchange_rate,
      overheads,
      manual_quoted_price: hasManualOverride ? finalQuotedTotalInr : null,
      items: computedItems,
      summary: {
        quantity,
        per_unit_cost_inr: totalCostPerUnit,
        total_estimated_cost_inr: roundMoney(totalCostPerUnit * quantity),
        calculated_unit_price_inr: calcUnitRateInr,
        calculated_quoted_total_inr: calcQuotedTotalInr,
        final_unit_price_inr: finalUnitPriceInr,
        final_quoted_total_inr: finalQuotedTotalInr,
        final_unit_price_currency: roundMoney(finalUnitPriceInr / exchange_rate),
        final_quoted_total_currency: roundMoney(finalQuotedTotalInr / exchange_rate),
      },
    };

    const estimation = await Estimation.create({
      estimation_code: await generateFlatCode(Estimation, 'estimation_code', 'EST'),
      inquiry_id,
      drawing_id: drawing?.id || null,
      revision_no,
      quantity,
      rm_weight_kg: Number((totalRmWeightPerUnit * quantity).toFixed(3)),
      rm_rate_per_kg: totalRmWeightPerUnit > 0 ? roundMoney(totalMaterialPerUnit / totalRmWeightPerUnit) : 0,
      material_cost: roundMoney(totalMaterialPerUnit * quantity),
      heat_treatment_cost: roundMoney(totalHtPerUnit * quantity),
      roughing_hours: 0,
      roughing_rate: 0,
      roughing_cost: 0,
      rusting_cost: roundMoney(totalRustPerUnit * quantity),
      cnc_hours: Number((totalCncHours * quantity).toFixed(2)),
      cnc_rate: totalCncHours > 0 ? roundMoney(totalCncCostPerUnit / totalCncHours) : 0,
      cnc_cost: roundMoney(totalCncCostPerUnit * quantity),
      vmc_hours: Number((totalVmcHours * quantity).toFixed(2)),
      vmc_rate: totalVmcHours > 0 ? roundMoney(totalVmcCostPerUnit / totalVmcHours) : 0,
      vmc_cost: roundMoney(totalVmcCostPerUnit * quantity),
      coating_cost: roundMoney(totalCoatPerUnit * quantity),
      marking_cost: roundMoney(totalMarkingPerUnit * quantity),
      overhead_cost: roundMoney(totalOverheadPerUnit * quantity),
      total_estimated_cost: roundMoney(totalCostPerUnit * quantity),
      profit_margin_pct: overheads.profit_margin_pct,
      quoted_price: finalQuotedTotalInr,
      unit_price: finalUnitPriceInr,
      currency,
      exchange_rate,
      cost_breakdown,
      remarks: data.remarks || null,
    });

    if (inquiry) {
      const nextStatus = revision_no > 1 && ['Quoted', 'Revised'].includes(inquiry.status) ? 'Revised' : 'Estimated';
      await inquiry.update({
        status: ['Approved', 'Converted'].includes(inquiry.status) ? inquiry.status : nextStatus,
        revision_no,
        quantity,
        quote_type,
      });
      await RouteCard.update(
        {
          estimation_id: estimation.id,
          unit_price: finalUnitPriceInr,
          quoted_total: finalQuotedTotalInr,
          estimated_total_cost: estimation.total_estimated_cost,
        },
        { where: { inquiry_id: inquiry.id, invoice_id: null } }
      );
    }

    return {
      message: 'Flexible CNC & VMC cost estimation saved successfully',
      estimation: formatEstimationResponse(estimation),
    };
  }

  // Legacy Flat Costing Path (Backward compatible)
  const rm_weight_kg = Number(data.rm_weight_kg || 0);
  const rm_rate_per_kg = Number(data.rm_rate_per_kg || 0);
  const material_cost =
    data.material_cost != null ? roundMoney(data.material_cost) : roundMoney(rm_weight_kg * rm_rate_per_kg);

  const heat_treatment_cost = allowHt ? roundMoney(data.heat_treatment_cost || 0) : 0;
  const rusting_cost = allowRust ? roundMoney(data.rusting_cost || 0) : 0;

  const roughing_hours = Number(data.roughing_hours || 0);
  const roughing_rate = Number(data.roughing_rate || 0);
  const roughing_cost =
    data.roughing_cost != null ? roundMoney(data.roughing_cost) : roundMoney(roughing_hours * roughing_rate);

  const cnc_hours = allowCnc ? Number(data.cnc_hours || 0) : 0;
  const cnc_rate = allowCnc ? Number(data.cnc_rate || 850) : 0;
  const cnc_cost = allowCnc
    ? data.cnc_cost != null
      ? roundMoney(data.cnc_cost)
      : roundMoney(cnc_hours * cnc_rate)
    : 0;

  const vmc_hours = allowVmc ? Number(data.vmc_hours || 0) : 0;
  const vmc_rate = allowVmc ? Number(data.vmc_rate || 1200) : 0;
  const vmc_cost = allowVmc
    ? data.vmc_cost != null
      ? roundMoney(data.vmc_cost)
      : roundMoney(vmc_hours * vmc_rate)
    : 0;

  const coating_cost = allowCoat ? roundMoney(data.coating_cost || 0) : 0;
  const marking_cost = roundMoney(data.marking_cost || 0);

  const directCost =
    material_cost + heat_treatment_cost + rusting_cost + roughing_cost + cnc_cost + vmc_cost + coating_cost + marking_cost;
  const overhead_cost =
    data.overhead_cost != null ? roundMoney(data.overhead_cost) : roundMoney(directCost * 0.1);

  const total_estimated_cost = roundMoney(directCost + overhead_cost);
  const profit_margin_pct = Number(data.profit_margin_pct ?? 20);
  const quoted_price = roundMoney(total_estimated_cost * (1 + profit_margin_pct / 100));
  const unit_price = roundMoney(quoted_price / quantity);

  const estimation = await Estimation.create({
    estimation_code: await generateFlatCode(Estimation, 'estimation_code', 'EST'),
    inquiry_id,
    drawing_id: drawing?.id || null,
    revision_no,
    quantity,
    rm_weight_kg,
    rm_rate_per_kg,
    material_cost,
    heat_treatment_cost,
    roughing_hours,
    roughing_rate,
    roughing_cost,
    rusting_cost,
    cnc_hours,
    cnc_rate,
    cnc_cost,
    vmc_hours,
    vmc_rate,
    vmc_cost,
    coating_cost,
    marking_cost,
    overhead_cost,
    total_estimated_cost,
    profit_margin_pct,
    quoted_price,
    unit_price,
    currency,
    exchange_rate,
    remarks: data.remarks || null,
  });

  if (inquiry) {
    const nextStatus = revision_no > 1 && ['Quoted', 'Revised'].includes(inquiry.status) ? 'Revised' : 'Estimated';
    await inquiry.update({
      status: ['Approved', 'Converted'].includes(inquiry.status) ? inquiry.status : nextStatus,
      revision_no,
      quantity,
    });
    await RouteCard.update(
      {
        estimation_id: estimation.id,
        unit_price,
        quoted_total: quoted_price,
        estimated_total_cost: total_estimated_cost,
      },
      { where: { inquiry_id: inquiry.id, invoice_id: null } }
    );
  }

  return {
    message: 'CNC & VMC cost estimation generated successfully',
    estimation: formatEstimationResponse(estimation),
  };
}

async function reviseQuotation(inquiryId, data) {
  const inquiry = await Inquiry.findByPk(parseInt(inquiryId, 10));
  if (!inquiry) throw new Error('Inquiry not found');
  if (['Approved', 'Converted'].includes(inquiry.status)) {
    throw new Error('Cannot revise a quotation that has already been approved or converted to a Route Card');
  }
  return calculateEstimation({ ...data, inquiry_id: inquiry.id });
}

/**
 * Stage 2: 1-Click Convert Approved Quote -> Customer PO & Auto-Generated 11-Stage Route Card
 */
async function convertQuoteToRouteCard(inquiryId, payload, user) {
  const result = await sequelize.transaction(async (transaction) => {
    const inquiry = await Inquiry.findByPk(parseInt(inquiryId, 10), {
      include: [
        { model: Customer, as: 'customer' },
        { model: Drawing, as: 'drawings', order: [['id', 'DESC']] },
        { model: Estimation, as: 'estimations', order: [['id', 'DESC']] },
      ],
      transaction,
    });

    if (!inquiry) {
      const err = new Error('Quotation / Inquiry not found');
      err.statusCode = 404;
      throw err;
    }

    if (inquiry.status === 'Converted') {
      const err = new Error('This quotation has already been converted to a Route Card');
      err.statusCode = 400;
      throw err;
    }

    const customerId = await promoteInquiryCustomer(inquiry.id, transaction);
    const latestEst = (inquiry.estimations || []).sort((a, b) => b.id - a.id)[0] || null;
    const latestDrawing = (inquiry.drawings || []).sort((a, b) => b.id - a.id)[0] || null;
    const savedFlow = inquiry.process_flow || {};

    const poNo = payload.customer_po_no || inquiry.customer_po_no || null;
    const poDate = payload.customer_po_date || inquiry.customer_po_date || new Date().toISOString().slice(0, 10);

    await inquiry.update(
      {
        status: 'Converted',
        customer_po_no: poNo,
        customer_po_date: poDate,
        customer_po_file_url: payload.po_file_url || inquiry.customer_po_file_url,
      },
      { transaction }
    );

    const defaultHtReq =
      payload.heat_treatment_required !== undefined
        ? Boolean(payload.heat_treatment_required)
        : savedFlow.heat_treatment_required !== undefined
          ? Boolean(savedFlow.heat_treatment_required)
          : Number(latestEst?.heat_treatment_cost || 0) > 0;
    const defaultRustingReq =
      payload.rusting_required !== undefined
        ? Boolean(payload.rusting_required)
        : savedFlow.rusting_required !== undefined
          ? Boolean(savedFlow.rusting_required)
          : Number(latestEst?.rusting_cost || 0) > 0;
    const defaultCoatingReq =
      payload.coating_required !== undefined
        ? Boolean(payload.coating_required)
        : savedFlow.coating_required !== undefined
          ? Boolean(savedFlow.coating_required)
          : payload.coating_type === 'None'
          ? false
          : Number(latestEst?.coating_cost || 0) > 0 || Boolean(payload.coating_type);
    let defaultCncReq =
      payload.cnc_required !== undefined
        ? Boolean(payload.cnc_required)
        : savedFlow.cnc_required !== undefined
          ? Boolean(savedFlow.cnc_required)
          : Number(latestEst?.cnc_hours || 0) > 0 || Number(latestEst?.cnc_cost || 0) > 0;
    let defaultVmcReq =
      payload.vmc_required !== undefined
        ? Boolean(payload.vmc_required)
        : savedFlow.vmc_required !== undefined
          ? Boolean(savedFlow.vmc_required)
          : Number(latestEst?.vmc_hours || 0) > 0 || Number(latestEst?.vmc_cost || 0) > 0;
    if (
      payload.cnc_required === undefined &&
      payload.vmc_required === undefined &&
      savedFlow.cnc_required === undefined &&
      savedFlow.vmc_required === undefined &&
      !defaultCncReq &&
      !defaultVmcReq
    ) {
      defaultCncReq = true;
      defaultVmcReq = true;
    }

    const routeCard = await routeCardService.createRouteCard(
      {
        customer_id: customerId,
        customer_name: inquiry.customer?.company_name || inquiry.company_name || inquiry.customer_name,
        inquiry_id: inquiry.id,
        estimation_id: latestEst?.id || null,
        quote_no: inquiry.inquiry_code,
        customer_po_no: poNo,
        customer_po_date: poDate,
        po_file_url: payload.po_file_url || inquiry.customer_po_file_url || null,
        part_name: payload.part_name || inquiry.part_name || `Part for ${inquiry.inquiry_code}`,
        part_number: payload.part_number || inquiry.part_number || null,
        drawing_no: payload.drawing_no || latestDrawing?.drawing_code || null,
        drawing_rev: payload.drawing_rev || (latestDrawing ? `Rev-${latestDrawing.version}` : null),
        drawing_file_url: payload.drawing_file_url || latestDrawing?.file_path || null,
        material_grade: payload.material_grade || inquiry.material_grade || null,
        quantity: payload.quantity || latestEst?.quantity || inquiry.quantity || 1,
        priority: payload.priority || 'Normal',
        due_date: payload.due_date || null,
        heat_treatment_required: defaultHtReq,
        heat_treatment_mode: payload.heat_treatment_mode || savedFlow.heat_treatment_mode || 'IN_HOUSE',
        heat_treatment_vendor_id: payload.heat_treatment_vendor_id || savedFlow.heat_treatment_vendor_id || null,
        heat_treatment_department: payload.heat_treatment_department || savedFlow.heat_treatment_department || null,
        heat_treatment_steps: payload.heat_treatment_steps,
        rusting_required: defaultRustingReq,
        rusting_type: payload.rusting_type || savedFlow.rusting_type || 'Anti-Rust Oil Dip',
        rusting_mode: payload.rusting_mode || savedFlow.rusting_mode || 'IN_HOUSE',
        rusting_vendor_id: payload.rusting_vendor_id || savedFlow.rusting_vendor_id || null,
        rusting_department: payload.rusting_department || savedFlow.rusting_department || null,
        coating_required: defaultCoatingReq,
        coating_type: defaultCoatingReq ? payload.coating_type || savedFlow.coating_type || 'Black Oxide' : 'None',
        coating_mode: payload.coating_mode || savedFlow.coating_mode || 'VENDOR',
        coating_vendor_id: payload.coating_vendor_id || savedFlow.coating_vendor_id || null,
        coating_department: payload.coating_department || savedFlow.coating_department || null,
        cnc_required: defaultCncReq,
        vmc_required: defaultVmcReq,
        process_sequence: payload.process_sequence || savedFlow.process_sequence,
        process_flow: savedFlow,
        marking_type: payload.marking_type || 'Laser Marking',
        marking_text: payload.marking_text || null,
        unit_price: latestEst?.unit_price || 0,
        quoted_total: latestEst?.quoted_price || 0,
        estimated_total_cost: latestEst?.total_estimated_cost || 0,
        release_immediately: payload.release_immediately !== false,
        remarks: payload.remarks || inquiry.notes || null,
      },
      user,
      transaction
    );

    return {
      message: 'Quotation converted to Customer PO & 11-Stage Route Card successfully',
      inquiry_code: inquiry.inquiry_code,
      routeCard,
    };
  });

  if (payload?.send_customer_email === true && result?.routeCard?.id) {
    const emailNotificationService = require('./emailNotification.service');
    emailNotificationService.notifyOrderConfirmedAsync(result.routeCard.id);
  }
  return result;
}

async function updateEstimationAmount(inquiryId, { quoted_price }, user = null) {
  const parsedId = parseInt(inquiryId, 10);
  if (Number.isNaN(parsedId)) throw new Error('Invalid inquiry ID');
  const inquiry = await Inquiry.findByPk(parsedId);
  if (inquiry) {
    const invoiced = await isInquiryInvoiced(inquiry.id);
    if (invoiced) {
      const err = new Error('GST Invoice is already created for this Job Card; amount is locked.');
      err.statusCode = 400;
      throw err;
    }
    if (['Approved', 'Converted'].includes(inquiry.status) && !isAdminUser(user)) {
      const err = new Error('Quotation is already approved and locked; only Admin can edit amount before invoicing.');
      err.statusCode = 400;
      throw err;
    }
  }
  const price = Number(quoted_price);
  if (!Number.isFinite(price) || price < 0) throw new Error('Valid quoted price is required');

  const estimation = await Estimation.findOne({
    where: { inquiry_id: parsedId },
    order: [['id', 'DESC']],
  });
  if (!estimation) throw new Error('No estimation found for this quotation');

  const qty = Math.max(1, Number(estimation.quantity || 1));
  const newQuoted = roundMoney(price);
  const newUnit = roundMoney(newQuoted / qty);
  const bd = estimation.cost_breakdown ? { ...estimation.cost_breakdown, manual_quoted_price: newQuoted } : null;

  await estimation.update({
    quoted_price: newQuoted,
    unit_price: newUnit,
    ...(bd ? { cost_breakdown: bd } : {}),
  });

  await RouteCard.update(
    {
      estimation_id: estimation.id,
      unit_price: newUnit,
      quoted_total: newQuoted,
    },
    { where: { inquiry_id: parsedId, invoice_id: null } }
  );

  return getById(parsedId);
}

async function updateDeliveryTerms(inquiryId, { notes }) {
  const parsedId = parseInt(inquiryId, 10);
  if (Number.isNaN(parsedId)) {
    const err = new Error('Invalid inquiry ID');
    err.statusCode = 400;
    throw err;
  }

  const inquiry = await Inquiry.findByPk(parsedId);
  if (!inquiry) {
    const err = new Error('Inquiry not found');
    err.statusCode = 404;
    throw err;
  }

  const cleaned = typeof notes === 'string' ? notes.trim() : '';
  await inquiry.update({ notes: cleaned || null });
  return getById(parsedId);
}

async function deleteInquiry(id) {
  const parsedId = parseInt(id, 10);
  if (Number.isNaN(parsedId)) {
    const err = new Error('Invalid quotation ID');
    err.statusCode = 400;
    throw err;
  }

  return sequelize.transaction(async (transaction) => {
    const inquiry = await Inquiry.findByPk(parsedId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!inquiry) {
      const err = new Error('Quotation / Inquiry not found');
      err.statusCode = 404;
      throw err;
    }

    const linkedRouteCards = await RouteCard.findAll({
      where: { inquiry_id: parsedId },
      attributes: ['id', 'route_card_no'],
      transaction,
    });
    if (linkedRouteCards.length > 0) {
      const nos = linkedRouteCards.map((r) => r.route_card_no).join(', ');
      const err = new Error(
        `Cannot delete Quotation ${inquiry.inquiry_code} because it is linked to Job Card(s): ${nos}. Delete the Job Card(s) first.`
      );
      err.statusCode = 400;
      throw err;
    }

    await Estimation.destroy({ where: { inquiry_id: parsedId }, transaction });
    await Drawing.destroy({ where: { inquiry_id: parsedId }, transaction });
    await inquiry.destroy({ transaction });

    return { deleted: true, id: parsedId, inquiry_code: inquiry.inquiry_code };
  });
}

module.exports = {
  list,
  getById,
  create,
  deleteInquiry,
  uploadDrawing,
  approveDrawing,
  updateStatus,
  saveProcessFlow,
  normalizeProcessSteps,
  normalizeProcessSequence,
  ALLOWED_PROCESS_STAGES,
  STAGE_DEFAULT_NAMES,
  promoteInquiryCustomer,
  calculateEstimation,
  updateEstimationAmount,
  updateDeliveryTerms,
  reviseQuotation,
  convertQuoteToRouteCard,
};
