import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { MobileControls } from './components/MobileControls';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { WeaponWheel } from './components/WeaponWheel';
import { SandboxEngine } from './game/engine';
import { HudSnapshot, TouchMode, WeaponId, WEAPONS } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  cameraMode: 'first_person',
  weaponId: 'fists',
  ammo: 0,
  magSize: WEAPONS.pistol.magSize,
  reloading: false,
  aiming: false,
  stamina: 100,
  carSpeedKmh: 0,
  carAirborne: false,
  canEnterCar: false,
  canClimb: false,
  wantedLevel: 0,
  policeActive: false,
  policeVariant: null,
  activeCarName: 'Tristar Racer',
  contextPrompt: null,
  zoneName: 'Baseplate Central',
  hitsCount: 0,
  explosionsCount: 0,
  muted: false,
  pointerLocked: false,
  playerElevation: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SandboxEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [touchMode, setTouchMode] = useState<TouchMode>('auto');
  const [isTouchViewport, setIsTouchViewport] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [wheelHold, setWheelHold] = useState(false);

  useEffect(() => {
    const checkViewport = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      setIsTouchViewport(coarse || window.innerWidth < 860);
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new SandboxEngine(
      el,
      (snap) => {
        setHud(snap);
      },
      autostart,
      () => {
        setWheelHold(false);
        setWheelOpen((prev) => !prev);
      }
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (hud.phase !== 'playing' || hud.cameraMode === 'third_person_car') {
      setWheelOpen(false);
    }
  }, [hud.phase, hud.cameraMode]);

  useEffect(() => {
    engineRef.current?.setWheelOpen(wheelOpen);
  }, [wheelOpen]);

  const showTouchControls =
    hud.phase === 'playing' &&
    !wheelOpen &&
    (touchMode === 'always' || (touchMode === 'auto' && isTouchViewport));

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b0d10]">
      <div ref={mountRef} data-testid="sandbox-canvas" className="w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen
          onStart={() => {
            engineRef.current?.startGame();
          }}
        />
      )}

      {hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          showTouchControls={showTouchControls}
          wheelOpen={wheelOpen}
          onToggleWeaponWheel={(fromPress?: boolean) => {
            setWheelHold(Boolean(fromPress));
            setWheelOpen(true);
          }}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleMute={() => engineRef.current?.setMuted(!hud.muted)}
          onResetWorld={() => engineRef.current?.resetWorld()}
          onTriggerInteract={() => engineRef.current?.triggerTouchAction('interact')}
        />
      )}

      {showTouchControls && <MobileControls engineRef={engineRef} hud={hud} />}

      {hud.phase === 'playing' && hud.cameraMode !== 'third_person_car' && wheelOpen && (
        <WeaponWheel
          activeWeapon={hud.weaponId}
          ammo={hud.ammo}
          magSize={hud.magSize}
          reloading={hud.reloading}
          holdOpen={wheelHold}
          onSelect={(id: WeaponId) => engineRef.current?.selectWeapon(id)}
          onCycle={(dir: -1 | 1) => engineRef.current?.cycleWeapon(dir)}
          onClose={() => setWheelOpen(false)}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          touchMode={touchMode}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => {
            engineRef.current?.resetWorld();
            engineRef.current?.togglePause();
          }}
          onTitle={() => engineRef.current?.returnToTitle()}
          onSetTouchMode={setTouchMode}
        />
      )}
    </main>
  );
}
