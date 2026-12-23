import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

type ExperimentId = 'projectile' | 'pendulum' | 'molecules' | 'ml';

const EXPERIMENTS: Array<{
  id: ExperimentId;
  category: string;
  title: string;
  summary: string;
  instructions: string;
  explanation: string;
}> = [
  {
    id: 'projectile',
    category: 'Physics',
    title: 'Projectile Motion',
    summary: 'Launch a projectile and watch gravity carve a parabolic trajectory.',
    instructions: 'Adjust angle, launch speed, and planet gravity, then press Start to launch.',
    explanation:
      'Horizontal velocity stays constant while gravity accelerates the object downward, creating a parabolic arc. 45° gives maximum range on flat ground.',
  },
  {
    id: 'pendulum',
    category: 'Physics',
    title: 'Pendulum & Energy',
    summary: 'Observe harmonic motion exchanging potential and kinetic energy.',
    instructions: 'Change string length or damping and press Start to watch the swing.',
    explanation:
      'At the highest point, potential energy peaks and speed hits zero. At the bottom, potential converts into peak kinetic energy. Longer strings swing slower.',
  },
  {
    id: 'molecules',
    category: 'Chemistry',
    title: 'Molecular Kinetics',
    summary: 'See how heat and catalysts affect particle speed and collisions.',
    instructions: 'Slide temperature up to transition from slow solid vibration to fast gas collisions.',
    explanation:
      'Higher temperature increases average kinetic energy of molecules, making collisions more frequent and energetic. Catalysts lower activation energy so reactions trigger more easily.',
  },
  {
    id: 'ml',
    category: 'AI / ML',
    title: 'Linear Fit & Gradient Descent',
    summary: 'Watch an AI model learn a line by minimizing prediction error step by step.',
    instructions: 'Tap anywhere on the graph to add data points, tweak learning rate, and press Start.',
    explanation:
      'Gradient descent measures how wrong the line is (Mean Squared Error) and nudges slope (w) and intercept (b) downhill until the loss settles near its minimum.',
  },
];

interface Molecule {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'a' | 'b' | 'product';
}

function seedMolecules(): Molecule[] {
  return Array.from({ length: 28 }, (_, i) => ({
    x: 24 + ((i * 53) % 390),
    y: 24 + ((i * 37) % 190),
    vx: ((i % 2 === 0 ? 1 : -1) * (0.6 + (i % 5) * 0.25)),
    vy: ((i % 3 === 0 ? -1 : 1) * (0.5 + (i % 4) * 0.3)),
    kind: i % 2 === 0 ? 'a' : 'b',
  }));
}

export function MaxScienceLab() {
  const [activeExp, setActiveExp] = useState<ExperimentId>('projectile');
  const [running, setRunning] = useState(false);

  // Projectile params
  const [angle, setAngle] = useState(45);
  const [speed, setSpeed] = useState(55);
  const [gravity, setGravity] = useState(9.81);
  const [projReadout, setProjReadout] = useState('Range: 0 m · Peak: 0 m · Time: 0.0 s');

  // Pendulum params
  const [length, setLength] = useState(140);
  const [damping, setDamping] = useState(0.008);
  const [pendReadout, setPendReadout] = useState('Angle: 35° · Period: 2.38 s');

  // Chemistry params
  const [temperature, setTemperature] = useState(320);
  const [catalyst, setCatalyst] = useState(false);
  const [chemReadout, setChemReadout] = useState('Reactions: 0 · State: Liquid');

  // AI/ML params
  const [learningRate, setLearningRate] = useState(0.04);
  const [mlPoints, setMlPoints] = useState<Array<{ x: number; y: number }>>([
    { x: 0.12, y: 0.18 },
    { x: 0.28, y: 0.34 },
    { x: 0.45, y: 0.44 },
    { x: 0.62, y: 0.66 },
    { x: 0.82, y: 0.78 },
  ]);
  const [mlReadout, setMlReadout] = useState('Epoch: 0 · Loss: 0.000');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simStateRef = useRef({
    // Projectile
    t: 0,
    trail: [] as Array<{ x: number; y: number }>,
    // Pendulum
    theta: 0.62,
    omega: 0,
    // Molecules
    molecules: seedMolecules(),
    reactions: 0,
    // ML
    w: 0.1,
    b: 0.45,
    epoch: 0,
  });

  const resetExperiment = (exp: ExperimentId = activeExp) => {
    setRunning(false);
    if (exp === 'projectile') {
      simStateRef.current.t = 0;
      simStateRef.current.trail = [];
      setProjReadout('Range: 0 m · Peak: 0 m · Time: 0.0 s');
    } else if (exp === 'pendulum') {
      simStateRef.current.theta = 0.62;
      simStateRef.current.omega = 0;
      const period = 2 * Math.PI * Math.sqrt((length / 100) / 9.81);
      setPendReadout(`Angle: 35° · Period: ${period.toFixed(2)} s`);
    } else if (exp === 'molecules') {
      simStateRef.current.molecules = seedMolecules();
      simStateRef.current.reactions = 0;
      setChemReadout(`Reactions: 0 · State: ${temperature < 273 ? 'Solid' : temperature < 420 ? 'Liquid' : 'Gas'}`);
    } else {
      simStateRef.current.w = 0.1;
      simStateRef.current.b = 0.45;
      simStateRef.current.epoch = 0;
      setMlReadout('Epoch: 0 · Loss: —');
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const W = canvas.width;
    const H = canvas.height;
    let lastTs = performance.now();
    let frameCounter = 0;

    const draw = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.04);
      lastTs = now;
      frameCounter += 1;

      ctx.fillStyle = '#070c1f';
      ctx.fillRect(0, 0, W, H);

      // Subtle grid background
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.12)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y <= H; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      if (activeExp === 'projectile') {
        const rad = (angle * Math.PI) / 180;
        const vx = speed * Math.cos(rad);
        const vy = speed * Math.sin(rad);
        const totalFlight = (2 * vy) / gravity;
        const maxRange = vx * totalFlight;
        const maxPeak = (vy * vy) / (2 * gravity);
        const scale = Math.min((W - 60) / Math.max(maxRange, 40), (H - 52) / Math.max(maxPeak, 25), 2.4);
        const ox = 28;
        const oy = H - 24;

        // Ground line
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, oy);
        ctx.lineTo(W, oy);
        ctx.stroke();

        // Preview dashed arc
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.45)';
        ctx.beginPath();
        for (let i = 0; i <= 40; i += 1) {
          const tt = (i / 40) * totalFlight;
          const px = ox + vx * tt * scale;
          const py = oy - (vy * tt - 0.5 * gravity * tt * tt) * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        if (running) {
          simStateRef.current.t += dt * 1.8;
          if (simStateRef.current.t >= totalFlight) {
            simStateRef.current.t = totalFlight;
            setRunning(false);
          }
        }
        const t = Math.min(simStateRef.current.t, totalFlight);
        const curX = vx * t;
        const curY = Math.max(0, vy * t - 0.5 * gravity * t * t);
        const sx = ox + curX * scale;
        const sy = oy - curY * scale;

        if (running && frameCounter % 2 === 0) {
          simStateRef.current.trail.push({ x: sx, y: sy });
        }

        // Solid trail
        if (simStateRef.current.trail.length > 1) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          simStateRef.current.trail.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.stroke();
        }

        // Projectile ball
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(sx, sy, 7, 0, Math.PI * 2);
        ctx.fill();

        if (frameCounter % 6 === 0) {
          setProjReadout(
            `Range: ${maxRange.toFixed(1)} m · Peak: ${maxPeak.toFixed(1)} m · t: ${t.toFixed(2)}s`,
          );
        }
      } else if (activeExp === 'pendulum') {
        const pivotX = W / 2;
        const pivotY = 26;
        const g = 9.81;
        const L = length / 100;

        if (running) {
          const alpha = -(g / L) * Math.sin(simStateRef.current.theta);
          simStateRef.current.omega += alpha * dt * 1.5;
          simStateRef.current.omega *= 1 - damping;
          simStateRef.current.theta += simStateRef.current.omega * dt * 1.5;
        }

        const bobX = pivotX + Math.sin(simStateRef.current.theta) * length;
        const bobY = pivotY + Math.cos(simStateRef.current.theta) * length;

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(bobX, bobY);
        ctx.stroke();

        ctx.fillStyle = '#a78bfa';
        ctx.beginPath();
        ctx.arc(pivotX, pivotY, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(bobX, bobY, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2;
        ctx.stroke();

        // KE / PE mini bars
        const pe = Math.max(0, 1 - Math.cos(simStateRef.current.theta)) * 120;
        const ke = Math.min(100, Math.abs(simStateRef.current.omega) * 28);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '11px system-ui';
        ctx.fillText('PE', 14, H - 30);
        ctx.fillStyle = '#a78bfa';
        ctx.fillRect(36, H - 39, Math.min(100, pe), 10);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText('KE', 14, H - 14);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(36, H - 23, ke, 10);

        if (frameCounter % 8 === 0) {
          const deg = Math.round((simStateRef.current.theta * 180) / Math.PI);
          const period = 2 * Math.PI * Math.sqrt(L / g);
          setPendReadout(`Angle: ${deg}° · Period: ${period.toFixed(2)} s`);
        }
      } else if (activeExp === 'molecules') {
        const mols = simStateRef.current.molecules;
        const speedFactor = Math.max(0.15, (temperature - 140) / 220);

        if (running) {
          for (const m of mols) {
            m.x += m.vx * speedFactor;
            m.y += m.vy * speedFactor;
            if (m.x < 10 || m.x > W - 10) m.vx *= -1;
            if (m.y < 10 || m.y > H - 10) m.vy *= -1;
            m.x = Math.max(10, Math.min(W - 10, m.x));
            m.y = Math.max(10, Math.min(H - 10, m.y));
          }
          // Check simple collision reactions
          const threshold = catalyst ? 24 : 18;
          for (let i = 0; i < mols.length; i += 1) {
            for (let j = i + 1; j < mols.length; j += 1) {
              const a = mols[i];
              const b = mols[j];
              if (a.kind !== b.kind && a.kind !== 'product' && b.kind !== 'product') {
                const dx = a.x - b.x;
                const dy = a.y - b.y;
                if (dx * dx + dy * dy < threshold * threshold && (temperature > 300 || catalyst)) {
                  a.kind = 'product';
                  b.kind = 'product';
                  simStateRef.current.reactions += 1;
                }
              }
            }
          }
        }

        for (const m of mols) {
          ctx.fillStyle =
            m.kind === 'a' ? '#38bdf8' : m.kind === 'b' ? '#f472b6' : '#34d399';
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.kind === 'product' ? 8 : 6, 0, Math.PI * 2);
          ctx.fill();
        }

        if (frameCounter % 10 === 0) {
          const phaseLabel =
            temperature < 273 ? 'Solid-like' : temperature < 420 ? 'Liquid-like' : 'Fast Gas';
          setChemReadout(`Reactions: ${simStateRef.current.reactions} · State: ${phaseLabel}`);
        }
      } else {
        // AI / ML Linear Regression Gradient Descent
        if (running && mlPoints.length > 0) {
          let dw = 0;
          let db = 0;
          for (const p of mlPoints) {
            const pred = simStateRef.current.w * p.x + simStateRef.current.b;
            const err = pred - p.y;
            dw += err * p.x;
            db += err;
          }
          const n = mlPoints.length;
          simStateRef.current.w -= (learningRate * 2 * dw) / n;
          simStateRef.current.b -= (learningRate * 2 * db) / n;
          simStateRef.current.epoch += 1;
        }

        let mse = 0;
        for (const p of mlPoints) {
          const err = simStateRef.current.w * p.x + simStateRef.current.b - p.y;
          mse += err * err;
        }
        mse = mlPoints.length > 0 ? mse / mlPoints.length : 0;

        // Draw prediction line
        const y0 = simStateRef.current.b;
        const y1 = simStateRef.current.w + simStateRef.current.b;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, H - y0 * H);
        ctx.lineTo(W, H - y1 * H);
        ctx.stroke();

        // Draw points & error segments
        for (const p of mlPoints) {
          const px = p.x * W;
          const py = H - p.y * H;
          const predY = H - (simStateRef.current.w * p.x + simStateRef.current.b) * H;
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, predY);
          ctx.stroke();

          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(px, py, 6, 0, Math.PI * 2);
          ctx.fill();
        }

        if (frameCounter % 6 === 0) {
          setMlReadout(
            `Epoch: ${simStateRef.current.epoch} · Loss: ${mse.toFixed(4)} · y = ${simStateRef.current.w.toFixed(2)}x + ${simStateRef.current.b.toFixed(2)}`,
          );
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeExp, angle, catalyst, damping, gravity, learningRate, length, mlPoints, running, speed, temperature]);

  const currentMeta = EXPERIMENTS.find((e) => e.id === activeExp)!;

  return (
    <div className="flex flex-col gap-4" data-testid="hub-science-lab">
      {/* Experiment Selector */}
      <div className="flex flex-wrap gap-2">
        {EXPERIMENTS.map((exp) => (
          <button
            key={exp.id}
            type="button"
            onClick={() => {
              setActiveExp(exp.id);
              resetExperiment(exp.id);
            }}
            className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
              activeExp === exp.id
                ? 'bg-violet-600/35 border-violet-400 text-white'
                : 'bg-[#121836] hover:bg-[#19214A] border-violet-400/20 text-slate-300'
            }`}
          >
            {exp.category} · {exp.title}
          </button>
        ))}
      </div>

      {/* Canvas & Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
        <div className="flex flex-col gap-2">
          <div className="relative rounded-2xl overflow-hidden border border-violet-400/30 bg-[#070c1f]">
            <canvas
              ref={canvasRef}
              width={460}
              height={240}
              onClick={(e) => {
                if (activeExp !== 'ml') return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = Math.max(0.04, Math.min(0.96, (e.clientX - rect.left) / rect.width));
                const ny = Math.max(0.04, Math.min(0.96, 1 - (e.clientY - rect.top) / rect.height));
                setMlPoints((prev) => [...prev.slice(-24), { x: nx, y: ny }]);
              }}
              className={`w-full h-auto block ${activeExp === 'ml' ? 'cursor-crosshair' : ''}`}
              aria-label={`${currentMeta.title} interactive simulation canvas`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-sky-300 tabular-nums">
              {activeExp === 'projectile'
                ? projReadout
                : activeExp === 'pendulum'
                  ? pendReadout
                  : activeExp === 'molecules'
                    ? chemReadout
                    : mlReadout}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRunning((prev) => !prev)}
                data-testid="science-start-pause"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold transition-colors"
              >
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{running ? 'Pause' : 'Start'}</span>
              </button>
              <button
                type="button"
                onClick={() => resetExperiment(activeExp)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-slate-200 font-medium transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>

        {/* Parameter Controls */}
        <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-4 space-y-3 text-xs">
          <div>
            <h3 className="font-display text-sm font-bold text-white">{currentMeta.title}</h3>
            <p className="text-slate-300 mt-0.5 leading-relaxed">{currentMeta.instructions}</p>
          </div>

          {activeExp === 'projectile' && (
            <div className="space-y-2.5 pt-1">
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-200">
                  <span>Launch Angle</span>
                  <span className="tabular-nums text-sky-300">{angle}°</span>
                </div>
                <input type="range" min={15} max={80} value={angle} onChange={(e) => { setAngle(Number(e.target.value)); resetExperiment('projectile'); }} className="w-full accent-violet-500" />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-200">
                  <span>Velocity</span>
                  <span className="tabular-nums text-sky-300">{speed} m/s</span>
                </div>
                <input type="range" min={20} max={90} value={speed} onChange={(e) => { setSpeed(Number(e.target.value)); resetExperiment('projectile'); }} className="w-full accent-violet-500" />
              </label>
              <div className="flex gap-1.5 pt-1">
                {[{ label: 'Earth', g: 9.81 }, { label: 'Mars', g: 3.72 }, { label: 'Moon', g: 1.62 }].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => { setGravity(p.g); resetExperiment('projectile'); }}
                    className={`flex-1 min-h-[32px] rounded-lg border text-[11px] font-medium ${
                      gravity === p.g
                        ? 'bg-sky-600/30 border-sky-400 text-white'
                        : 'bg-[#141A3B] border-violet-400/20 text-slate-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeExp === 'pendulum' && (
            <div className="space-y-2.5 pt-1">
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-200">
                  <span>Arm Length</span>
                  <span className="tabular-nums text-sky-300">{(length / 100).toFixed(2)} m</span>
                </div>
                <input type="range" min={75} max={185} value={length} onChange={(e) => setLength(Number(e.target.value))} className="w-full accent-violet-500" />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-200">
                  <span>Air Damping</span>
                  <span className="tabular-nums text-sky-300">{(damping * 100).toFixed(1)}%</span>
                </div>
                <input type="range" min={0} max={30} value={Math.round(damping * 1000)} onChange={(e) => setDamping(Number(e.target.value) / 1000)} className="w-full accent-violet-500" />
              </label>
            </div>
          )}

          {activeExp === 'molecules' && (
            <div className="space-y-2.5 pt-1">
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-200">
                  <span>Temperature</span>
                  <span className="tabular-nums text-sky-300">{temperature} K</span>
                </div>
                <input type="range" min={180} max={560} value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} className="w-full accent-violet-500" />
              </label>
              <label className="flex items-center justify-between pt-1 cursor-pointer">
                <span className="text-slate-200">Add Catalyst</span>
                <input type="checkbox" checked={catalyst} onChange={(e) => setCatalyst(e.target.checked)} className="h-4 w-4 accent-emerald-400" />
              </label>
              <p className="text-[11px] text-slate-400">
                Blue + Pink reactants combine into Green product molecules when collisions carry enough energy.
              </p>
            </div>
          )}

          {activeExp === 'ml' && (
            <div className="space-y-2.5 pt-1">
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-200">
                  <span>Learning Rate</span>
                  <span className="tabular-nums text-sky-300">{learningRate.toFixed(2)}</span>
                </div>
                <input type="range" min={1} max={15} value={Math.round(learningRate * 100)} onChange={(e) => setLearningRate(Number(e.target.value) / 100)} className="w-full accent-violet-500" />
              </label>
              <button
                type="button"
                onClick={() => {
                  setMlPoints([
                    { x: 0.12, y: 0.18 },
                    { x: 0.28, y: 0.34 },
                    { x: 0.45, y: 0.44 },
                    { x: 0.62, y: 0.66 },
                    { x: 0.82, y: 0.78 },
                  ]);
                  resetExperiment('ml');
                }}
                className="w-full min-h-[34px] rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-slate-200 text-[11px] font-medium"
              >
                Reset Data Points
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-violet-400/15">
            <p className="font-semibold text-violet-200 mb-1">How it works</p>
            <p className="text-slate-300 leading-relaxed text-[11px]">{currentMeta.explanation}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
