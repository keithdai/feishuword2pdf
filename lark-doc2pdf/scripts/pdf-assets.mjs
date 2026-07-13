import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const MIME_TYPES = {
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

const IMAGE_REFERENCE = /!\[([^\]]*)\]\(([^)]+)\)|<img\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;

function detectMimeType(content, localPath) {
  if (content.length >= 4 && content.subarray(0, 4).equals(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))) {
    return 'image/jpeg';
  }
  if (content.length >= 4 && content.subarray(0, 4).equals(Buffer.from([0xff, 0xd8, 0xff, 0xdb]))) {
    return 'image/jpeg';
  }
  if (content.length >= 4 && content.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
    return 'image/png';
  }
  if (content.length >= 6 && ['GIF87a', 'GIF89a'].includes(content.toString('ascii', 0, 6))) {
    return 'image/gif';
  }
  if (content.length >= 12 && content.toString('ascii', 0, 4) === 'RIFF' &&
    content.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  if (content.toString('utf8', 0, 256).trimStart().startsWith('<svg')) {
    return 'image/svg+xml';
  }
  return MIME_TYPES[extname(localPath).toLowerCase()] || 'application/octet-stream';
}

export function toDataUrl(localPath) {
  const rawContent = readFileSync(localPath);
  const mimeType = detectMimeType(rawContent, localPath);
  const content = rawContent.toString('base64');
  return `data:${mimeType};base64,${content}`;
}

export function extractImageReferences(markdown) {
  const references = [];
  IMAGE_REFERENCE.lastIndex = 0;
  let match;

  while ((match = IMAGE_REFERENCE.exec(markdown)) !== null) {
    if (match[1] !== undefined) {
      references.push({ fullMatch: match[0], alt: match[1], src: match[2] });
      continue;
    }

    const alt = match[3].match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] || '';
    references.push({ fullMatch: match[0], alt, src: match[4] });
  }

  return references;
}
