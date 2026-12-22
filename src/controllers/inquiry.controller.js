const inquiryService = require('../services/inquiry.service');
const inquiryEmailService = require('../services/inquiryEmail.service');
const storageService = require('../services/storage.service');
const { buildInquiryDrawingKey } = require('../utils/storageHelpers');

exports.createInquiry = async (req, res) => {
  try {
    const inquiry = await inquiryService.create(req.body);
    res.status(201).json(inquiry);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getInquiries = async (req, res) => {
  try {
    const result = await inquiryService.list(req.query);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getInquiryById = async (req, res) => {
  try {
    const inquiry = await inquiryService.getById(req.params.id);
    if (!inquiry) return res.status(404).json({ error: 'Inquiry not found' });
    res.json(inquiry);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.uploadDrawing = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'File upload is required' });
    }

    const inquiryId = req.body.inquiry_id ? parseInt(req.body.inquiry_id, 10) : null;
    const storageKey = buildInquiryDrawingKey(inquiryId, req.file.originalname);
    const uploaded = await storageService.uploadFile({
      buffer: req.file.buffer,
      key: storageKey,
      contentType: req.file.mimetype,
    });

    const drawing = await inquiryService.uploadDrawing({
      inquiry_id: req.body.inquiry_id,
      filename: req.body.filename || req.file.originalname,
      file_type: req.body.file_type || req.file.originalname.split('.').pop(),
      version: req.body.version,
      file_path: uploaded.file_path,
    });

    res.status(201).json(drawing);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.approveDrawing = async (req, res) => {
  try {
    const drawing = await inquiryService.approveDrawing(req.params.id, req.user.id);
    if (!drawing) return res.status(404).json({ error: 'Drawing not found' });
    res.json({ message: 'Drawing approved successfully', drawing });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.saveProcessFlow = async (req, res) => {
  try {
    const inquiry = await inquiryService.saveProcessFlow(req.params.id, req.body);
    res.json({ message: 'Process flow saved successfully', inquiry });
  } catch (error) {
    res.status(error.statusCode || 400).json({ error: error.message });
  }
};

exports.calculateEstimation = async (req, res) => {
  try {
    const result = await inquiryService.calculateEstimation(req.body, req.user);
    res.status(201).json(result);
  } catch (error) {
    res.status(error.statusCode || 400).json({ error: error.message });
  }
};

exports.reviseQuotation = async (req, res) => {
  try {
    const result = await inquiryService.reviseQuotation(req.params.id, req.body);
    res.status(201).json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.convertToRouteCard = async (req, res) => {
  try {
    const result = await inquiryService.convertQuoteToRouteCard(req.params.id, req.body, req.user);
    res.status(201).json({ success: true, ...result });
  } catch (error) {
    res.status(error.statusCode || 400).json({ error: error.message });
  }
};

exports.updateInquiryStatus = async (req, res) => {
  try {
    const inquiry = await inquiryService.updateStatus(req.params.id, req.body);
    res.json({ message: 'Inquiry status updated successfully', inquiry });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.approveInquiry = async (req, res) => {
  try {
    const inquiry = await inquiryService.updateStatus(req.params.id, { status: 'Approved' });
    res.json({ message: 'Quotation approved successfully', inquiry });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.closeInquiry = async (req, res) => {
  try {
    const inquiry = await inquiryService.updateStatus(req.params.id, { status: 'Closed' });
    res.json({ message: 'Inquiry closed successfully', inquiry });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.sendQuotationEmail = async (req, res) => {
  try {
    const inquiryId = parseInt(req.params.id, 10);
    const drawingId = req.body.drawing_id ? parseInt(req.body.drawing_id, 10) : null;
    const estimationId = req.body.estimation_id ? parseInt(req.body.estimation_id, 10) : null;

    const result = await inquiryEmailService.sendQuotationEmail(inquiryId, drawingId, estimationId);
    if (!result.success) {
      return res.status(500).json({ error: result.error || 'Failed to send quotation email' });
    }

    res.json({
      message: `Quotation email sent successfully to ${result.recipientEmail}`,
      recipientEmail: result.recipientEmail,
      estimationCode: result.estimationCode,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.updateEstimationAmount = async (req, res) => {
  try {
    const inquiry = await inquiryService.updateEstimationAmount(req.params.id, req.body, req.user);
    res.json({ message: 'Quotation amount updated', inquiry });
  } catch (error) {
    res.status(error.statusCode || 400).json({ error: error.message });
  }
};

exports.updateDeliveryTerms = async (req, res) => {
  try {
    const inquiry = await inquiryService.updateDeliveryTerms(req.params.id, req.body);
    res.json({ message: 'Terms of Delivery updated', inquiry });
  } catch (error) {
    res.status(error.statusCode || 400).json({ error: error.message });
  }
};

exports.deleteInquiry = async (req, res) => {
  try {
    const result = await inquiryService.deleteInquiry(req.params.id);
    res.json({ message: `Quotation ${result.inquiry_code} deleted successfully`, ...result });
  } catch (error) {
    res.status(error.statusCode || 400).json({ error: error.message });
  }
};
