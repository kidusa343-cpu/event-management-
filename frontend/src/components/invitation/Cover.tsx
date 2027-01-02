import { pictureOf } from '@/lib/invitation-art';
import { DesignPicture } from './DesignPicture';
import { Seal } from './Seal';

/**
 * What an invitation arrives in, drawn in HTML so that it turns in real 3D: an envelope of the design's own paper,
 * lined with its picture and closed with its seal, or a pair of tall doors with the light of the evening between
 * them. styles/invitation-covers.css moves the pieces when the stage's `data-state` becomes "opening".
 */
export function Cover({ design, title, opening }: { design: string; title: string; opening: 'doors' | 'envelope' }) {
  return (
    <span className="inv-cover__scene" aria-hidden="true">
      <img className="inv-cover__air" src={pictureOf(design, 'blur')} alt="" />
      {opening === 'envelope' ? (
        <span className="env">
          <span className="env__shade" />
          <span className="env__back" />
          <span className="env__card"><DesignPicture design={design} sizes="100vw" /></span>
          <span className="env__side env__side--left" />
          <span className="env__side env__side--right" />
          <span className="env__pocket" />
          <span className="env__flap">
            <span className="env__outside"><span /></span>
            <span className="env__lining"><img src={pictureOf(design, 480)} alt="" /></span>
            <Seal design={design} title={title} />
          </span>
        </span>
      ) : (
        <span className="doors">
          <span className="doors__leaf doors__leaf--left" />
          <span className="doors__leaf doors__leaf--right" />
          <span className="doors__gleam" />
          <Seal design={design} title={title} />
        </span>
      )}
    </span>
  );
}
