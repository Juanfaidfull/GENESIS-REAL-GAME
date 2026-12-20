import React from 'react';
import { HudSnapshot, WEAPONS } from '../game/types';
import { Icon, PauseGlyph, Slash, StarGlyph } from './ui';

interface GameHudProps {
  hud: HudSnapshot;
  showTouchControls: boolean;
  wheelOpen: boolean;
  onToggleWeaponWheel: (fromPress?: boolean) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onResetWorld: () => void;
  onTriggerInteract: () => void;
}

const SQUARE = 'lp lp-btn cut-8 tone-night w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center';

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  showTouchControls,
  wheelOpen,
  onToggleWeaponWheel,
  onTogglePause,
  onToggleMute,
  onResetWorld,
  onTriggerInteract,
}) => {
  const activeWeapon = WEAPONS[hud.weaponId];
  const inCar = hud.cameraMode === 'third_person_car';

  return (
    // z-20: por encima de MobileControls (z-15), cuyo panel de mirar tapaba el botón de armas
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2 sm:p-4">
      {/* Wanted level (top-left): patrol car + stars */}
      {hud.wantedLevel > 0 && (
        <div className="fixed left-2 top-2 sm:left-4 sm:top-4 pointer-events-none">
          <div
            className="lp cut-8 siren-split flex items-center gap-2 pl-2.5 pr-3 py-1.5"
            aria-label={`Nivel de búsqueda ${hud.wantedLevel}`}
          >
            <Icon name="car" w="2rem" h="1.35rem" />
            <span className="flex items-center gap-0.5">
              {[1, 2, 3].map((i) => (
                <StarGlyph key={i} on={i <= hud.wantedLevel} className="w-5 h-5" />
              ))}
            </span>
          </div>
        </div>
      )}

      {/* Center crosshair in first person */}
      {!inCar && !wheelOpen && (
        <div
          aria-hidden="true"
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        >
          {activeWeapon.isFirearm ? (
            <div className={`relative transition-all duration-100 ${hud.aiming ? 'w-2.5 h-2.5' : 'w-6 h-6'}`}>
              <span
                className={`absolute left-1/2 top-0 -translate-x-1/2 w-[2px] ${
                  hud.aiming ? 'h-1 bg-emerald-300' : 'h-1.5 bg-amber-300'
                } shadow-[0_0_2px_#000]`}
              />
              <span
                className={`absolute left-1/2 bottom-0 -translate-x-1/2 w-[2px] ${
                  hud.aiming ? 'h-1 bg-emerald-300' : 'h-1.5 bg-amber-300'
                } shadow-[0_0_2px_#000]`}
              />
              <span
                className={`absolute top-1/2 left-0 -translate-y-1/2 h-[2px] ${
                  hud.aiming ? 'w-1 bg-emerald-300' : 'w-1.5 bg-amber-300'
                } shadow-[0_0_2px_#000]`}
              />
              <span
                className={`absolute top-1/2 right-0 -translate-y-1/2 h-[2px] ${
                  hud.aiming ? 'w-1 bg-emerald-300' : 'w-1.5 bg-amber-300'
                } shadow-[0_0_2px_#000]`}
              />
              <span
                className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                  hud.aiming ? 'w-1.5 h-1.5 bg-amber-300' : 'w-1 h-1 bg-white'
                } rounded-full`}
              />
            </div>
          ) : (
            <div className="w-2 h-2 rounded-full border border-white/90 bg-black/45" />
          )}
        </div>
      )}

      {/* Top-right: utility buttons + weapon / car readout (kept slim so it never overlaps the touch controls) */}
      <div className="flex items-start justify-end w-full">
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
              aria-pressed={hud.muted}
              className={`${SQUARE}`}
            >
              <Icon name="horn" w="68%" h="68%" className={hud.muted ? 'opacity-60' : ''} />
              {hud.muted && <Slash />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onResetWorld();
              }}
              aria-label="Reiniciar objetos"
              className={SQUARE}
            >
              <Icon name="reset" w="68%" h="68%" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="Pausa"
              className={SQUARE}
            >
              <PauseGlyph className="w-[62%] h-[62%]" />
            </button>
          </div>

          {!inCar ? (
            // Área de toque: exactamente la caja del botón (mismo tamaño que el icono), sin recortes de clip-path.
            <div
              onPointerDown={(e) => {
                (document.activeElement as HTMLElement | null)?.blur();
                if (!wheelOpen) onToggleWeaponWheel(true);
              }}
              className="relative pointer-events-auto touch-none select-none cursor-pointer"
            >
            {/* Zona de toque extra alrededor del botón (no mueve el diseño) */}
            <div
              aria-hidden="true"
              className="absolute pointer-events-auto touch-none"
              style={{ top: -6, right: -8, bottom: -8, left: -8 }}
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label="Abrir rueda de armas"
              aria-expanded={wheelOpen}
              className={`lp lp-btn cut-8 pointer-events-none h-12 sm:h-14 pl-2.5 pr-3 flex items-center gap-2.5 ${
                wheelOpen ? 'tone-yellow' : 'tone-night'
              }`}
            >
              <Icon name={`weapon_${hud.weaponId}`} w="3.4rem" h="2.4rem" />
              {activeWeapon.isFirearm && (
                <span className="flex items-center gap-1.5">
                  {hud.reloading ? (
                    <Icon name="reload" spin w="1.6rem" h="1.6rem" />
                  ) : (
                    <>
                      <Icon name="ammo" w="0.95rem" h="1.3rem" />
                      <span className="font-arcade lp-num text-lg sm:text-xl leading-none">
                        {hud.ammo}
                        <span className="text-[11px] opacity-80">/{hud.magSize}</span>
                      </span>
                    </>
                  )}
                </span>
              )}
            </button>
            </div>
          ) : (
            <div
              className="lp cut-8 tone-night pointer-events-none pl-2.5 pr-3 py-1.5 flex items-center gap-2.5"
              aria-label={`Velocidad ${hud.carSpeedKmh} kilómetros por hora`}
            >
              <Icon name="car" w="2.4rem" h="1.5rem" />
              <span className="font-arcade lp-num text-2xl sm:text-3xl leading-none">{hud.carSpeedKmh}</span>
              <span className="font-arcade text-[10px] text-white/80 -ml-1.5 self-end pb-0.5">km/h</span>
              {hud.carAirborne && (
                <span className="lp cut-6 tone-yellow w-8 h-8 flex items-center justify-center">
                  <Icon name="jump" w="78%" h="78%" />
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom context prompt (desktop only; comes from the engine) */}
      <div className="flex flex-col items-center gap-2 pb-1">
        {hud.contextPrompt && !showTouchControls && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              if (hud.canEnterCar || inCar) onTriggerInteract();
            }}
            className="lp lp-btn cut-8 tone-yellow pointer-events-auto font-arcade text-xs sm:text-sm text-[#0b0a1f] px-4 py-2"
          >
            {hud.contextPrompt}
          </button>
        )}
      </div>
    </div>
  );
};
