const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const root = path.resolve(__dirname, '../..');
const envPath = path.join(root, '.env');
const envExamplePath = path.join(root, '.env.example');

let loaded = false;

function loadEnv() {
  if (loaded) return;
  loaded = true;

  if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
    fs.copyFileSync(envExamplePath, envPath);
    console.log('Auto-created .env from .env.example');
  }

  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  } else {
    dotenv.config();
  }

  // Provide safe local defaults if not explicitly set
  process.env.DB_NAME = process.env.DB_NAME || 'cnc_vmc_erp';
  process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
  process.env.DB_PORT = process.env.DB_PORT || '5432';
  process.env.DB_USER = process.env.DB_USER || 'postgres';
  process.env.STORAGE_PROVIDER = process.env.STORAGE_PROVIDER || 'local';
}

loadEnv();

module.exports = {
  loadEnv,
};
