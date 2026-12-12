import type { Request, RequestHandler } from 'express';
import multer from 'multer';
import type { Config } from '../config';
import { AppError } from '../lib/appError';

export type UploadedFile = { bytes: Uint8Array; originalName: string };

const MB = 1024 * 1024;

function toAppError(error: unknown): AppError {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than the upload limit');
  }
  return new AppError(400, 'VALIDATION_ERROR', 'Send one file in the "file" field');
}

export function uploadFile(config: Config): RequestHandler {
  const single = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadMb * MB, files: 1 },
  }).single('file');
  return (req, res, next) => {
    single(req, res, (error: unknown) => next(error ? toAppError(error) : undefined));
  };
}

export function uploadedFile(req: Request): UploadedFile {
  if (!req.file) throw new AppError(400, 'FILE_REQUIRED', 'Choose a file to upload');
  return { bytes: req.file.buffer, originalName: req.file.originalname };
}
