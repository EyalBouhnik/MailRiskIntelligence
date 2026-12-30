/** Early, friendly checks. The server enforces the same shared limits. */
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  MAX_PASTE_CHARS,
  MAX_UPLOAD_BYTES,
} from '@mri/contracts';
import { formatBytes } from '../format.js';

export function validatePaste(text: string): string | null {
  if (!text.trim()) return 'Paste the email text first.';
  if (text.length > MAX_PASTE_CHARS) {
    return `This text is ${text.length.toLocaleString('en-US')} characters. The limit is ${MAX_PASTE_CHARS.toLocaleString('en-US')}.`;
  }
  return null;
}

export function validateFile(file: File | null): string | null {
  if (!file) return 'Choose a file first.';
  const name = file.name.toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.some((extension) => name.endsWith(extension))) {
    return 'This file type is not supported. Use a .txt, .pdf or .eml file.';
  }
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) {
    return `This file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_UPLOAD_BYTES)}.`;
  }
  return null;
}
