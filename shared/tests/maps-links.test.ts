import { describe, expect, it } from 'vitest';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsPoiSearchUrl,
  formatLocationParam,
  isValidCoordinates,
  mapTransportModeToGoogle,
  parseGoogleMapsCoordinates,
  sanitizeHttpUrl,
} from '../src/maps-links.js';
import { deriveAccommodationPairs } from '../src/roadbook.js';
import type { Accommodation, AccommodationLeg } from '../src/models.js';

describe('isValidCoordinates & formatLocationParam', () => {
  it('valide les bornes géographiques', () => {
    expect(isValidCoordinates(48.8566, 2.3522)).toBe(true);
    expect(isValidCoordinates(-90, 180)).toBe(true);
    expect(isValidCoordinates(91, 0)).toBe(false);
    expect(isValidCoordinates(0, -181)).toBe(false);
    expect(isValidCoordinates(Number.NaN, 2)).toBe(false);
    expect(isValidCoordinates(null, 2)).toBe(false);
  });

  it('privilégie les coordonnées, puis adresse, puis nom', () => {
    expect(formatLocationParam({ lat: 45.4642, lng: 9.19, address: 'Milan', name: 'Hôtel' })).toBe(
      '45.4642,9.19',
    );
    expect(formatLocationParam({ address: '  Via Roma 1  ', name: 'Hôtel' })).toBe('Via Roma 1');
    expect(formatLocationParam({ address: '   ', name: '  Gare Centrale  ' })).toBe('Gare Centrale');
    expect(formatLocationParam({})).toBe('');
  });
});

describe('Générateurs de liens Google Maps', () => {
  it('convertit chaque mode de transport vers le paramètre Google Maps attendu', () => {
    expect(mapTransportModeToGoogle('car')).toBe('driving');
    expect(mapTransportModeToGoogle('walk')).toBe('walking');
    expect(mapTransportModeToGoogle('train')).toBe('transit');
    expect(mapTransportModeToGoogle('bus')).toBe('transit');
    expect(mapTransportModeToGoogle('ferry')).toBe('transit');
    expect(mapTransportModeToGoogle('flight')).toBe('transit');
  });

  it('génère une URL de trajet entre deux hébergements', () => {
    const url = buildGoogleMapsDirectionsUrl(
      { lat: 48.8566, lng: 2.3522, name: 'Paris' },
      { address: 'Piazza del Duomo, Milan' },
      'train',
    );
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://www.google.com');
    expect(parsed.pathname).toBe('/maps/dir/');
    expect(parsed.searchParams.get('api')).toBe('1');
    expect(parsed.searchParams.get('origin')).toBe('48.8566,2.3522');
    expect(parsed.searchParams.get('destination')).toBe('Piazza del Duomo, Milan');
    expect(parsed.searchParams.get('travelmode')).toBe('transit');
  });

  it('génère une URL de trajet sans origin/destination si vides', () => {
    const url = buildGoogleMapsDirectionsUrl({}, {});
    const parsed = new URL(url);
    expect(parsed.searchParams.get('origin')).toBeNull();
    expect(parsed.searchParams.get('destination')).toBeNull();
    expect(parsed.searchParams.get('travelmode')).toBe('driving');
  });

  it('génère une URL de recherche de points d’intérêt autour d’une localité', () => {
    const url = buildGoogleMapsPoiSearchUrl('restaurant', { address: 'Côme, Italie' });
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/maps/search/');
    expect(parsed.searchParams.get('query')).toBe('restaurant near Côme, Italie');

    const urlSansLoc = buildGoogleMapsPoiSearchUrl('musée', {});
    expect(new URL(urlSansLoc).searchParams.get('query')).toBe('musée');
  });

  it('conserve un maps_url valide existant et génère une recherche sinon', () => {
    expect(
      buildGoogleMapsPlaceUrl({
        maps_url: 'https://maps.app.goo.gl/abc123',
        name: 'Scala',
      }),
    ).toBe('https://maps.app.goo.gl/abc123');

    const fallback = buildGoogleMapsPlaceUrl({
      maps_url: 'javascript:alert(1)',
      name: 'Teatro alla Scala',
    });
    expect(new URL(fallback).searchParams.get('query')).toBe('Teatro alla Scala');

    const malformed = buildGoogleMapsPlaceUrl({
      maps_url: 'not a valid url',
      address: 'Via Filodrammatici 2, Milano',
    });
    expect(new URL(malformed).searchParams.get('query')).toBe('Via Filodrammatici 2, Milano');
  });

  it('sanitizeHttpUrl bloque les schémas dangereux et protège deriveAccommodationPairs', () => {
    expect(sanitizeHttpUrl('https://www.google.com/maps/dir/?api=1')).toBe(
      'https://www.google.com/maps/dir/?api=1',
    );
    expect(sanitizeHttpUrl('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>')).toBeNull();
    expect(sanitizeHttpUrl('not-a-url')).toBeNull();

    const meta = {
      version: 1,
      server_seq: 1,
      updated_at: '2026-12-30T10:00:00.000Z',
      updated_by_device: 'PC',
      deleted_at: null,
    };
    const tripId = '11111111-1111-4111-8111-111111111111';
    const acc1: Accommodation = {
      ...meta,
      id: '22222222-2222-4222-8222-222222222221',
      trip_id: tripId,
      name: 'Milan',
      city: 'Milan',
      accommodation_type: 'hotel',
      status: 'confirmed',
      address: null,
      lat: 45.46,
      lng: 9.19,
      maps_url: null,
      check_in_date: '2026-07-10',
      check_in_time: null,
      check_out_date: '2026-07-12',
      check_out_time: null,
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 0,
    };
    const acc2: Accommodation = {
      ...acc1,
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Côme',
      city: 'Côme',
      check_in_date: '2026-07-12',
      check_out_date: '2026-07-14',
      sort_order: 1,
    };
    const badLeg: AccommodationLeg = {
      ...meta,
      id: '33333333-3333-4333-8333-333333333331',
      trip_id: tripId,
      from_accommodation_id: acc1.id,
      to_accommodation_id: acc2.id,
      travel_date: '2026-07-12',
      transport_mode: 'car',
      distance_km: 50,
      duration_minutes: 45,
      maps_directions_url: 'javascript:alert(1)',
      notes: null,
    };

    const pairs = deriveAccommodationPairs([acc1, acc2], [badLeg]);
    expect(pairs[0]?.directionsUrl).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\//);
  });
});

describe('parseGoogleMapsCoordinates', () => {
  it('extrait en priorité les coordonnées exactes !3d...!4d...', () => {
    const url =
      'https://www.google.com/maps/place/Teatro+alla+Scala/@45.467,9.189,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d45.467456!4d9.189567!16s';
    expect(parseGoogleMapsCoordinates(url)).toEqual({ lat: 45.467456, lng: 9.189567 });
  });

  it('extrait @lat,lng quand !3d!4d est absent ou hors bornes', () => {
    expect(
      parseGoogleMapsCoordinates('https://www.google.com/maps/@-33.8688,151.2093,14z'),
    ).toEqual({ lat: -33.8688, lng: 151.2093 });

    expect(
      parseGoogleMapsCoordinates(
        'https://www.google.com/maps/place/Test/@48.8566,2.3522,15z/data=!3d99.9!4d2.3',
      ),
    ).toEqual({ lat: 48.8566, lng: 2.3522 });
  });

  it('extrait les coordonnées depuis ?q=, destination=, ll= et query=', () => {
    expect(parseGoogleMapsCoordinates('https://maps.google.com/?q=45.81,9.08')).toEqual({
      lat: 45.81,
      lng: 9.08,
    });
    expect(
      parseGoogleMapsCoordinates(
        'https://www.google.com/maps/dir/?api=1&destination=43.7696,%2011.2558',
      ),
    ).toEqual({ lat: 43.7696, lng: 11.2558 });
    expect(parseGoogleMapsCoordinates('https://maps.google.com/?ll=41.9028,12.4964')).toEqual({
      lat: 41.9028,
      lng: 12.4964,
    });
    expect(
      parseGoogleMapsCoordinates('https://www.google.com/maps/search/?api=1&query=45.44,12.31'),
    ).toEqual({ lat: 45.44, lng: 12.31 });
  });

  it('retourne null sur liens courts, URLs non valides, non-HTTP ou coordonnées hors bornes', () => {
    expect(parseGoogleMapsCoordinates('')).toBeNull();
    expect(parseGoogleMapsCoordinates('   ')).toBeNull();
    expect(parseGoogleMapsCoordinates('not-a-url')).toBeNull();
    expect(parseGoogleMapsCoordinates('ftp://google.com/@48.8,2.3')).toBeNull();
    expect(parseGoogleMapsCoordinates('https://maps.app.goo.gl/XyZ123')).toBeNull();
    expect(parseGoogleMapsCoordinates('https://goo.gl/maps/AbC123')).toBeNull();
    expect(parseGoogleMapsCoordinates('https://www.google.com/maps/@95.0,2.35,15z')).toBeNull();
    expect(parseGoogleMapsCoordinates('https://maps.google.com/?q=Milan,Italie')).toBeNull();
    expect(parseGoogleMapsCoordinates('https://maps.google.com/?q=45.0,200.0')).toBeNull();
  });
});
