import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';

const avatarStorage = multer.memoryStorage();

export const profileAvatarMulter = multer({
  storage: avatarStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    if (ok) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, or WebP images are allowed'));
    }
  },
});

/** Multer middleware with JSON error bodies for oversized / invalid uploads. */
export function profileAvatarUploadMiddleware(req: Request, res: Response, next: NextFunction): void {
  profileAvatarMulter.single('photo')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ success: false, message: 'Image too large (max 2 MB)' });
        return;
      }
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Invalid upload';
    res.status(400).json({ success: false, message: msg });
  });
}
