import React from 'react';
import { WeaponId } from '../game/types';

export type IconName =
  | 'sprint' | 'punch' | 'check' | 'ammo' | 'reset' | 'turn' | 'jump' | 'aim' | 'reload'
  | 'shoot' | 'play' | 'car' | 'walk' | 'compass' | 'phone' | 'horn' | 'enter' | 'screen'
  | 'brake' | `weapon_${WeaponId}`;

interface IconProps {
  name: IconName;
  className?: string;
  flip?: boolean;
  spin?: boolean;
  /** CSS width / height (inline, so they always beat the default 62% box). */
  w?: string;
  h?: string;
}

/** Black-outlined icon from /public/assets/icons (decorative: the button carries the aria-label). */
export const Icon: React.FC<IconProps> = ({ name, className = '', flip, spin, w, h }) => (
  <img
    src={`/assets/icons/${name}.png`}
    alt=""
    aria-hidden="true"
    draggable={false}
    style={w || h ? { width: w, height: h } : undefined}
    className={`lp-icon ${flip ? 'flip' : ''} ${spin ? 'spin' : ''} ${className}`}
  />
);

const INK = '#0b0a1f';

/** Pause glyph drawn in the same white-fill / black-outline style as the icon sheet. */
export const PauseGlyph: React.FC<{ className?: string }> = ({ className = 'w-[58%] h-[58%]' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <g fill="#fff" stroke={INK} strokeWidth="3.2" strokeLinejoin="round" paintOrder="stroke fill">
      <rect x="5" y="4" width="5" height="16" />
      <rect x="14" y="4" width="5" height="16" />
    </g>
  </svg>
);

export const CloseGlyph: React.FC<{ className?: string }> = ({ className = 'w-[58%] h-[58%]' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M5 5L19 19M19 5L5 19" stroke={INK} strokeWidth="7" strokeLinecap="square" />
    <path d="M5 5L19 19M19 5L5 19" stroke="#fff" strokeWidth="3.4" strokeLinecap="square" />
  </svg>
);

export const StarGlyph: React.FC<{ on: boolean; className?: string }> = ({ on, className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <polygon
      points="12,2 14.9,8.6 22,9.3 16.6,14 18.2,21 12,17.4 5.8,21 7.4,14 2,9.3 9.1,8.6"
      fill={on ? '#ffd23a' : '#3d38a8'}
      stroke={INK}
      strokeWidth="2.4"
      strokeLinejoin="round"
      paintOrder="stroke fill"
    />
  </svg>
);

/** Red slash laid over an icon (muted sound). */
export const Slash: React.FC = () => (
  <svg viewBox="0 0 24 24" className="absolute inset-[14%] w-[72%] h-[72%] pointer-events-none" aria-hidden="true">
    <path d="M3 3L21 21" stroke={INK} strokeWidth="6.5" strokeLinecap="round" />
    <path d="M3 3L21 21" stroke="#ff3b57" strokeWidth="3.4" strokeLinecap="round" />
  </svg>
);
