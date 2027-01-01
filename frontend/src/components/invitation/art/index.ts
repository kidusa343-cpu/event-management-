import type { ComponentType } from 'react';
import type { ArtProps } from './kit';
import { ANNIVERSARY_ART } from './anniversary';
import { BIRTHDAY_ART } from './birthday';
import { CONCERT_ART } from './concert';
import { CORPORATE_ART } from './corporate';
import { ENGAGEMENT_ART } from './engagement';
import { GATHERING_ART } from './gathering';
import { GRADUATION_ART } from './graduation';
import { OCCASION_ART } from './occasion';
import { PARTY_ART } from './party';
import { TRIP_ART } from './trip';
import { WEDDING_ART } from './wedding';

/** The drawings of one design: behind the words, above them and below them. */
export interface Drawing {
  Back?: ComponentType<ArtProps>;
  Art?: ComponentType<ArtProps>;
  Foot?: ComponentType<ArtProps>;
}

export const DRAWINGS: Readonly<Record<string, Drawing>> = {
  ...WEDDING_ART,
  ...ENGAGEMENT_ART,
  ...ANNIVERSARY_ART,
  ...BIRTHDAY_ART,
  ...GRADUATION_ART,
  ...CONCERT_ART,
  ...CORPORATE_ART,
  ...GATHERING_ART,
  ...PARTY_ART,
  ...TRIP_ART,
  ...OCCASION_ART,
};
