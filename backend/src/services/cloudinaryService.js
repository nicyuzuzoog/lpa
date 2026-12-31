import { createHash } from 'node:crypto';
import ApiError from '../utils/ApiError.js';

export function cloudinaryReceiptConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new ApiError(503, 'Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to the backend environment.');
  }
  return {
    cloudName,
    apiKey,
    apiSecret,
    folder: (process.env.CLOUDINARY_UNIFORM_RECEIPTS_FOLDER || 'lpa/uniform-receipts').trim(),
  };
}

export function cloudinaryInventoryConfig() {
  const config = cloudinaryReceiptConfig();
  return {
    ...config,
    folder: (process.env.CLOUDINARY_INVENTORY_RECEIPTS_FOLDER || 'lpa/inventory-receipts').trim(),
  };
}

export function signCloudinaryUpload(params, apiSecret) {
  const canonical = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`).digest('hex');
}
