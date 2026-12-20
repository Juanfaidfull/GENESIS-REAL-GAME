import React, { useEffect, useRef, useState } from 'react';
import { SandboxEngine } from '../game/engine';
import { HudSnapshot, isFirearmWeapon } from '../game/types';
import { Icon } from './ui';

interface MobileControlsProps {
  engineRef: React.MutableRefObject<SandboxEngine | null>;
  hud: HudSnapshot;
}

export const MobileControls: React.FC<MobileControlsProps> = ({ engineRef, hud }) => {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [stickSprintActive, setStickSprintActive] = useState(false);
  const [aimToggled, setAimToggled] = useState(false);

  const stickPointerId = useRef<number | null>(null);
  const stickCenter = useRef({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lastLookPos = useRef({ x: 0, y: 0 });
  const attackPointerId = useRef<number | null>(null);
  const lastAttackPos = useRef({ x: 0, y: 0 });

  const inCar = hud.cameraMode === 'third_person_car';
  const isFirearm = isFirearmWeapon(hud.weaponId);
  const maxRadius = 38;

  // Immediately clear mobile aim state when switching to fists/bat/crowbar
  useEffect(() => {
    if (!isFirearm) {
      setAimToggled(false);
      engineRef.current?.setTouchHeld('aim', false);
    }
  }, [isFirearm, engineRef]);

  const updateStick = (clientX: number, clientY: number) => {
    const dx = clientX - stickCenter.current.x;
    const dy = clientY - stickCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnobOffset({ x: kx, y: ky });
    const norm = clamped / maxRadius;
    setStickSprintActive(norm > 0.84);
    engineRef.current?.setTouchMove(kx / maxRadius, -ky / maxRadius);
  };

  const resetStick = () => {
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    setStickSprintActive(false);
    engineRef.current?.setTouchMove(0, 0);
  };

  useEffect(() => {
    return () => {
      engineRef.current?.resetTouchInput();
    };
  }, [engineRef]);

  const ROUND = 'lp lp-oct lp-btn flex items-center justify-center touch-none';
  const SQUARE_BTN = 'lp lp-btn cut-8 flex items-center justify-center touch-none';

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none">
      {/* Right-half touch camera look pad */}
      <div
        className="fixed right-0 top-20 bottom-0 left-[40%] pointer-events-auto touch-none"
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (lookPointerId.current !== null) return;
          lookPointerId.current = e.pointerId;
          lastLookPos.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (lookPointerId.current !== e.pointerId) return;
          const dx = e.clientX - lastLookPos.current.x;
          const dy = e.clientY - lastLookPos.current.y;
          lastLookPos.current = { x: e.clientX, y: e.clientY };
          engineRef.current?.addTouchLook(dx, dy);
        }}
        onPointerUp={(e) => {
          if (lookPointerId.current === e.pointerId) {
            lookPointerId.current = null;
          }
        }}
        onPointerCancel={(e) => {
          if (lookPointerId.current === e.pointerId) {
            lookPointerId.current = null;
          }
        }}
      />

      {/* Police call (top center): red/blue shard with a phone */}
      <div className="fixed left-1/2 top-2 -translate-x-1/2 z-20 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => {
            e.stopPropagation();
            engineRef.current?.triggerTouchAction('police');
          }}
          aria-label="Llamar a la policía"
          className="lp lp-btn cut-8 siren-split lp-siren w-[68px] h-10 flex items-center justify-center touch-none"
        >
          <Icon name="phone" w="1.7rem" h="1.7rem" />
        </button>
      </div>

      {/* Left zone: movement stick OR car steering */}
      {!inCar ? (
        <div
          aria-label="Palanca de movimiento"
          className="fixed left-3.5 bottom-3.5 sm:left-5 sm:bottom-5 w-[104px] h-[104px] sm:w-32 sm:h-32 pointer-events-auto touch-none flex items-center justify-center"
          onPointerDown={(e) => {
            if (stickPointerId.current !== null) return;
            stickPointerId.current = e.pointerId;
            const rect = e.currentTarget.getBoundingClientRect();
            stickCenter.current = {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current !== e.pointerId) return;
            updateStick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current === e.pointerId) resetStick();
          }}
          onPointerCancel={(e) => {
            if (stickPointerId.current === e.pointerId) resetStick();
          }}
        >
          <div
            aria-hidden="true"
            className={`lp lp-oct absolute inset-0 pointer-events-none opacity-90 ${
              stickSprintActive ? 'tone-green' : 'tone-ink'
            }`}
          />
          <div aria-hidden="true" className="lp lp-oct tone-night absolute inset-[17%] pointer-events-none opacity-80" />
          <div
            aria-hidden="true"
            className={`lp lp-oct w-11 h-11 sm:w-12 sm:h-12 pointer-events-none ${
              stickSprintActive ? 'tone-green' : 'tone-yellow'
            }`}
            style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
          />
        </div>
      ) : (
        <div className="fixed left-3.5 bottom-3.5 sm:left-4 sm:bottom-5 flex items-center gap-2.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Girar izquierda"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              engineRef.current?.setTouchHeld('steerLeft', true);
            }}
            onPointerUp={() => engineRef.current?.setTouchHeld('steerLeft', false)}
            onPointerCancel={() => engineRef.current?.setTouchHeld('steerLeft', false)}
            className={`${ROUND} tone-night w-[60px] h-[60px] sm:w-[68px] sm:h-[68px]`}
          >
            <Icon name="turn" flip w="62%" h="62%" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Girar derecha"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              engineRef.current?.setTouchHeld('steerRight', true);
            }}
            onPointerUp={() => engineRef.current?.setTouchHeld('steerRight', false)}
            onPointerCancel={() => engineRef.current?.setTouchHeld('steerRight', false)}
            className={`${ROUND} tone-night w-[60px] h-[60px] sm:w-[68px] sm:h-[68px]`}
          >
            <Icon name="turn" w="62%" h="62%" />
          </button>
        </div>
      )}

      {/* Right action cluster (compact row so it never overlaps the top-right HUD in landscape) */}
      {!inCar ? (
        <div className="fixed right-3 bottom-3 sm:right-4 sm:bottom-4 flex items-end gap-2 pointer-events-none">
          <div className="flex flex-col items-end gap-1.5 pb-1 pointer-events-auto">
            {hud.canEnterCar && (
              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.triggerTouchAction('interact');
                }}
                aria-label="Subir al auto"
                className={`${SQUARE_BTN} tone-blue lp-siren w-[54px] h-11`}
              >
                <Icon name="car" w="2.3rem" h="1.5rem" />
              </button>
            )}

            {/* Aim & reload ONLY while holding a firearm (hidden for fists, bat, crowbar) */}
            {isFirearm && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const next = !aimToggled;
                    setAimToggled(next);
                    engineRef.current?.setTouchHeld('aim', next);
                  }}
                  aria-label="Apuntar"
                  aria-pressed={hud.aiming || aimToggled}
                  className={`${SQUARE_BTN} w-11 h-11 ${hud.aiming || aimToggled ? 'tone-yellow' : 'tone-night'}`}
                >
                  <Icon name="aim" w="74%" h="74%" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    engineRef.current?.triggerTouchAction('reload');
                  }}
                  aria-label="Recargar"
                  className={`${SQUARE_BTN} tone-night w-11 h-11`}
                >
                  <Icon name="reload" w="74%" h="74%" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-end gap-1.5 sm:gap-2 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.setTouchHeld('sprint', true);
              }}
              onPointerUp={() => engineRef.current?.setTouchHeld('sprint', false)}
              onPointerCancel={() => engineRef.current?.setTouchHeld('sprint', false)}
              aria-label="Correr"
              className={`${ROUND} tone-yellow w-[52px] h-[52px] sm:w-14 sm:h-14`}
            >
              <Icon name="sprint" w="66%" h="66%" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerTouchAction('jump');
              }}
              aria-label={hud.canClimb ? 'Escalar' : 'Saltar'}
              className={`${ROUND} w-[60px] h-[60px] sm:w-16 sm:h-16 ${hud.canClimb ? 'tone-orange' : 'tone-cyan'}`}
            >
              <Icon name="jump" w="68%" h="68%" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                attackPointerId.current = e.pointerId;
                lastAttackPos.current = { x: e.clientX, y: e.clientY };
                e.currentTarget.setPointerCapture(e.pointerId);
                engineRef.current?.triggerTouchAction('attack');
                engineRef.current?.setTouchHeld('attack', true);
              }}
              onPointerMove={(e) => {
                if (attackPointerId.current !== e.pointerId) return;
                const dx = e.clientX - lastAttackPos.current.x;
                const dy = e.clientY - lastAttackPos.current.y;
                lastAttackPos.current = { x: e.clientX, y: e.clientY };
                engineRef.current?.addTouchLook(dx, dy);
              }}
              onPointerUp={(e) => {
                if (attackPointerId.current === e.pointerId) {
                  attackPointerId.current = null;
                }
                engineRef.current?.setTouchHeld('attack', false);
              }}
              onPointerCancel={() => {
                attackPointerId.current = null;
                engineRef.current?.setTouchHeld('attack', false);
              }}
              aria-label={isFirearm ? 'Disparar' : 'Golpear'}
              className={`${ROUND} tone-red w-[72px] h-[72px] sm:w-[80px] sm:h-[80px]`}
            >
              <Icon name={isFirearm ? 'shoot' : 'punch'} w="64%" h="64%" />
            </button>
          </div>
        </div>
      ) : (
        <div className="fixed right-3 bottom-3 sm:right-4 sm:bottom-4 flex items-end gap-2 pointer-events-none">
          <div className="flex flex-col items-end gap-1.5 pb-1 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerTouchAction('horn');
              }}
              aria-label="Claxon"
              className={`${SQUARE_BTN} tone-yellow w-[54px] h-11`}
            >
              <Icon name="horn" w="1.9rem" h="1.9rem" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerTouchAction('interact');
              }}
              aria-label="Bajar del auto"
              className={`${SQUARE_BTN} tone-red w-[54px] h-11`}
            >
              <Icon name="walk" w="2.3rem" h="1.9rem" />
            </button>
          </div>

          <div className="flex items-end gap-1.5 sm:gap-2 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.setTouchHeld('reverse', true);
              }}
              onPointerUp={() => engineRef.current?.setTouchHeld('reverse', false)}
              onPointerCancel={() => engineRef.current?.setTouchHeld('reverse', false)}
              aria-label="Reversa"
              className={`${ROUND} tone-violet w-[52px] h-[52px] sm:w-14 sm:h-14`}
            >
              <Icon name="play" flip w="50%" h="50%" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.setTouchHeld('brake', true);
              }}
              onPointerUp={() => engineRef.current?.setTouchHeld('brake', false)}
              onPointerCancel={() => engineRef.current?.setTouchHeld('brake', false)}
              aria-label="Frenar"
              className={`${ROUND} tone-orange w-[60px] h-[60px] sm:w-16 sm:h-16`}
            >
              <Icon name="brake" w="66%" h="66%" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.setTouchHeld('gas', true);
              }}
              onPointerUp={() => engineRef.current?.setTouchHeld('gas', false)}
              onPointerCancel={() => engineRef.current?.setTouchHeld('gas', false)}
              aria-label="Acelerar"
              className={`${ROUND} tone-green w-[72px] h-[72px] sm:w-[80px] sm:h-[80px]`}
            >
              <Icon name="play" w="50%" h="50%" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
