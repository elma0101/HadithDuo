/**
 * The 8-pointed star in its states (docs/design/mobile-ui/star-node/*.svg). The number is
 * drawn on top by the caller.
 */
import React from 'react';
import type { StarState } from '../../logic/pathView';

const POINTS = '38.0,0.0 48.5,9.6 62.7,10.3 63.4,24.5 73.0,35.0 63.4,45.5 62.7,59.7 48.5,60.4 38.0,70.0 27.5,60.4 13.3,59.7 12.6,45.5 3.0,35.0 12.6,24.5 13.3,10.3 27.5,9.6';

const COLORS: Record<StarState, { face: string; edge: string; stroke?: string; dashed?: boolean }> = {
  learned: { face: '#f6c15c', edge: '#b87d2c' },
  current: { face: '#ffdf8f', edge: '#c98f45' },
  learning: { face: '#ffdf8f', edge: '#c98f45' },
  mastered: { face: '#ffe9a8', edge: '#b87d2c' },
  locked: { face: '#2b3060', edge: '#1f2348' },
  coming_soon: { face: '#1c2040', edge: '#171a34', stroke: '#3b4070', dashed: true },
};

export const StarIcon: React.FC<{ state: StarState; halo?: boolean; haloRef?: React.Ref<SVGPolygonElement> }> = ({
  state,
  halo = false,
  haloRef,
}) => {
  const c = COLORS[state];
  return (
    <svg viewBox="0 0 76 76" aria-hidden="true">
      {halo && (
        <polygon
          ref={haloRef}
          className="ui-halo"
          points={POINTS}
          fill="none"
          stroke="#ffdf8f"
          strokeWidth="4"
          strokeOpacity=".55"
          transform="translate(38 35) scale(1.1) translate(-38 -35)"
        />
      )}
      <polygon points={POINTS} fill={c.edge} stroke={c.edge} strokeWidth="3" strokeLinejoin="round" transform="translate(0 6)" />
      <g className="ui-star-face">
        <polygon
          points={POINTS}
          fill={c.face}
          stroke={c.stroke ?? c.face}
          strokeWidth={c.dashed ? 2 : 3}
          strokeLinejoin="round"
          strokeDasharray={c.dashed ? '5 5' : undefined}
        />
        {state === 'mastered' && (
          <path
            d="M27 21l5.5 5 5.5-8 5.5 8 5.5-5-2 12H29z"
            fill="#8a5418"
            stroke="#8a5418"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        )}
      </g>
    </svg>
  );
};
