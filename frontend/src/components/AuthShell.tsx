import type { ReactNode } from 'react';
import { HeroSlideshow } from './HeroSlideshow';

const DEFAULT_SLIDES = [
  { src: '/venues/rosewood-garden-estate/2.jpg', caption: 'Rosewood Garden Estate · Cotswolds' },
  { src: '/venues/grand-aurelia-ballroom/1.jpg', caption: 'Grand Aurelia Ballroom · Vienna' },
  { src: '/venues/skyline-lake-terrace/1.jpg', caption: 'Skyline Sea Terrace · Positano' },
  { src: '/venues/azure-cove-resort/1.jpg', caption: 'Azure Cove Resort · Bali' },
];

/** Split-screen frame for sign-in/registration: crossfading venue photography beside the form. */
export function AuthShell({ title, lede, image, children }: { title: string; lede: string; image: string; children: ReactNode }) {
  const slides = [DEFAULT_SLIDES.find((s) => s.src === image) ?? { src: image }, ...DEFAULT_SLIDES.filter((s) => s.src !== image)];
  return (
    <div className="auth">
      <aside className="auth__visual" aria-label="Venue photography">
        <HeroSlideshow slides={slides} label="photo slideshow" sizes="(max-width: 900px) 100vw, 50vw" className="auth__slideshow" />
        <div className="auth__quote" aria-hidden="true">
          <p className="auth__mark">Event Platform</p>
          <p className="display display--medium">{title}</p>
          <p>{lede}</p>
        </div>
      </aside>
      <div className="auth__panel">
        <div className="auth__card">{children}</div>
      </div>
    </div>
  );
}
