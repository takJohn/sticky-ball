import { useEffect, useRef, useState } from 'react';
import { Activity, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  StickyBallEngine,
  type HudSnapshot,
  type RankGrade,
  type ToastEvent,
} from './game/engine';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  diameterCm: 5.0,
  targetCm: 40.0,
  timeLeft: 60.0,
  dashCharge: 0,
  itemsCollected: 0,
  totalItems: 0,
  stageCleared: false,
  stageClearJustTriggered: false,
  rank: 'C',
  biggestItemLabel: 'None yet',
  biggestItemSizeCm: 0,
  muted: false,
  pointerLocked: false,
  perf: {
    fps: 0,
    frameMs: 0,
    drawCalls: 0,
    triangles: 0,
    isSoftwareGl: false,
  },
};

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  if (clamped < 10 && clamped > 0) {
    return clamped.toFixed(1) + 's';
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function rankPalette(rank: RankGrade): { bg: string; text: string; caption: string } {
  switch (rank) {
    case 'S':
      return {
        bg: 'bg-amber-400 text-slate-950 border-amber-500',
        text: 'text-amber-600',
        caption: 'Desktop Legend',
      };
    case 'A':
      return {
        bg: 'bg-emerald-500 text-white border-emerald-600',
        text: 'text-emerald-600',
        caption: 'Master Sweeper',
      };
    case 'B':
      return {
        bg: 'bg-sky-500 text-white border-sky-600',
        text: 'text-sky-600',
        caption: 'Stage Cleared',
      };
    default:
      return {
        bg: 'bg-slate-200 text-slate-700 border-slate-300',
        text: 'text-slate-600',
        caption: 'Keep Rolling',
      };
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StickyBallEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showStageClearBanner, setShowStageClearBanner] = useState(false);
  const [toast, setToast] = useState<ToastEvent | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [showPerf, setShowPerf] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('perf') === '1';
  });

  const bannerTimeoutRef = useRef<number | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyF' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setShowPerf((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new StickyBallEngine(mountEl, {
      onHudUpdate: (snap) => {
        setHud(snap);
        if (snap.stageClearJustTriggered) {
          setShowStageClearBanner(true);
          if (bannerTimeoutRef.current) window.clearTimeout(bannerTimeoutRef.current);
          bannerTimeoutRef.current = window.setTimeout(() => {
            setShowStageClearBanner(false);
          }, 3400);
        }
      },
      onToast: (evt) => {
        setToast(evt);
        if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
        toastTimeoutRef.current = window.setTimeout(() => {
          setToast((cur) => (cur && cur.id === evt.id ? null : cur));
        }, 1350);
      },
      onContextLost: (lost) => {
        setContextLost(lost);
      },
    });

    engineRef.current = engine;

    return () => {
      if (bannerTimeoutRef.current) window.clearTimeout(bannerTimeoutRef.current);
      if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handlePlay = () => {
    setShowStageClearBanner(false);
    setToast(null);
    engineRef.current?.startGame();
  };

  const handleRestart = () => {
    setShowStageClearBanner(false);
    setToast(null);
    engineRef.current?.restartGame();
  };

  const handleToggleMute = () => {
    engineRef.current?.toggleMute();
  };

  const progressPct = Math.min(100, Math.max(0, ((hud.diameterCm - 5) / (hud.targetCm - 5)) * 100));
  const overtimePct = hud.stageCleared
    ? Math.min(100, Math.max(0, ((hud.diameterCm - 40) / 18) * 100))
    : 0;
  const isUrgent = hud.timeLeft <= 10 && hud.phase === 'playing';
  const rankInfo = rankPalette(hud.rank);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#eaf2fa] text-slate-900">
      {/* Isolated WebGL Viewport Container */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {/* Optional Live Performance Overlay (toggle with F, HUD button, or ?perf=1) */}
      {showPerf && (
        <div
          aria-label="Performance metrics"
          className={`pointer-events-none fixed right-4 z-30 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-1.5 font-mono-num text-[11px] font-semibold text-slate-700 shadow-md backdrop-blur-sm sm:right-5 ${
            hud.phase === 'playing' ? 'top-18 sm:top-20' : 'top-4 sm:top-5'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={
                hud.perf.fps >= 50
                  ? 'text-emerald-600'
                  : hud.perf.fps >= 30
                    ? 'text-amber-600'
                    : 'text-red-600'
              }
            >
              {hud.perf.fps} FPS
            </span>
            <span className="text-slate-300">·</span>
            <span>{hud.perf.frameMs.toFixed(1)} ms</span>
            <span className="text-slate-300">·</span>
            <span>{hud.perf.drawCalls} calls</span>
            <span className="text-slate-300">·</span>
            <span>{(hud.perf.triangles / 1000).toFixed(1)}k tris</span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-500">{hud.perf.isSoftwareGl ? 'SW' : 'GPU'}</span>
          </div>
        </div>
      )}

      {/* Graceful WebGL Context Loss Banner */}
      {contextLost && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#eaf2fa]/95 p-6">
          <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Graphics Context Paused
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              The 3D viewport is recovering. Reload or click below if it does not resume automatically.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}

      {/* ==================== TITLE OVERLAY ==================== */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center p-6">
          <div className="pointer-events-auto w-full max-w-md rounded-3xl border border-slate-200/90 bg-white/95 p-8 text-center shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)]">
            <p className="text-xs font-semibold tracking-wide text-orange-600">
              60-Second Miniature Desk Sweeper
            </p>
            <h1 className="font-display mt-2 text-5xl font-extrabold tracking-tight text-slate-900">
              STICKY BALL
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Grow from <span className="font-semibold text-slate-900">5 cm</span> to{' '}
              <span className="font-semibold text-slate-900">40 cm</span> by absorbing desk items smaller than a third of your size.
            </p>

            <div className="mt-5 border-y border-slate-100 py-3 text-xs font-medium text-slate-600">
              <span className="font-semibold text-slate-900">WASD</span> Move
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-slate-900">Mouse / Arrows</span> Camera
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-slate-900">Space / Click</span> Spin-Dash
            </div>

            <button
              type="button"
              onClick={handlePlay}
              className="font-display mt-6 w-full cursor-pointer rounded-2xl bg-orange-500 px-8 py-3.5 text-lg font-bold tracking-wide text-white shadow-md transition-transform duration-150 hover:bg-orange-600 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              PLAY
            </button>
            <p className="mt-2.5 text-xs text-slate-500">Press Enter to start rolling</p>
          </div>
        </div>
      )}

      {/* ==================== IN-GAME MINIMALIST HUD ==================== */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
          {/* Top Row: Size Progress (Left) & Timer + Controls (Right) */}
          <div className="flex items-start justify-between gap-4">
            {/* Diameter & 40 cm Target Panel */}
            <div className="w-64 rounded-2xl border border-slate-200/90 bg-white/95 px-4 py-3 shadow-md sm:w-72">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono-num text-2xl font-bold leading-none text-slate-900">
                    {hud.diameterCm.toFixed(1)}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    cm / {hud.targetCm} cm
                  </span>
                </div>
                <span className="text-xs font-semibold text-slate-500">
                  {hud.stageCleared ? (
                    <span className={rankInfo.text}>Rank {hud.rank}</span>
                  ) : (
                    `${hud.itemsCollected} stuck`
                  )}
                </span>
              </div>

              {/* Clean progress bar */}
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-[width] duration-150 ${
                    hud.stageCleared ? 'bg-emerald-500' : 'bg-orange-500'
                  }`}
                  style={{ width: `${hud.stageCleared ? 100 : progressPct}%` }}
                />
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
                {hud.stageCleared ? (
                  <>
                    <span className="font-semibold text-emerald-700">
                      Overtime · {hud.itemsCollected} items
                    </span>
                    <span className="font-mono-num">
                      {hud.rank === 'S'
                        ? 'Max Rank S'
                        : hud.rank === 'A'
                          ? `S at 56 cm (${Math.round(overtimePct)}%)`
                          : 'A at 47 cm'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      Absorb up to{' '}
                      <span className="font-mono-num font-semibold text-slate-700">
                        {(hud.diameterCm / 3).toFixed(1)} cm
                      </span>
                    </span>
                    <span className="font-mono-num">{Math.round(progressPct)}%</span>
                  </>
                )}
              </div>
            </div>

            {/* Countdown Timer & Audio/Restart Actions */}
            <div className="pointer-events-auto flex items-center gap-2">
              <div
                className={`rounded-2xl border px-4 py-2.5 shadow-md transition-colors ${
                  isUrgent
                    ? 'border-red-300 bg-red-50 text-red-700'
                    : 'border-slate-200/90 bg-white/95 text-slate-900'
                }`}
              >
                <div className="font-mono-num text-2xl font-bold leading-none">
                  {formatTimer(hud.timeLeft)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPerf((v) => !v)}
                aria-label={showPerf ? 'Hide performance stats' : 'Show performance stats'}
                title="Performance Stats (F)"
                className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border shadow-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                  showPerf
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200/90 bg-white/95 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Activity className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                title={hud.muted ? 'Unmute (M)' : 'Mute (M)'}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border border-slate-200/90 bg-white/95 text-slate-700 shadow-md transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              >
                {hud.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>

              <button
                type="button"
                onClick={handleRestart}
                aria-label="Restart round"
                title="Restart (R)"
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border border-slate-200/90 bg-white/95 text-slate-700 shadow-md transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              >
                <RotateCcw className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Celebratory STAGE CLEAR Banner */}
          {showStageClearBanner && (
            <div className="animate-stage-clear pointer-events-none fixed top-20 left-1/2 z-30 rounded-2xl border-2 border-amber-400 bg-white px-7 py-3.5 text-center shadow-xl">
              <div className="font-display text-2xl font-extrabold tracking-tight text-emerald-600 sm:text-3xl">
                STAGE CLEAR!
              </div>
              <div className="mt-0.5 text-xs font-semibold text-slate-600">
                40 cm reached — keep rolling in overtime for Rank A or S!
              </div>
            </div>
          )}

          {/* Lightweight Gain / Hazard Toast */}
          {toast && !showStageClearBanner && (
            <div
              key={toast.id}
              className={`animate-toast-pop pointer-events-none fixed top-28 left-1/2 z-20 rounded-xl border px-3.5 py-1.5 text-xs font-semibold shadow-md ${
                toast.tone === 'danger'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-white/95 text-emerald-700'
              }`}
            >
              {toast.text}
            </div>
          )}

          {/* Bottom-Center: Subtle Spin-Dash Charge Gauge & Compact Key Hint */}
          <div className="flex flex-col items-center gap-2 pb-1">
            <div
              className={`w-52 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-md transition-opacity duration-150 ${
                hud.dashCharge > 0.01 ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                <span>Spin-Dash</span>
                <span className="font-mono-num">{Math.round(hud.dashCharge * 100)}%</span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${
                    hud.dashCharge > 0.85 ? 'bg-amber-400' : 'bg-orange-500'
                  }`}
                  style={{ width: `${Math.round(hud.dashCharge * 100)}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/90 px-4 py-1.5 text-xs font-medium text-slate-600 shadow-sm">
              <span className="font-semibold text-slate-900">WASD</span> Move
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              {hud.pointerLocked ? (
                <>
                  <span className="font-semibold text-emerald-700">Mouse Look</span>{' '}
                  <span className="text-slate-500">(Esc unlock)</span>
                  <span className="mx-2 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-slate-900">Hold Click / Space</span> Spin-Dash
                </>
              ) : (
                <>
                  <span className="font-semibold text-slate-900">Click</span> Mouse Look /{' '}
                  <span className="font-semibold text-slate-900">Arrows</span> Cam
                  <span className="mx-2 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-slate-900">Scroll</span> Zoom
                  <span className="mx-2 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-slate-900">Hold Space</span> Spin-Dash
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== END-OF-ROUND SUMMARY OVERLAY ==================== */}
      {hud.phase === 'ended' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center p-6">
          <div className="pointer-events-auto w-full max-w-md rounded-3xl border border-slate-200/90 bg-white/95 p-7 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.25)]">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  {hud.stageCleared ? '60 Seconds Complete · Target Reached' : 'Time Expired'}
                </p>
                <h2 className="font-display mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
                  {hud.stageCleared ? 'Stage Clear!' : 'So Close!'}
                </h2>
                <p className={`mt-0.5 text-sm font-semibold ${rankInfo.text}`}>
                  {rankInfo.caption}
                </p>
              </div>

              <div
                className={`font-display flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-2 text-5xl font-extrabold shadow-sm ${rankInfo.bg}`}
              >
                {hud.rank}
              </div>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3 border-y border-slate-100 py-4 text-center">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Final Size</div>
                <div className="font-mono-num mt-1 text-xl font-bold text-slate-900">
                  {hud.diameterCm.toFixed(1)} cm
                </div>
              </div>
              <div className="border-x border-slate-100 px-2">
                <div className="text-[11px] font-medium text-slate-500">Items Stuck</div>
                <div className="font-mono-num mt-1 text-xl font-bold text-slate-900">
                  {hud.itemsCollected}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500">Biggest Find</div>
                <div className="mt-1 truncate text-sm font-bold text-slate-900">
                  {hud.biggestItemLabel}
                </div>
              </div>
            </div>

            <div className="mt-3 text-center text-xs text-slate-500">
              Ranks: <span className="font-semibold text-slate-700">B</span> 40 cm
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-slate-700">A</span> 47 cm
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-slate-700">S</span> 56+ cm
            </div>

            <button
              type="button"
              onClick={handlePlay}
              className="font-display mt-5 w-full cursor-pointer rounded-2xl bg-orange-500 px-6 py-3.5 text-lg font-bold tracking-wide text-white shadow-md transition-transform duration-150 hover:bg-orange-600 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              Play Again
            </button>
            <p className="mt-2 text-center text-xs text-slate-500">Press Enter for an instant rematch</p>
          </div>
        </div>
      )}
    </div>
  );
}
