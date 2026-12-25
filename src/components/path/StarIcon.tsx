/**
 * A pixel star (public/path/star-<state>-base.png and -face.png, 44 × 46 art px shown at 2×).
 * The face sits on the base and moves alone when pressed; the caller draws the number on top.
 * The current star gets the halo ring, centred on the face.
 */
import React from 'react';
import { starImages, type StarState } from '../../logic/pathView';

export const StarIcon: React.FC<{ state: StarState; halo?: boolean; haloRef?: React.Ref<HTMLElement> }> = ({
  state,
  halo = false,
  haloRef,
}) => {
  const img = starImages(state);
  return (
    <>
      {halo && <i ref={haloRef} className="ui-halo" aria-hidden="true" />}
      <i className="ui-star-base" aria-hidden="true" style={{ backgroundImage: `url(${img.base})` }} />
      <i className="ui-star-face" aria-hidden="true" style={{ backgroundImage: `url(${img.face})` }} />
    </>
  );
};
