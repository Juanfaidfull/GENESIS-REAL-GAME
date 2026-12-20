import React from 'react';
import { TouchMode } from '../game/types';
import { CloseGlyph, Icon, IconName, PauseGlyph } from './ui';

interface PauseModalProps {
  touchMode: TouchMode;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onSetTouchMode: (mode: TouchMode) => void;
}

const MODES: { mode: TouchMode; icon: IconName; label: string }[] = [
  { mode: 'auto', icon: 'compass', label: 'Controles táctiles automáticos' },
  { mode: 'always', icon: 'phone', label: 'Controles táctiles siempre activos' },
  { mode: 'off', icon: 'screen', label: 'Solo teclado y ratón' },
];

export const PauseModal: React.FC<PauseModalProps> = ({
  touchMode,
  onResume,
  onRestart,
  onTitle,
  onSetTouchMode,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0b0a1f]/80">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pausa"
        className="relative w-full max-w-[330px] lp-rise"
      >
        <div className="lp cut-18 tone-night px-5 pt-6 pb-6 flex flex-col items-center gap-5">
          <div className="siren-stripe w-full" />

          <div className="lp lp-oct tone-ink w-16 h-16 flex items-center justify-center">
            <PauseGlyph />
          </div>

          <div className="w-full flex items-center justify-center gap-2" role="group" aria-label="Controles táctiles">
            {MODES.map(({ mode, icon, label }) => {
              const selected = touchMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSetTouchMode(mode)}
                  aria-label={label}
                  aria-pressed={selected}
                  className={`lp lp-btn cut-8 flex-1 h-12 flex items-center justify-center ${
                    selected ? 'tone-yellow' : 'tone-ink'
                  }`}
                >
                  <Icon name={icon} w="1.9rem" h="1.9rem" className={selected ? '' : 'opacity-80'} />
                  {selected && (
                    <Icon name="check" w="0.95rem" h="0.95rem" className="absolute right-2 top-2" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={onRestart}
              aria-label="Reiniciar escenario"
              className="lp lp-oct lp-btn tone-yellow w-[68px] h-[68px] flex items-center justify-center"
            >
              <Icon name="reset" w="58%" h="58%" />
            </button>
            <button
              type="button"
              onClick={onResume}
              aria-label="Reanudar"
              className="lp lp-oct lp-btn tone-green w-24 h-24 flex items-center justify-center"
            >
              <Icon name="play" w="50%" h="50%" />
            </button>
            <button
              type="button"
              onClick={onTitle}
              aria-label="Menú principal"
              className="lp lp-oct lp-btn tone-red w-[68px] h-[68px] flex items-center justify-center"
            >
              <Icon name="enter" flip w="58%" h="58%" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onResume}
          aria-label="Cerrar pausa"
          className="absolute -right-1 -top-1 z-10"
        >
          <span className="lp lp-btn cut-6 tone-red w-9 h-9 flex items-center justify-center">
            <CloseGlyph />
          </span>
        </button>
      </div>
    </div>
  );
};
