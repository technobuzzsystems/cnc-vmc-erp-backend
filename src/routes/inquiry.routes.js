const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const inquiryController = require('../controllers/inquiry.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/acad',
  'application/x-acad',
  'application/step',
  'application/octet-stream',
  'image/vnd.dwg',
  'text/plain',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.dxf',
  '.dwg',
  '.step',
  '.stp',
  '.iges',
  '.igs',
  '.png',
  '.jpg',
  '.jpeg',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXTENSIONS.has(ext) || ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
      return;
    }
    cb(new Error('Invalid file type. Allowed: PDF, DXF, DWG, STEP, STP, IGES, PNG, JPG'));
  },
});

router.use(authenticateToken);

router.post('/', authorize('inquiries.create', 'quotation.create'), inquiryController.createInquiry);
router.get('/', authorize('inquiries.view', 'quotation.view'), inquiryController.getInquiries);
router.get('/:id', authorize('inquiries.view', 'quotation.view'), inquiryController.getInquiryById);

router.post('/drawings', authorize('inquiries.create', 'quotation.create'), upload.single('file'), inquiryController.uploadDrawing);
router.patch('/drawings/:id/approve', authorize('inquiries.approve', 'quotation.approve'), inquiryController.approveDrawing);

router.patch('/:id/process-flow', authorize('inquiries.create', 'inquiries.edit', 'quotation.create', 'quotation.edit'), inquiryController.saveProcessFlow);
router.post('/estimations', authorize('quotation.create', 'quotation.edit'), inquiryController.calculateEstimation);
router.patch('/:id/estimation-amount', authorize('quotation.approve', 'inquiries.approve'), inquiryController.updateEstimationAmount);
router.patch('/:id/delivery-terms', authorize('quotation.approve', 'inquiries.approve'), inquiryController.updateDeliveryTerms);
router.post('/:id/revise', authorize('quotation.edit', 'quotation.create'), inquiryController.reviseQuotation);
router.post('/:id/convert-to-route-card', authorize('quotation.approve', 'route_cards.create'), inquiryController.convertToRouteCard);

router.patch('/:id/status', authorize('inquiries.edit', 'quotation.edit'), inquiryController.updateInquiryStatus);
router.patch('/:id/approve', authorize('inquiries.approve', 'quotation.approve'), inquiryController.approveInquiry);
router.patch('/:id/close', authorize('inquiries.edit'), inquiryController.closeInquiry);
router.post('/:id/send-quotation', authorize('quotation.create', 'quotation.edit'), inquiryController.sendQuotationEmail);
router.delete('/:id', authorize('inquiries.delete', 'quotation.delete'), inquiryController.deleteInquiry);

module.exports = router;
