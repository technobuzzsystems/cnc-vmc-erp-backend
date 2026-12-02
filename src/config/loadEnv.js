const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const root = path.resolve(__dirname, '../..');
const demoEnvPath = path.join(root, '.env.demo');
const DEMO_DB_NAME = 'laser_erp_demo';
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const BLOCKED_MARKERS = ['hindustan', 'technobuzz', 'hindustanlaser'];

let loaded = false;

function containsBlockedMarker(value) {
  const text = String(value || '').toLowerCase();
  
  // Whitelist the specific demo domain
  const sanitized = text.replace(/https?:\/\/lasererp\.technobuzzsystems\.com/g, '');
  
  return BLOCKED_MARKERS.some((marker) => sanitized.includes(marker));
}

function assertDemoIsolation() {
  const dbName = String(process.env.DB_NAME || '').trim();
  const dbHost = String(process.env.DB_HOST || '').trim().toLowerCase();
  const storageProvider = String(process.env.STORAGE_PROVIDER || '').trim().toLowerCase();

  if (dbName !== DEMO_DB_NAME) {
    throw new Error(
      `Refusing to start: demo branch requires DB_NAME=${DEMO_DB_NAME} (got "${dbName}").`
    );
  }

  if (!LOCAL_HOSTS.has(dbHost)) {
    throw new Error(
      `Refusing to start: demo database host must be local (got "${dbHost}").`
    );
  }

  if (storageProvider !== 'local') {
    throw new Error(
      'Refusing to start: demo branch requires STORAGE_PROVIDER=local so files are not sent to a company bucket.'
    );
  }

  const watched = [
    ['APP_URL', process.env.APP_URL],
    ['CORS_ORIGINS', process.env.CORS_ORIGINS],
    ['SMTP_USER', process.env.SMTP_USER],
    ['SMTP_FROM', process.env.SMTP_FROM],
    ['S3_BUCKET_NAME', process.env.S3_BUCKET_NAME],
  ];

  for (const [name, value] of watched) {
    if (containsBlockedMarker(value)) {
      throw new Error(`Refusing to start: ${name} still points at the company environment.`);
    }
  }
}

function loadDemoEnv() {
  if (loaded) return;
  loaded = true;

  if (!fs.existsSync(demoEnvPath)) {
    const demoExamplePath = path.join(root, '.env.demo.example');
    if (fs.existsSync(demoExamplePath)) {
      let exampleContent = fs.readFileSync(demoExamplePath, 'utf8');
      exampleContent = exampleContent
        .replace('DB_PASS=', 'DB_PASS=1234')
        .replace('JWT_SECRET=', 'JWT_SECRET=super_secret_laser_erp_jwt_key_2026_demo')
        .replace('REFRESH_SECRET=', 'REFRESH_SECRET=super_secret_laser_erp_refresh_jwt_key_2026_demo');
      fs.writeFileSync(demoEnvPath, exampleContent, 'utf8');
      console.log('Auto-created missing .env.demo from .env.demo.example with local defaults.');
    } else {
      throw new Error(
        'Missing .env.demo. Copy .env.demo.example to .env.demo. This branch does not read .env.'
      );
    }
  }

  // Demo settings replace anything already present in the process environment.
  dotenv.config({ path: demoEnvPath, override: true });
  assertDemoIsolation();
}

loadDemoEnv();

module.exports = {
  DEMO_DB_NAME,
  loadDemoEnv,
};
