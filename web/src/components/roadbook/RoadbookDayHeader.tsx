import type { DayCitySource } from '@carnet-de-route/shared';
import {
  Check,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  MapPin,
  Plus,
  Sun,
} from 'lucide-react';
import {
  formatShortCacheDate,
  type DayWeatherSummary,
  type WeatherIconKind,
} from '../../utils/weather.js';

const SHORT_DAY_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

export function formatShortDayDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return isoDate;
  }
  const [year, month, day] = parts as [number, number, number];
  return SHORT_DAY_FORMATTER.format(new Date(year, month - 1, day));
}

function renderWeatherIcon(kind: WeatherIconKind) {
  const iconProps = { size: 13, 'aria-hidden': true as const };
  switch (kind) {
    case 'sun':
      return <Sun {...iconProps} />;
    case 'partly':
      return <CloudSun {...iconProps} />;
    case 'cloud':
      return <Cloud {...iconProps} />;
    case 'fog':
      return <CloudFog {...iconProps} />;
    case 'rain':
      return <CloudRain {...iconProps} />;
    case 'snow':
      return <CloudSnow {...iconProps} />;
    case 'storm':
      return <CloudLightning {...iconProps} />;
  }
}

interface RoadbookDayHeaderProps {
  dayIndex: number;
  date: string;
  city: string | null;
  citySource: DayCitySource;
  weather?: DayWeatherSummary;
  isEditingCity: boolean;
  draftCity: string;
  onDraftCityChange: (value: string) => void;
  onSaveCity: () => void;
  onCancelEditCity: () => void;
  onClickCity: () => void;
  onAddStep: () => void;
}

export function RoadbookDayHeader({
  dayIndex,
  date,
  city,
  citySource,
  weather,
  isEditingCity,
  draftCity,
  onDraftCityChange,
  onSaveCity,
  onCancelEditCity,
  onClickCity,
  onAddStep,
}: RoadbookDayHeaderProps) {
  const cacheLabel = weather?.isStaleOrOffline ? formatShortCacheDate(weather.fetchedAt) : '';
  const precipPart =
    weather && weather.precipProbMax !== null && weather.precipProbMax >= 15
      ? ` · ${weather.precipProbMax} %`
      : '';
  const weatherTitle = weather
    ? `${weather.label}${weather.precipProbMax !== null ? ` · Risque pluie ${weather.precipProbMax} %` : ''} · Open-Meteo${cacheLabel ? ` (cache du ${cacheLabel})` : ''}`
    : '';

  return (
    <div className="day-section__title">
      <div className="day-section__heading">
        <h3 className="day-section__title-text" title={date}>
          Jour {dayIndex + 1} · {formatShortDayDate(date)}
        </h3>

        {isEditingCity ? (
          <span className="day-city-editor">
            <input
              aria-label={`Ville prévue pour le ${date}`}
              className="input input--inline"
              placeholder="Ville prévue (ex. Milan)"
              value={draftCity}
              onChange={(e) => onDraftCityChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onSaveCity();
                } else if (e.key === 'Escape') {
                  onCancelEditCity();
                }
              }}
            />
            <button type="button" className="btn btn--sm btn--primary" onClick={onSaveCity}>
              <Check size={14} />
              OK
            </button>
          </span>
        ) : (
          <button
            type="button"
            className={`badge badge--interactive ${citySource === 'accommodation' ? 'badge--primary' : citySource === 'manual' ? 'badge--warn' : ''}`}
            title={
              citySource === 'accommodation'
                ? 'Ville issue de votre hébergement (cliquez pour modifier la fiche hébergement)'
                : 'Cliquez pour définir ou modifier la ville prévue ce jour'
            }
            onClick={onClickCity}
          >
            <MapPin size={12} aria-hidden="true" />
            {city ? city : '+ Ville'}
          </button>
        )}

        {weather && (
          <span className="weather-pill" role="note" title={weatherTitle} aria-label={weatherTitle}>
            {renderWeatherIcon(weather.kind)}
            <span>
              {Math.round(weather.tempMinC)}° / {Math.round(weather.tempMaxC)}°{precipPart}
            </span>
            {cacheLabel && <span className="weather-pill__meta">· Cache {cacheLabel}</span>}
          </span>
        )}
      </div>

      <button type="button" className="btn btn--sm btn--ghost" onClick={onAddStep}>
        <Plus size={14} />
        Étape
      </button>
    </div>
  );
}
