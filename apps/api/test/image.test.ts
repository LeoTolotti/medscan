import { describe, expect, it } from 'vitest';
import { detectImageType } from '../src/lib/image.js';
import { JPEG, PNG } from './helpers.js';

describe('detectImageType', () => {
  it('recognizes JPEG, PNG and WebP by their bytes', () => {
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WEBP'),
      Buffer.alloc(8),
    ]);
    expect(detectImageType(JPEG)).toBe('image/jpeg');
    expect(detectImageType(PNG)).toBe('image/png');
    expect(detectImageType(webp)).toBe('image/webp');
  });

  it('returns null for anything else', () => {
    expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});
