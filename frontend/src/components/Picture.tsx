/**
 * Responsive, optimised image without inline styles.
 *
 * next/image always renders a `style` attribute (`color:transparent`, and absolute positioning for
 * `fill`), which forces the CSP to allow inline style attributes. This component requests the same
 * Next.js image optimiser (`/_next/image`, same widths and quality as the defaults) but positions the
 * image with CSS classes, so the production CSP can forbid style attributes entirely.
 */

/** Must be a subset of Next's default `images.deviceSizes` ∪ `images.imageSizes` (others are rejected). */
export const PICTURE_WIDTHS = [256, 384, 640, 750, 828, 1080, 1200, 1920, 2048] as const;
/** Next 16 only accepts qualities listed in `images.qualities` (default `[75]`). */
const QUALITY = 75;

export function optimizedImageUrl(src: string, width: number): string {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=${QUALITY}`;
}

export interface PictureProps {
  src: string;
  alt: string;
  /** The `sizes` attribute: how wide the image is rendered at each breakpoint. */
  sizes: string;
  /** Above-the-fold images: eager load with high fetch priority. */
  priority?: boolean;
  className?: string;
  draggable?: boolean;
}

export function Picture({ src, alt, sizes, priority = false, className = '', draggable }: PictureProps) {
  return (
    // Deliberately a plain <img>: next/image would require inline style attributes (see CSP note above).
    <img
      src={optimizedImageUrl(src, 1080)}
      srcSet={PICTURE_WIDTHS.map((w) => `${optimizedImageUrl(src, w)} ${w}w`).join(', ')}
      sizes={sizes}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      draggable={draggable}
      className={`picture ${className}`.trim()}
    />
  );
}
