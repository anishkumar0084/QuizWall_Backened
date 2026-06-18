import { v2 as cloudinary } from 'cloudinary';

import { config } from '../config/env';
import { HttpError } from '../utils/httpError';

function configured(): boolean {
  return !!(
    config.CLOUDINARY_CLOUD_NAME &&
    config.CLOUDINARY_API_KEY &&
    config.CLOUDINARY_API_SECRET
  );
}

export function ensureCloudinaryForAvatarUpload(): void {
  if (!configured()) {
    throw new HttpError(503, 'Avatar uploads are disabled (missing CLOUDINARY_* env)');
  }
  cloudinary.config({
    cloud_name: config.CLOUDINARY_CLOUD_NAME,
    api_key: config.CLOUDINARY_API_KEY,
    api_secret: config.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/**
 * Upload avatar to `nebulaquiz/avatars/{userId}` (overwrite). Returns HTTPS URL stored on `users.avatar`.
 */
export async function uploadUserAvatar(buffer: Buffer, userId: string): Promise<string> {
  ensureCloudinaryForAvatarUpload();
  const publicId = `nebulaquiz/avatars/${userId}`;
  const result = await new Promise<{ secure_url?: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        public_id: publicId,
        overwrite: true,
        invalidate: true,
        resource_type: 'image',
        transformation: [{ width: 512, height: 512, crop: 'limit' }],
      },
      (err, res) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(res ?? {});
      }
    );
    stream.end(buffer);
  });
  const url = result.secure_url;
  if (!url) {
    throw new HttpError(500, 'Avatar upload returned no URL');
  }
  return url;
}
