import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MapPin, ChevronDown, LocateFixed, Globe2, Loader2, Check } from 'lucide-react';
import { Dropdown, useToast } from '../ui';
import { useApp } from '../../store/AppContext';
import { cn } from '../../utils/cn';

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  'Ciudad de México': { lat: 19.4326, lng: -99.1332 },
  Guadalajara: { lat: 20.6597, lng: -103.3496 },
  Monterrey: { lat: 25.6866, lng: -100.3161 },
  Querétaro: { lat: 20.5888, lng: -100.3899 },
  'Oaxaca de Juárez': { lat: 17.0732, lng: -96.7266 },
  Mérida: { lat: 20.9674, lng: -89.5926 },
};

function findNearestCatalogCity(lat: number, lng: number, availableCities: string[]): string | null {
  let bestCity: string | null = null;
  let bestDist = Infinity;

  for (const city of availableCities) {
    const coords = CITY_COORDS[city];
    if (!coords) continue;
    const dLat = coords.lat - lat;
    const dLng = coords.lng - lng;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      bestCity = city;
    }
  }

  return bestCity;
}

export function LocationSelector() {
  const navigate = useNavigate();
  const location = useLocation();
  const { businesses, selectedLocation, setSelectedLocation } = useApp();
  const { showToast } = useToast();

  const [isLocating, setIsLocating] = React.useState(false);
  const [geoStatus, setGeoStatus] = React.useState<string | null>(null);

  const states = React.useMemo(
    () => Array.from(new Set(businesses.map((b) => b.state).filter(Boolean))).sort(),
    [businesses]
  );

  const activeState = React.useMemo(() => {
    if (selectedLocation === 'Todas') return 'Todos';
    if (states.includes(selectedLocation)) return selectedLocation;
    return businesses.find((b) => b.city === selectedLocation)?.state ?? 'Todos';
  }, [selectedLocation, states, businesses]);

  const citiesForState = React.useMemo(() => {
    const source =
      activeState === 'Todos'
        ? businesses
        : businesses.filter((b) => b.state === activeState);
    return Array.from(new Set(source.map((b) => b.city).filter(Boolean))).sort();
  }, [businesses, activeState]);

  const applyLocation = (nextValue: string, close: () => void) => {
    setGeoStatus(null);
    setSelectedLocation(nextValue);
    close();
    if (location.pathname !== '/') {
      navigate('/#resultados-directorio');
    }
  };

  const handleExplicitGeolocation = (close: () => void) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoStatus('Tu navegador no admite geolocalización.');
      return;
    }
    setIsLocating(true);
    setGeoStatus(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const allCities = Array.from(new Set(businesses.map((b) => b.city).filter(Boolean)));
        const nearest = findNearestCatalogCity(
          pos.coords.latitude,
          pos.coords.longitude,
          allCities
        );
        if (nearest) {
          setSelectedLocation(nearest);
          close();
          showToast({
            variant: 'success',
            title: `Ubicación cercana: ${nearest}`,
            description: 'Se filtraron los negocios disponibles para esta zona.',
          });
          if (location.pathname !== '/') {
            navigate('/#resultados-directorio');
          }
        } else {
          setGeoStatus('No encontramos coincidencias cercanas. Elige tu ciudad manualmente.');
        }
      },
      () => {
        setIsLocating(false);
        setGeoStatus('No se otorgó permiso o no se pudo detectar la ubicación.');
      },
      { timeout: 8000, maximumAge: 60000 }
    );
  };

  const displayLabel = selectedLocation === 'Todas' ? 'Todo México' : selectedLocation;

  return (
    <Dropdown
      align="left"
      menuClassName="w-[300px] sm:w-[320px] p-3.5"
      trigger={
        <button
          type="button"
          aria-label={`Ubicación seleccionada: ${displayLabel}`}
          title={`Ubicación: ${displayLabel}`}
          className="group relative inline-flex items-center justify-center sm:justify-start gap-1.5 w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-2 rounded-xl border border-border/80 sm:border-transparent bg-surface-subtle/50 sm:bg-transparent text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer sm:max-w-[190px]"
        >
          <MapPin className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-brand shrink-0" aria-hidden="true" />
          {selectedLocation !== 'Todas' && (
            <span className="sm:hidden absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-brand" />
          )}
          <span className="hidden sm:inline truncate text-ink">{displayLabel}</span>
          <ChevronDown
            className="hidden sm:inline w-3.5 h-3.5 text-ink-subtle shrink-0 transition-transform duration-200 group-data-[open=true]:rotate-180"
            aria-hidden="true"
          />
        </button>
      }
    >
      {(close) => (
        <div className="space-y-3">
          {/* Explicit Geolocation (never auto-triggered) */}
          <button
            type="button"
            disabled={isLocating}
            onClick={() => handleExplicitGeolocation(close)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-brand-soft/60 hover:bg-brand-soft text-brand text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="inline-flex items-center gap-2">
              {isLocating ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <LocateFixed className="w-4 h-4 shrink-0" />
              )}
              <span>{isLocating ? 'Detectando ubicación...' : 'Usar mi ubicación actual'}</span>
            </span>
          </button>

          {geoStatus && (
            <p className="text-[11px] text-ink-muted px-1 leading-snug">{geoStatus}</p>
          )}

          {/* Todo México Option */}
          <button
            type="button"
            onClick={() => applyLocation('Todas', close)}
            className={cn(
              'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer',
              selectedLocation === 'Todas'
                ? 'bg-surface-subtle text-brand font-semibold'
                : 'text-ink hover:bg-surface-subtle'
            )}
          >
            <span className="inline-flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-ink-subtle shrink-0" />
              <span>Todo México</span>
            </span>
            {selectedLocation === 'Todas' && <Check className="w-3.5 h-3.5 shrink-0" />}
          </button>

          {/* Manual State & City Selection */}
          <div className="pt-2.5 border-t border-border space-y-2.5">
            <div className="space-y-1">
              <label htmlFor="loc-state" className="block text-[11px] font-medium text-ink-subtle">
                Estado
              </label>
              <select
                id="loc-state"
                value={activeState}
                onChange={(e) => {
                  const nextState = e.target.value;
                  setGeoStatus(null);
                  setSelectedLocation(nextState === 'Todos' ? 'Todas' : nextState);
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-surface-subtle border border-border text-xs text-ink focus:border-brand focus:outline-none cursor-pointer"
              >
                <option value="Todos">Todos los estados</option>
                {states.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="loc-city" className="block text-[11px] font-medium text-ink-subtle">
                Ciudad
              </label>
              <select
                id="loc-city"
                value={citiesForState.includes(selectedLocation) ? selectedLocation : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    applyLocation(activeState === 'Todos' ? 'Todas' : activeState, close);
                  } else {
                    applyLocation(val, close);
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-surface-subtle border border-border text-xs text-ink focus:border-brand focus:outline-none cursor-pointer"
              >
                <option value="">
                  {activeState === 'Todos'
                    ? 'Todas las ciudades'
                    : `Todo ${activeState}`}
                </option>
                {citiesForState.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </Dropdown>
  );
}
