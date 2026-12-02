function isS3Enabled() {
  if (process.env.STORAGE_PROVIDER === 'local') {
    return false;
  }
  return Boolean(
    process.env.S3_BUCKET_NAME
    && process.env.AWS_ACCESS_KEY_ID
    && process.env.AWS_SECRET_ACCESS_KEY
  );
}

module.exports = {
  isS3Enabled,
  region: process.env.AWS_REGION || 'ap-south-1',
  bucket: process.env.S3_BUCKET_NAME || '',
  signedUrlExpirySeconds: parseInt(process.env.S3_SIGNED_URL_EXPIRY_SECONDS || '3600', 10),
};
