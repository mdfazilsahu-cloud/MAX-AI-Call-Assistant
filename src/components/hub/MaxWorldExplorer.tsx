import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe2, Orbit, Pause, Play, Search, Volume2 } from 'lucide-react';
import {
  filterWorldPlaces,
  SOLAR_BODIES,
  WORLD_PLACES,
} from '../../services/worldExplorerData';
import {
  WorldExplorerSceneController,
  type WorldExplorerViewMode,
} from '../../three/WorldExplorerScene';
import type { SolarBody, WorldPlace } from '../../types/ultimateHub';

interface MaxWorldExplorerProps {
  onSpeakText: (text: string) => void;
}

const CONTINENTS = ['All', 'Asia', 'Europe', 'Africa', 'North America', 'South America', 'Oceania', 'Antarctica'];

export function MaxWorldExplorer({ onSpeakText }: MaxWorldExplorerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<WorldExplorerSceneController | null>(null);

  const [mode, setMode] = useState<WorldExplorerViewMode>('globe');
  const [autoRotate, setAutoRotate] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [continent, setContinent] = useState('All');
  const [selectedPlace, setSelectedPlace] = useState<WorldPlace>(WORLD_PLACES[0]);
  const [selectedBody, setSelectedBody] = useState<SolarBody>(SOLAR_BODIES[3]); // Earth

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    try {
      const controller = new WorldExplorerSceneController(el, {
        onSelectPlace: (place) => setSelectedPlace(place),
        onSelectBody: (body) => setSelectedBody(body),
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
      });
      controllerRef.current = controller;
      return () => {
        controller.dispose();
        controllerRef.current = null;
      };
    } catch {
      setContextLost(true);
    }
  }, []);

  useEffect(() => {
    controllerRef.current?.setMode(mode);
  }, [mode]);

  useEffect(() => {
    controllerRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate]);

  const filteredPlaces = useMemo(
    () => filterWorldPlaces(searchQuery, continent),
    [continent, searchQuery],
  );

  const filteredBodies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SOLAR_BODIES;
    return SOLAR_BODIES.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.kind.toLowerCase().includes(q) ||
        b.fact.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  return (
    <div className="flex flex-col gap-4" data-testid="hub-world-explorer">
      {/* Mode Switch & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0A0F24] border border-violet-400/20">
          <button
            type="button"
            onClick={() => setMode('globe')}
            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'globe' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5" />
            <span>3D Globe</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('space')}
            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'space' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Orbit className="w-3.5 h-3.5" />
            <span>Solar System</span>
          </button>
        </div>

        {mode === 'globe' && (
          <button
            type="button"
            onClick={() => setAutoRotate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs text-slate-200"
          >
            {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{autoRotate ? 'Pause Spin' : 'Spin Globe'}</span>
          </button>
        )}
      </div>

      {/* Main 3D Stage + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4">
        <div className="relative h-[300px] sm:h-[360px] rounded-2xl overflow-hidden border border-sky-400/30 bg-[#060917]">
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          <div className="pointer-events-none absolute top-2.5 left-3 text-[11px] text-sky-200/80 bg-[#060917]/75 px-2.5 py-1 rounded-lg border border-sky-400/20">
            Drag to orbit · Scroll/pinch to zoom · Tap pins to inspect
          </div>
          {contextLost && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060917] p-6 text-center">
              <p className="font-display text-base font-bold text-white">3D View Unavailable</p>
              <p className="text-xs text-slate-400 mt-1">
                WebGL is paused — browse all countries, cities, landmarks, and planets in the panel.
              </p>
            </div>
          )}
        </div>

        {/* Info & Discovery Card */}
        <div className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-4 flex flex-col gap-3">
          {mode === 'globe' ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] text-sky-300 font-semibold">
                    {selectedPlace.kind} · {selectedPlace.continent}
                  </p>
                  <h3 className="font-display text-lg font-bold text-white leading-tight">
                    {selectedPlace.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {selectedPlace.country}
                    {selectedPlace.population ? ` · ${selectedPlace.population}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSpeakText(`${selectedPlace.name}, ${selectedPlace.country}. ${selectedPlace.fact}`)}
                  aria-label="Read place fact aloud"
                  className="p-2 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-sky-300 shrink-0"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{selectedPlace.fact}</p>
              <p className="text-[11px] text-violet-200/90 tabular-nums">
                Coords: {selectedPlace.lat.toFixed(2)}°, {selectedPlace.lon.toFixed(2)}°
              </p>
              <div className="pt-2 border-t border-violet-400/15">
                <p className="text-[11px] font-semibold text-slate-400 mb-1">Highlights</p>
                <p className="text-xs text-slate-200">{selectedPlace.highlights.join(' · ')}</p>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] text-amber-300 font-semibold">{selectedBody.kind}</p>
                  <h3 className="font-display text-lg font-bold text-white">{selectedBody.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onSpeakText(`${selectedBody.name}. ${selectedBody.fact}`)}
                  aria-label="Read planet fact aloud"
                  className="p-2 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-amber-300 shrink-0"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{selectedBody.fact}</p>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-violet-400/15 text-[11px] tabular-nums">
                <div>
                  <span className="text-slate-400 block">Distance from Sun</span>
                  <span className="text-white font-medium">{selectedBody.distanceFromSun}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Moons</span>
                  <span className="text-white font-medium">{selectedBody.moons}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Day Length</span>
                  <span className="text-white font-medium">{selectedBody.dayLength}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Year Length</span>
                  <span className="text-white font-medium">{selectedBody.yearLength}</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Search & Discovery List */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                mode === 'globe'
                  ? 'Search cities, countries, or landmarks…'
                  : 'Search planets or facts…'
              }
              className="w-full min-h-[40px] rounded-xl bg-[#0A0F24] border border-violet-400/25 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
            />
          </div>
          {mode === 'globe' && (
            <select
              value={continent}
              onChange={(e) => setContinent(e.target.value)}
              aria-label="Filter by continent"
              className="min-h-[40px] rounded-xl bg-[#0A0F24] border border-violet-400/25 px-3 text-xs text-slate-200"
            >
              {CONTINENTS.map((c) => (
                <option key={c} value={c}>{c === 'All' ? 'All Continents' : c}</option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[190px] overflow-y-auto chat-scroll pr-1">
          {mode === 'globe'
            ? filteredPlaces.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlace(place);
                    controllerRef.current?.focusPlace(place);
                  }}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                    selectedPlace.id === place.id
                      ? 'bg-sky-600/25 border-sky-400 text-white'
                      : 'bg-[#101634] hover:bg-[#18214A] border-violet-400/20 text-slate-200'
                  }`}
                >
                  <span className="text-xs font-semibold truncate w-full">{place.name}</span>
                  <span className="text-[10px] text-slate-400 truncate w-full">
                    {place.country}
                  </span>
                </button>
              ))
            : filteredBodies.map((body) => (
                <button
                  key={body.id}
                  type="button"
                  onClick={() => {
                    setSelectedBody(body);
                    controllerRef.current?.focusBody(body);
                  }}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                    selectedBody.id === body.id
                      ? 'bg-violet-600/30 border-violet-400 text-white'
                      : 'bg-[#101634] hover:bg-[#18214A] border-violet-400/20 text-slate-200'
                  }`}
                >
                  <span className="text-xs font-semibold">{body.name}</span>
                  <span className="text-[10px] text-slate-400">{body.kind}</span>
                </button>
              ))}
        </div>
      </div>
    </div>
  );
}
