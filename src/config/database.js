const { Sequelize } = require('sequelize');
const { Client } = require('pg');
require('./loadEnv');

const dbConfigs = require('./database-config');
const env = process.env.NODE_ENV || 'development';
const config = dbConfigs[env];

async function ensureDatabaseExists() {
  const client = new Client({
    host: config.host,
    port: config.port,
    user: config.username,
    password: config.password,
    database: 'postgres', // Connect to default pg database
  });

  try {
    await client.connect();
    const res = await client.query(`SELECT 1 FROM pg_database WHERE datname='${config.database}'`);
    if (res.rowCount === 0) {
      console.log(`Database "${config.database}" does not exist. Creating...`);
      await client.query(`CREATE DATABASE "${config.database}"`);
      console.log(`Database "${config.database}" created successfully.`);
    }
  } catch (err) {
    console.error('Error checking/creating database:', err.message);
  } finally {
    await client.end();
  }
}

const sequelize = new Sequelize(config.database, config.username, config.password, {
  host: config.host,
  port: config.port,
  dialect: config.dialect || 'postgres',
  logging: config.logging, // Set to console.log to debug SQL queries
  pool: {
    max: 15,
    min: 2,
    acquire: 30000,
    idle: 10000,
  },
  define: {
    timestamps: true,
    underscored: true,
  },
});

module.exports = {
  sequelize,
  ensureDatabaseExists,
};
