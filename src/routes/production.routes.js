const express = require('express');
const multer = require('multer');
const path = require('path');
const router = express.Router();
const productionController = require('../controllers/production.controller');
const productionReportController = require('../controllers/productionReport.controller');
const { authenticateToken, authorize } = require('../middleware/auth');
const {
  ALLOWED_EXTENSIONS,
  MAX_FILE_SIZE_BYTES,
  ERROR_CODES,
} = require('../validations/productionReport.validation');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    if (ALLOWED_EXTENSIONS.has(ext)) {
      cb(null, true);
      return;
    }
    const error = new Error(`Invalid file type. Allowed: ${[...ALLOWED_EXTENSIONS].join(', ')}`);
    error.code = ERROR_CODES.INVALID_FILE_TYPE;
    cb(error);
  },
});

router.use(authenticateToken);

/**
 * @openapi
 * /api/production-reports/parse:
 *   post:
 *     summary: Upload and parse a machine Production Report (PDF/image)
 *     tags: [Production Reports]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [file]
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *               job_card_id:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Parsed production report JSON for user review
 *       400:
 *         description: Invalid file or parse failure
 */
router.post(
  '/parse',
  authorize('jobcards.create', 'jobcards.edit', 'production.charges.manage', 'production.cutting.manage'),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (!err) {
        next();
        return;
      }
      const code = err.code === 'LIMIT_FILE_SIZE'
        ? ERROR_CODES.FILE_TOO_LARGE
        : (err.code || ERROR_CODES.INVALID_FILE_TYPE);
      const message = err.code === 'LIMIT_FILE_SIZE'
        ? 'File exceeds maximum size of 25MB'
        : err.message;
      res.status(400).json({ error: message, code });
    });
  },
  productionReportController.parse
);

/**
 * @openapi
 * /api/production-reports/{jobCardId}/confirm:
 *   post:
 *     summary: Confirm reviewed Production Report values and save
 *     tags: [Production Reports]
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/:jobCardId/confirm',
  authorize('jobcards.create', 'jobcards.edit', 'production.charges.manage', 'production.cutting.manage'),
  productionReportController.confirm
);

/**
 * @openapi
 * /api/production-reports:
 *   post:
 *     summary: Create a new production nesting report
 *     tags: [Production Reports]
 *     security:
 *       - bearerAuth: []
 */
router.post('/', productionController.create);

/**
 * @openapi
 * /api/production-reports/job-card/{jobCardId}:
 *   get:
 *     summary: Get production nesting report by Job Card ID
 *     tags: [Production Reports]
 *     security:
 *       - bearerAuth: []
 */
router.get('/job-card/:jobCardId', productionController.getByJobCardId);

/**
 * @openapi
 * /api/production-reports/analytics/summary:
 *   get:
 *     summary: Get nesting and production analytics summary
 *     tags: [Production Reports]
 *     security:
 *       - bearerAuth: []
 */
router.get('/analytics/summary', productionController.getAnalyticsSummary);

router.get('/daily-report', productionReportController.getDailyReport);
module.exports = router;

/**
 * @openapi
 * /api/production-reports/daily-report:
 *   get:
 *     summary: Get Daily Production Report
 *     tags: [Production Reports]
 *     security:
 *       - bearerAuth: []
 */
router.get('/daily-report', productionReportController.getDailyReport);
