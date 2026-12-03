const express = require('express');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
const cookieParser = require('cookie-parser');
require('./config/loadEnv');

const authRoutes = require('./routes/auth.routes');
const customerRoutes = require('./routes/customer.routes');
const inquiryRoutes = require('./routes/inquiry.routes');
const routeCardRoutes = require('./routes/routeCard.routes');
const rmInventoryRoutes = require('./routes/rmInventory.routes');
const billingRoutes = require('./routes/billing.routes');
const pdfRoutes = require('./routes/pdf.routes');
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
const storageRoutes = require('./routes/storage.routes');
const emailRoutes = require('./routes/email.routes');
const adminNotificationRoutes = require('./routes/adminNotification.routes');
const searchRoutes = require('./routes/search.routes');
const { swaggerUi, swaggerSpec } = require('./config/swagger');
const securityMiddleware = require('./middleware/security.middleware');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.set('trust proxy', 1);

const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:4200,http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);

app.use(compression());
app.use(securityMiddleware.helmet);
app.use(securityMiddleware.xss);
app.use(securityMiddleware.limiter);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ limit: '5mb', extended: true }));

// Static local uploads (Drawings, Customer POs, Mill Test Certificates)
app.use('/uploads', express.static(path.join(__dirname, '../uploads'), { maxAge: '1d' }));

// Swagger API Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Core Auth & RBAC Routes
app.use('/api/auth', authRoutes);
app.use('/api', rolePermissionRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/users', userRoutes);

// Stage 1: Quotations & Inquiries
app.use('/api/inquiries', inquiryRoutes);

// Stages 2-11: CNC & VMC Stage-Gate Route Cards & Raw Material Inventory
app.use('/api/route-cards', routeCardRoutes);
app.use('/api/rm-inventory', rmInventoryRoutes);

// Stage 11: Billing, GST Invoicing, Payments & Profitability
app.use('/api', billingRoutes);

// Server-Side PDF Generation (Quotation, Route Card, Challans, QC Cert, Dispatch Pack, GST Invoice)
app.use('/api/pdf', pdfRoutes);

// Master Data & Procurement
app.use('/api/customers', customerRoutes);
app.use('/api/machines', machineRoutes);
app.use('/api/units', unitRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/vendor-item-prices', vendorItemPriceRoutes);
app.use('/api/purchase-orders', purchaseOrderRoutes);

// Management Dashboard, Search, Storage, Email & Notifications
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/admin-notifications', adminNotificationRoutes);

// Health / Root endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'CNC & VMC Manufacturing ERP API',
    version: '2.0.0',
    workflow: '11-Stage Stage-Gate Route Card',
    status: 'online',
  });
});

app.use(errorHandler);

module.exports = app;
