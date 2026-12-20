import React from 'react';
import { Icon } from './ui';

interface TitleScreenProps {
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onStart }) => {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-center overflow-hidden p-6 sm:p-14 pointer-events-none"
      style={{
        background:
          'linear-gradient(100deg, rgba(11,10,31,0.94) 0%, rgba(38,35,122,0.62) 42%, rgba(11,10,31,0) 100%)',
      }}
    >
      {/* Low-poly shards along the bottom edge */}
      <div
        aria-hidden="true"
        className="absolute left-0 bottom-0 w-[52%] h-[38%]"
        style={{
          clipPath: 'polygon(0 100%, 0 34%, 30% 66%, 58% 6%, 100% 100%)',
          background: 'linear-gradient(158deg, #3d38a8 0 46%, #26237a 46% 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute left-0 bottom-0 w-[30%] h-[20%]"
        style={{
          clipPath: 'polygon(0 100%, 0 20%, 46% 74%, 100% 100%)',
          background: 'linear-gradient(158deg, #ff3b57 0 50%, #2f6bff 50% 100%)',
        }}
      />

      <div className="relative max-w-md pointer-events-auto flex flex-col items-start gap-5 lp-rise">
        <h1 className="font-arcade lp-title text-6xl sm:text-8xl leading-none">GENESIS</h1>
        <div className="siren-stripe w-full max-w-[330px]" />

        <div className="relative w-24 h-24 sm:w-28 sm:h-28 mt-1">
          <span aria-hidden="true" className="lp lp-oct tone-yellow lp-ping absolute inset-0 pointer-events-none" />
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            aria-label="Entrar"
            className="lp lp-oct lp-btn tone-yellow absolute inset-0 flex items-center justify-center"
          >
            <Icon name="enter" w="56%" h="56%" />
          </button>
        </div>
      </div>
    </div>
  );
};
