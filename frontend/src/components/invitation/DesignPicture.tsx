import { pictureOf } from '@/lib/invitation-art';

/** The picture a design is built around. It says nothing the words do not say, so it has no text of its own. */
export function DesignPicture({ design, sizes }: { design: string; sizes: string }) {
  return <img src={pictureOf(design, 480)} srcSet={`${pictureOf(design, 480)} 480w, ${pictureOf(design, 1200)} 1200w`} sizes={sizes} alt="" decoding="async" draggable={false} />;
}
