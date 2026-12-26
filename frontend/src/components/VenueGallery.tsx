'use client';

import { useRef, useState } from 'react';
import { useAutoplay } from '@/lib/use-autoplay';
import { AutoplayProgress, AutoplayToggle } from './AutoplayControls';
import { Picture } from './Picture';

interface GalleryImage {
  url: string;
  alt: string;
  credit: string | null;
}

/**
 * Venue photo gallery: photos crossfade on their own (paused on hover/focus, with a pause control),
 * and the thumbnails jump straight to a photo. Only the current photo is exposed to assistive tech.
 */
export function VenueGallery({ images, name }: { images: GalleryImage[]; name: string }) {
  const [index, setIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const autoplay = useAutoplay(rootRef);
  const current = images[index];
  if (!current) return null;
  const many = images.length > 1;

  return (
    <div ref={rootRef} className="gallery" data-playing={autoplay.playing} {...autoplay.rootProps}>
      <figure className="gallery__main">
        {images.map((img, i) => (
          <div key={img.url} className="gallery__frame" data-active={i === index}>
            <Picture src={img.url} alt={i === index ? img.alt : ''} priority={i === 0} sizes="(max-width: 960px) 100vw, 66vw" className="gallery__image" />
          </div>
        ))}
        {current.credit && <figcaption className="gallery__credit">{current.credit}</figcaption>}
        {many && (
          <div className="gallery__autoplay">
            <AutoplayProgress key={index} playing={autoplay.playing} onComplete={() => setIndex((i) => (i + 1) % images.length)} />
            <AutoplayToggle autoplay={autoplay} label="photo slideshow" className="icon-button icon-button--glass" />
          </div>
        )}
      </figure>
      {many && (
        <ul className="gallery__thumbs" aria-label={`${name} photos`}>
          {images.map((img, i) => (
            <li key={img.url}>
              <button type="button" className="gallery__thumb" aria-label={`Show photo ${i + 1} of ${images.length}: ${img.alt}`}
                aria-current={i === index} onClick={() => setIndex(i)}>
                <Picture src={img.url} alt="" sizes="160px" className="gallery__image" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
