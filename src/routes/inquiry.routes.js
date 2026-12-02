const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const inquiryController = require('../controllers/inquiry.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/acad',
  'application/x-acad',
  'application/octet-stream',
  'image/vnd.dwg',
  'text/plain',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.dxf', '.dwg', '.png', '.jpg', '.jpeg', '.lst', '.txt']);

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXTENSIONS.has(ext) || ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
      return;
    }
    cb(new Error('Invalid file type. Allowed: PDF, DXF, DWG, PNG, JPG, LST'));
  },
});

router.use(authenticateToken);

/**
 * @openapi
 * /api/inquiries:
 *   post:
 *     summary: Create a new inquiry
 *     tags: [Inquiries]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - customer_id
 *             properties:
 *               customer_id:
 *                 type: integer
 *                 example: 1
 *               source:
 *                 type: string
 *                 enum: [Email, WhatsApp, Manual]
 *                 default: Manual
 *               notes:
 *                 type: string
 *     responses:
 *       201:
 *         description: Inquiry created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Inquiry'
 *       400:
 *         description: Invalid input parameters
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.post('/', authorize('inquiries.create', 'jobcards.create'), inquiryController.createInquiry);

/**
 * @openapi
 * /api/inquiries:
 *   get:
 *     summary: Retrieve paginated list of inquiries
 *     tags: [Inquiries]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search by customer name, company, or inquiry notes
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Received, Estimated, Quoted, Approved, Rejected]
 *       - in: query
 *         name: source
 *         schema:
 *           type: string
 *           enum: [Email, WhatsApp, Manual]
 *       - in: query
 *         name: customer_id
 *         schema:
 *           type: integer
 *       - in: query
 *         name: sortBy
 *         schema:
 *           type: string
 *           enum: [created_at, status, source]
 *           default: created_at
 *       - in: query
 *         name: sortOrder
 *         schema:
 *           type: string
 *           enum: [ASC, DESC]
 *           default: DESC
 *     responses:
 *       200:
 *         description: Paginated inquiries with customers and drawings
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 total:
 *                   type: integer
 *                 page:
 *                   type: integer
 *                 limit:
 *                   type: integer
 *                 inquiries:
 *                   type: array
 *                   items:
 *                     allOf:
 *                       - $ref: '#/components/schemas/Inquiry'
 *                       - type: object
 *                         properties:
 *                           customer:
 *                             $ref: '#/components/schemas/Customer'
 *                           drawings:
 *                             type: array
 *                             items:
 *                               $ref: '#/components/schemas/Drawing'
 *       400:
 *         description: Invalid query parameters
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.get('/', authorize('inquiries.view', 'jobcards.view', 'jobcards.create'), inquiryController.getInquiries);

/**
 * @openapi
 * /api/inquiries/drawings/upload:
 *   post:
 *     summary: Upload a drawing file (PDF, DXF, DWG, PNG, JPG)
 *     tags: [Drawings]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               inquiry_id:
 *                 type: integer
 *                 example: 1
 *                 description: Optional inquiry ID to link this drawing to
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: The file to upload
 *     responses:
 *       201:
 *         description: Drawing uploaded and created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Drawing'
 *       400:
 *         description: No file uploaded
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.post('/drawings/upload', authorize('inquiries.create', 'jobcards.create', 'inquiries.edit'), (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'File upload failed' });
    }
    next();
  });
}, inquiryController.uploadDrawing);

/**
 * @openapi
 * /api/inquiries/drawings/{id}/approve:
 *   post:
 *     summary: Approve an uploaded drawing
 *     tags: [Drawings]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *           example: 1
 *         description: The drawing ID
 *     responses:
 *       200:
 *         description: Drawing approved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Drawing'
 *       404:
 *         description: Drawing not found
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.post('/drawings/:id/approve', authorize('inquiries.approve', 'inquiries.edit'), inquiryController.approveDrawing);

/**
 * @openapi
 * /api/inquiries/estimations/calculate:
 *   post:
 *     summary: Calculate costs and quote price for a drawing estimation
 *     tags: [Estimations]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - drawing_id
 *             properties:
 *               inquiry_id:
 *                 type: integer
 *                 example: 1
 *               drawing_id:
 *                 type: integer
 *                 example: 1
 *               material_cost:
 *                 type: number
 *                 default: 0
 *               cutting_cost:
 *                 type: number
 *                 default: 0
 *               bending_cost:
 *                 type: number
 *                 default: 0
 *               labour_cost:
 *                 type: number
 *                 default: 0
 *               machine_cost:
 *                 type: number
 *                 default: 0
 *               gas_cost:
 *                 type: number
 *                 default: 0
 *               overhead_cost:
 *                 type: number
 *                 default: 0
 *               profit_margin_pct:
 *                 type: number
 *                 default: 20
 *     responses:
 *       201:
 *         description: Estimation completed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Estimation'
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal Server Error
 */
router.post('/estimations/calculate', authorize('inquiries.create', 'inquiries.edit', 'jobcards.create'), inquiryController.calculateEstimation);

router.post('/:id/approve', authorize('inquiries.approve', 'inquiries.edit', 'inquiries.create'), inquiryController.approveInquiry);
router.patch('/:id/status', authorize('inquiries.edit', 'inquiries.approve'), inquiryController.updateInquiryStatus);

/**
 * POST /api/inquiries/:id/close
 * Close an inquiry — stops auto email reminders
 */
router.post('/:id/close', authorize('inquiries.edit', 'inquiries.approve', 'inquiries.create'), inquiryController.closeInquiry);

/**
 * POST /api/inquiries/:id/send-quotation
 * Send a formal quotation email to the inquiry's customer
 * Body: { drawing_id?: number, estimation_id?: number }
 */
router.post('/:id/send-quotation', authorize('inquiries.edit', 'inquiries.create'), inquiryController.sendQuotationEmail);

module.exports = router;

