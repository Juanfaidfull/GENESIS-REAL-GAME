import React, { useEffect, useRef, useState } from 'react';
import { WEAPON_ORDER, WeaponId, WEAPONS } from '../game/types';
import { Icon } from './ui';

interface WeaponWheelProps {
  activeWeapon: WeaponId;
  ammo: number;
  magSize: number;
  reloading: boolean;
  holdOpen: boolean;
  onSelect: (id: WeaponId) => void;
  onCycle: (dir: -1 | 1) => void;
  onClose: () => void;
}

const HUB_RATIO = 0.36;
const SECTOR_STEP = 360 / WEAPON_ORDER.length;
const START_OFFSET = -90;

type Zone = { kind: 'sector'; id: WeaponId } | { kind: 'hub' } | { kind: 'outside' };

function getSectorAngles(index: number): { start: number; end: number; mid: number } {
  const mid = START_OFFSET + index * SECTOR_STEP;
  return {
    start: mid - SECTOR_STEP / 2,
    end: mid + SECTOR_STEP / 2,
    mid,
  };
}

function zoneAt(disc: HTMLElement | null, x: number, y: number): Zone {
  if (!disc) return { kind: 'outside' };
  const r = disc.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const radius = r.width / 2;
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d > radius * 1.04) return { kind: 'outside' };
  if (d < radius * HUB_RATIO) return { kind: 'hub' };

  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  let rel = (deg - (START_OFFSET - SECTOR_STEP / 2)) % 360;
  if (rel < 0) rel += 360;
  const idx = Math.floor(rel / SECTOR_STEP) % WEAPON_ORDER.length;
  return { kind: 'sector', id: WEAPON_ORDER[idx] };
}

function pt(cx: number, cy: number, r: number, deg: number): string {
  const rad = (deg * Math.PI) / 180;
  return `${(cx + r * Math.cos(rad)).toFixed(1)} ${(cy + r * Math.sin(rad)).toFixed(1)}`;
}

// Low-poly sector: a trapezoid with straight chords (the 8 sectors form an octagonal wheel).
function sectorPath(cx: number, cy: number, rIn: number, rOut: number, startDeg: number, endDeg: number): string {
  return `M ${pt(cx, cy, rOut, startDeg)} L ${pt(cx, cy, rOut, endDeg)} L ${pt(cx, cy, rIn, endDeg)} L ${pt(cx, cy, rIn, startDeg)} Z`;
}

function outerEdgePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  return `M ${pt(cx, cy, r, startDeg)} L ${pt(cx, cy, r, endDeg)}`;
}

function octagonPoints(cx: number, cy: number, r: number): string {
  return WEAPON_ORDER.map((_, i) => pt(cx, cy, r, START_OFFSET - SECTOR_STEP / 2 + i * SECTOR_STEP)).join(' ');
}

export const WeaponWheel: React.FC<WeaponWheelProps> = ({
  activeWeapon,
  ammo,
  magSize,
  reloading,
  holdOpen,
  onSelect,
  onCycle,
  onClose,
}) => {
  const [hovered, setHovered] = useState<WeaponId>(activeWeapon);
  const discRef = useRef<HTMLDivElement>(null);
  const holdRef = useRef(holdOpen);
  const latest = useRef({ onSelect, onCycle, onClose, activeWeapon });
  latest.current = { onSelect, onCycle, onClose, activeWeapon };

  useEffect(() => {
    setHovered(activeWeapon);
  }, [activeWeapon]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        latest.current.onCycle(-1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        latest.current.onCycle(1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        latest.current.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const z = zoneAt(discRef.current, e.clientX, e.clientY);
      if (z.kind === 'sector') setHovered(z.id);
    };
    const onDown = (e: PointerEvent) => {
      if (holdRef.current) return;
      const z = zoneAt(discRef.current, e.clientX, e.clientY);
      if (z.kind === 'sector') {
        latest.current.onSelect(z.id);
      }
      latest.current.onClose();
    };
    const onUp = (e: PointerEvent) => {
      if (!holdRef.current) return;
      holdRef.current = false;
      const z = zoneAt(discRef.current, e.clientX, e.clientY);
      if (z.kind === 'sector') {
        latest.current.onSelect(z.id);
        latest.current.onClose();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const previewSpec = WEAPONS[hovered];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rueda de armas"
      className="fixed inset-0 z-25 flex items-center justify-center bg-[#0b0a1f]/70 p-2 touch-none select-none"
    >
      <div
        ref={discRef}
        className="relative w-[min(92vw,92vh,480px)] h-[min(92vw,92vh,480px)]"
      >
        <svg viewBox="0 0 360 360" className="w-full h-full drop-shadow-[0_10px_0_rgba(0,0,0,0.35)]" aria-hidden="true">
          {/* Octagonal frame: ink outline with alternating siren red / blue edges */}
          <polygon points={octagonPoints(180, 180, 178)} fill="rgba(11,10,31,0.72)" stroke="#0b0a1f" strokeWidth="9" strokeLinejoin="miter" />
          {WEAPON_ORDER.map((id, idx) => {
            const b = getSectorAngles(idx);
            return (
              <path
                key={`frame-${id}`}
                d={outerEdgePath(180, 180, 178, b.start, b.end)}
                stroke={idx % 2 === 0 ? '#ff3b57' : '#2f6bff'}
                strokeWidth="4"
                strokeLinecap="square"
                fill="none"
              />
            );
          })}

          {WEAPON_ORDER.map((id, idx) => {
            const bounds = getSectorAngles(idx);
            const isHighlighted = hovered === id;
            const isSelected = activeWeapon === id;
            const fill = isHighlighted ? '#ffd23a' : isSelected ? '#2f6bff' : idx % 2 === 0 ? '#2b2884' : '#3a35a0';
            return (
              <g key={id}>
                <path
                  d={sectorPath(180, 180, 66, 168, bounds.start + 1.2, bounds.end - 1.2)}
                  fill={fill}
                  stroke="#0b0a1f"
                  strokeWidth="3.5"
                  strokeLinejoin="miter"
                />
                {/* facet: lighter half-triangle for the low-poly look */}
                <path
                  d={`M ${pt(180, 180, 168, bounds.start + 1.2)} L ${pt(180, 180, 168, bounds.mid)} L ${pt(180, 180, 66, bounds.mid)} L ${pt(180, 180, 66, bounds.start + 1.2)} Z`}
                  fill="rgba(255,255,255,0.09)"
                  pointerEvents="none"
                />
              </g>
            );
          })}

          {/* Center hub (octagon) */}
          <polygon points={octagonPoints(180, 180, 61)} fill="#0b0a1f" stroke="#ffd23a" strokeWidth="3" strokeLinejoin="miter" />
        </svg>

        {WEAPON_ORDER.map((id, idx) => {
          const { mid } = getSectorAngles(idx);
          const rad = (mid * Math.PI) / 180;
          const rPct = 33.2;
          const leftPct = 50 + Math.cos(rad) * rPct;
          const topPct = 50 + Math.sin(rad) * rPct;
          const isHighlighted = hovered === id;

          return (
            <div
              key={id}
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              className={`absolute w-[17%] h-[17%] -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center transition-transform duration-100 ${
                isHighlighted ? 'scale-115' : ''
              }`}
            >
              <Icon name={`weapon_${id}`} w="100%" h="100%" className="object-contain" />
            </div>
          );
        })}

        {/* Hub: icon of the highlighted weapon, plus ammo while it is the equipped firearm */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[31%] h-[31%] flex flex-col items-center justify-center gap-1 pointer-events-none">
          <Icon name={`weapon_${hovered}`} w="72%" h="46%" className="object-contain" />
          {previewSpec.isFirearm && activeWeapon === hovered && (
            <span className="flex items-center gap-1">
              {reloading ? (
                <Icon name="reload" spin w="1.3rem" h="1.3rem" />
              ) : (
                <>
                  <Icon name="ammo" w="0.8rem" h="1.1rem" />
                  <span className="font-arcade lp-num text-sm sm:text-base leading-none">
                    {ammo}
                    <span className="text-[10px] opacity-80">/{magSize}</span>
                  </span>
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
