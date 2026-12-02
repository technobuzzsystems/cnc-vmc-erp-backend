const fs = require('fs/promises');
const path = require('path');
const { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const storageConfig = require('../config/storage.config');
const { isS3StorageKey, isLocalUploadPath } = require('../utils/storageHelpers');

let s3Client = null;

function getS3Client() {
  if (!s3Client) {
    s3Client = new S3Client({
      region: storageConfig.region,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

async function uploadFile({ buffer, key, contentType }) {
  if (!storageConfig.isS3Enabled()) {
    const uploadsRoot = path.join(__dirname, '../../uploads');
    const relativeKey = key.replace(/^\/+/, '');
    const absolutePath = path.join(uploadsRoot, relativeKey);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, buffer);
    return {
      key: relativeKey,
      file_path: `/uploads/${relativeKey}`,
      size: buffer.length,
    };
  }

  await getS3Client().send(new PutObjectCommand({
    Bucket: storageConfig.bucket,
    Key: key,
    Body: buffer,
    ContentType: contentType || 'application/octet-stream',
  }));

  return {
    key,
    file_path: key,
    size: buffer.length,
  };
}

async function deleteFile(filePath) {
  if (!filePath) return;

  if (isS3StorageKey(filePath) && storageConfig.isS3Enabled()) {
    await getS3Client().send(new DeleteObjectCommand({
      Bucket: storageConfig.bucket,
      Key: filePath,
    }));
    return;
  }

  if (isLocalUploadPath(filePath)) {
    const uploadsRoot = path.join(__dirname, '../../uploads');
    const relativePath = filePath.replace(/^\/uploads\/?/, '');
    const absolutePath = path.join(uploadsRoot, relativePath);
    try {
      await fs.unlink(absolutePath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }
}

async function getSignedDownloadUrl(key) {
  if (!storageConfig.isS3Enabled()) {
    throw new Error('S3 storage is not configured');
  }

  const command = new GetObjectCommand({
    Bucket: storageConfig.bucket,
    Key: key,
  });

  return getSignedUrl(getS3Client(), command, {
    expiresIn: storageConfig.signedUrlExpirySeconds,
  });
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function getFileBuffer(filePath) {
  if (!filePath) {
    throw new Error('File path is required');
  }

  if (isS3StorageKey(filePath) && storageConfig.isS3Enabled()) {
    const response = await getS3Client().send(new GetObjectCommand({
      Bucket: storageConfig.bucket,
      Key: filePath,
    }));
    return streamToBuffer(response.Body);
  }

  if (isLocalUploadPath(filePath)) {
    const uploadsRoot = path.join(__dirname, '../../uploads');
    const relativePath = filePath.replace(/^\/uploads\/?/, '');
    const absolutePath = path.join(uploadsRoot, relativePath);
    return fs.readFile(absolutePath);
  }

  throw new Error('Unsupported file storage path');
}

module.exports = {
  uploadFile,
  deleteFile,
  getSignedDownloadUrl,
  getFileBuffer,
  isS3Enabled: storageConfig.isS3Enabled,
};
