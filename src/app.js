const express = require('express');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
require('./config/loadEnv');

const authRoutes = require('./routes/auth.routes');
const customerRoutes = require('./routes/customer.routes');
const jobCardRoutes = require('./routes/jobcard.routes');
const productionRoutes = require('./routes/production.routes');
const inquiryRoutes = require('./routes/inquiry.routes');
const billingRoutes = require('./routes/billing.routes');
const machineRoutes = require('./routes/machine.routes');
const unitRoutes = require('./routes/unit.routes');
const materialRoutes = require('./routes/material.routes');
const vendorRoutes = require('./routes/vendor.routes');
const itemRoutes = require('./routes/item.routes');
const vendorItemPriceRoutes = require('./routes/vendorItemPrice.routes');
const purchaseOrderRoutes = require('./routes/purchaseOrder.routes');
const rolePermissionRoutes = require('./routes/role-permission.routes');
const permissionRoutes = require('./routes/permission.routes');
const roleRoutes = require('./routes/role.routes');
const userRoutes = require('./routes/user.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const qcInspectionRoutes = require('./routes/qc-inspection.routes');
const storageRoutes = require('./routes/storage.routes');
const sheetInventoryRoutes = require('./routes/sheetInventory.routes');
const customerInventoryRoutes = require('./routes/customerInventory.routes');
const emailRoutes = require('./routes/email.routes');
const adminNotificationRoutes = require('./routes/adminNotification.routes');
const searchRoutes = require('./routes/search.routes');
const chatRoutes = require('./routes/chat.routes');
const { swaggerUi, swaggerSpec } = require('./config/swagger');
const cookieParser = require('cookie-parser');
const securityMiddleware = require('./middleware/security.middleware');

const app = express();

// Trust reverse proxy (useful for rate limiting when behind Angular dev server/Nginx)
app.set('trust proxy', 1);

const allowedOrigins = (
  process.env.CORS_ORIGINS || 'http://localhost:4200,http://localhost:3000'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients and same-origin requests with no Origin header.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);

// Security Middlewares
app.use(compression());
app.use(securityMiddleware.helmet);
app.use(securityMiddleware.xss);
app.use(securityMiddleware.limiter);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ limit: '5mb', extended: true }));

// Serve uploaded drawing files
app.use('/uploads', express.static(path.join(__dirname, '../uploads'), { maxAge: '1d' }));

// Swagger API Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/job-cards', jobCardRoutes);
app.use('/api/production-reports', productionRoutes);
app.use('/api/inquiries', inquiryRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/sheet-inventory', sheetInventoryRoutes);
app.use('/api/customer-inventory', customerInventoryRoutes);
app.use('/api/email', emailRoutes);
app.use('/api', billingRoutes);
app.use('/api/machines', machineRoutes);
app.use('/api/units', unitRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/vendor-item-prices', vendorItemPriceRoutes);
app.use('/api/purchase-orders', purchaseOrderRoutes);
app.use('/api', rolePermissionRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/search', searchRoutes);
app.use('/api', qcInspectionRoutes);
app.use('/api/admin-notifications', adminNotificationRoutes);
app.use('/api/chat', chatRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({ message: 'Laser & Bending ERP API v1.0.0 is online.' });
});

// Error handling middleware
const errorHandler = require('./middleware/errorHandler');
app.use(errorHandler);

module.exports = app;
