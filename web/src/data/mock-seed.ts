import type {
  Accommodation,
  AccommodationLeg,
  Attachment,
  Booking,
  BudgetItem,
  PlaceActivity,
  Trip,
} from '@carnet-de-route/shared';

export function createSamplePdfBytes(lines: string[]): Uint8Array {
  const escaped = lines.map((line) =>
    line.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)'),
  );
  const textOps = escaped
    .map((line, index) => `${index === 0 ? '' : '0 -22 Td '}(${line}) Tj`)
    .join('\n');
  const streamContent = `BT\n/F1 14 Tf\n54 740 Td\n${textOps}\nET\n`;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

const META = {
  version: 1,
  server_seq: 10,
  updated_at: '2026-12-27T10:00:00.000Z',
  updated_by_device: 'PC',
  deleted_at: null,
} as const;

export const MOCK_TRIP_ITALY_ID = '11111111-1111-4111-8111-111111111101';
export const MOCK_TRIP_LYON_ID = '11111111-1111-4111-8111-111111111102';

export const MOCK_ACC_MILAN_ID = '22222222-2222-4222-8222-222222222201';
export const MOCK_ACC_COME_ID = '22222222-2222-4222-8222-222222222202';
export const MOCK_ACC_VENISE_ID = '22222222-2222-4222-8222-222222222203';

export const MOCK_BOOKING_FLIGHT_OUT_ID = '33333333-3333-4333-8333-333333333301';
export const MOCK_PLACE_DUOMO_ID = '44444444-4444-4444-8444-444444444401';
export const MOCK_ATTACHMENT_FLIGHT_ID = '77777777-7777-4777-8777-777777777701';

export interface MockDataset {
  trips: Trip[];
  accommodations: Accommodation[];
  accommodationLegs: AccommodationLeg[];
  bookings: Booking[];
  places: PlaceActivity[];
  budgetItems: BudgetItem[];
  attachments: Attachment[];
  blobs: Map<string, Blob>;
}

export function createMockSeedDataset(): MockDataset {
  const samplePdfBytes = createSamplePdfBytes([
    'CARNET DE ROUTE - BILLET ELECTRONIQUE',
    'Compagnie : Air France - Vol AF1314',
    'Depart : Paris CDG 2026-07-10 08:15 (Europe/Paris)',
    'Arrivee : Milan MXP 2026-07-10 09:45 (Europe/Rome)',
    'Reference PNR : AF842K',
  ]);
  const samplePdfCopy = new Uint8Array(samplePdfBytes.byteLength);
  samplePdfCopy.set(samplePdfBytes);
  const samplePdfBlob = new Blob([samplePdfCopy.buffer], { type: 'application/pdf' });

  const blobs = new Map<string, Blob>();
  blobs.set(MOCK_ATTACHMENT_FLIGHT_ID, samplePdfBlob);

  return {
    trips: [
      {
        ...META,
        id: MOCK_TRIP_ITALY_ID,
        title: 'Roadtrip Italie du Nord — Lacs & Venise',
        start_date: '2026-07-10',
        end_date: '2026-07-15',
        notes: 'Cartes Google Maps Lombardie + Vénétie à télécharger avant le départ.',
        day_cities: { '2026-07-13': 'Vérone (à confirmer)' },
      },
      {
        ...META,
        id: MOCK_TRIP_LYON_ID,
        title: 'Week-end gastronomique à Lyon',
        start_date: '2026-03-14',
        end_date: '2026-03-16',
        notes: 'Voyage passé conservé en archive locale.',
        day_cities: { '2026-03-14': 'Lyon', '2026-03-15': 'Lyon', '2026-03-16': 'Lyon' },
      },
    ],
    accommodations: [
      {
        ...META,
        id: MOCK_ACC_MILAN_ID,
        trip_id: MOCK_TRIP_ITALY_ID,
        name: 'Hôtel Brera Milano',
        city: 'Milan',
        accommodation_type: 'hotel',
        status: 'confirmed',
        address: 'Via Solferino 18, 20121 Milano, Italie',
        lat: 45.4748,
        lng: 9.1883,
        maps_url: null,
        check_in_date: '2026-07-10',
        check_in_time: '15:00',
        check_out_date: '2026-07-12',
        check_out_time: '10:30',
        booking_ref: 'BK-4829104',
        provider: 'Booking.com',
        phone: '+39 02 6578900',
        notes: 'Parking privé réservé sur place (25 EUR/jour).',
        sort_order: 0,
      },
      {
        ...META,
        id: MOCK_ACC_COME_ID,
        trip_id: MOCK_TRIP_ITALY_ID,
        name: 'Albergo Bellagio Lac de Côme',
        city: 'Bellagio (Lac de Côme)',
        accommodation_type: 'hotel',
        status: 'confirmed',
        address: 'Lungolago Europa 14, 22021 Bellagio, Italie',
        lat: 45.9866,
        lng: 9.2576,
        maps_url: null,
        check_in_date: '2026-07-12',
        check_in_time: '14:00',
        check_out_date: '2026-07-13',
        check_out_time: '10:00',
        booking_ref: 'COMO-7721',
        provider: 'Direct Hôtel',
        phone: '+39 031 950111',
        notes: 'Vue lac, petit-déjeuner inclus.',
        sort_order: 1,
      },
      {
        ...META,
        id: MOCK_ACC_VENISE_ID,
        trip_id: MOCK_TRIP_ITALY_ID,
        name: "Ca' San Marco Venise",
        city: 'Venise',
        accommodation_type: 'airbnb',
        status: 'confirmed',
        address: 'Calle delle Bande 5264, 30122 Venezia, Italie',
        lat: 45.4362,
        lng: 12.3396,
        maps_url: null,
        check_in_date: '2026-07-14',
        check_in_time: '16:00',
        check_out_date: '2026-07-15',
        check_out_time: '10:00',
        booking_ref: 'VCE-19384',
        provider: 'Airbnb',
        phone: null,
        notes: 'Boîte à clés — code communiqué la veille.',
        sort_order: 2,
      },
    ],
    accommodationLegs: [
      {
        ...META,
        id: '66666666-6666-4666-8666-666666666601',
        trip_id: MOCK_TRIP_ITALY_ID,
        from_accommodation_id: MOCK_ACC_MILAN_ID,
        to_accommodation_id: MOCK_ACC_COME_ID,
        travel_date: '2026-07-12',
        transport_mode: 'car',
        distance_km: 76.4,
        duration_minutes: 85,
        maps_directions_url: null,
        notes: 'Passage par la route côtière SP583.',
      },
    ],
    bookings: [
      {
        ...META,
        id: MOCK_BOOKING_FLIGHT_OUT_ID,
        trip_id: MOCK_TRIP_ITALY_ID,
        type: 'flight',
        status: 'confirmed',
        title: 'Vol aller Paris CDG -> Milan MXP (AF1314)',
        provider: 'Air France',
        booking_ref: 'AF842K',
        start_local_datetime: '2026-07-10T08:15',
        start_timezone: 'Europe/Paris',
        end_local_datetime: '2026-07-10T09:45',
        end_timezone: 'Europe/Rome',
        departure_location: 'Paris Charles-de-Gaulle (T2F)',
        arrival_location: 'Milan Malpensa (T1)',
        address: 'Aeroporto Milano Malpensa',
        lat: 45.63,
        lng: 8.723,
        maps_url: null,
        notes: 'Bagage cabine inclus.',
      },
      {
        ...META,
        id: '33333333-3333-4333-8333-333333333302',
        trip_id: MOCK_TRIP_ITALY_ID,
        type: 'car_rental',
        status: 'confirmed',
        title: 'Location voiture compacte — Malpensa',
        provider: 'Europcar',
        booking_ref: 'EUC-904812',
        start_local_datetime: '2026-07-10T10:30',
        start_timezone: 'Europe/Rome',
        end_local_datetime: '2026-07-14T11:30',
        end_timezone: 'Europe/Rome',
        departure_location: 'Comptoir Europcar MXP T1',
        arrival_location: 'Restitution Piazzale Roma Venise',
        address: 'Piazzale Roma, Venezia',
        lat: 45.4381,
        lng: 12.3186,
        maps_url: null,
        notes: 'Plein/plein, assurance zéro franchise.',
      },
      {
        ...META,
        id: '33333333-3333-4333-8333-333333333303',
        trip_id: MOCK_TRIP_ITALY_ID,
        type: 'flight',
        status: 'confirmed',
        title: 'Vol retour Venise VCE -> Paris CDG (AF1127)',
        provider: 'Air France',
        booking_ref: 'AF842K',
        start_local_datetime: '2026-07-15T17:40',
        start_timezone: 'Europe/Rome',
        end_local_datetime: '2026-07-15T19:25',
        end_timezone: 'Europe/Paris',
        departure_location: 'Venise Marco Polo',
        arrival_location: 'Paris CDG',
        address: null,
        lat: null,
        lng: null,
        maps_url: null,
        notes: null,
      },
    ],
    places: [
      {
        ...META,
        id: MOCK_PLACE_DUOMO_ID,
        trip_id: MOCK_TRIP_ITALY_ID,
        day_date: '2026-07-10',
        start_local_time: '16:30',
        title: 'Duomo de Milan & Terrasses',
        category: 'sight',
        description: 'Accès aux toits en fin d’après-midi.',
        address: 'Piazza del Duomo, Milano',
        lat: 45.4642,
        lng: 9.19,
        maps_url: null,
        status: 'confirmed',
        booking_ref: 'DUOMO-4512',
        provider: 'Veneranda Fabbrica',
        sort_order: 0,
        notes: 'Billets coupe-file recommandés.',
      },
      {
        ...META,
        id: '44444444-4444-4444-8444-444444444402',
        trip_id: MOCK_TRIP_ITALY_ID,
        day_date: '2026-07-12',
        start_local_time: '14:30',
        title: 'Villa del Balbianello',
        category: 'sight',
        description: 'Jardins et embarcadère depuis Lenno.',
        address: 'Via Guido Monzino 1, Tremezzina',
        lat: 45.9652,
        lng: 9.2025,
        maps_url: null,
        status: 'planned',
        booking_ref: null,
        provider: null,
        sort_order: 0,
        notes: null,
      },
      {
        ...META,
        id: '44444444-4444-4444-8444-444444444403',
        trip_id: MOCK_TRIP_ITALY_ID,
        day_date: '2026-07-14',
        start_local_time: '20:00',
        title: 'Trattoria al Ponte (à localiser)',
        category: 'restaurant',
        description: 'Spécialités vénitiennes repérées sur Google Maps.',
        address: 'Cannaregio, Venezia',
        lat: null,
        lng: null,
        maps_url: null,
        status: 'planned',
        booking_ref: null,
        provider: null,
        sort_order: 0,
        notes: 'Placer le repère sur la carte avant le départ.',
      },
      {
        ...META,
        id: '44444444-4444-4444-8444-444444444404',
        trip_id: MOCK_TRIP_ITALY_ID,
        day_date: null,
        start_local_time: null,
        title: 'Excursion Île de Burano',
        category: 'activity',
        description: 'Maisons colorées — option si temps libre le 15 matin.',
        address: 'Burano, Venezia',
        lat: 45.4854,
        lng: 12.4167,
        maps_url: null,
        status: 'idea',
        booking_ref: null,
        provider: null,
        sort_order: 0,
        notes: 'Vaporetto ligne 12 depuis Fondamente Nove.',
      },
    ],
    budgetItems: [
      {
        ...META,
        id: '55555555-5555-4555-8555-555555555501',
        trip_id: MOCK_TRIP_ITALY_ID,
        category: 'transport',
        label: 'Billets avion A/R Paris - Italie',
        planned_eur_cents: 42000,
        actual_eur_cents: 43850,
        expense_date: '2026-05-12',
        linked_entity_type: 'bookings',
        linked_entity_id: MOCK_BOOKING_FLIGHT_OUT_ID,
        notes: null,
      },
      {
        ...META,
        id: '55555555-5555-4555-8555-555555555502',
        trip_id: MOCK_TRIP_ITALY_ID,
        category: 'accommodation',
        label: 'Hôtel Brera Milano (2 nuits)',
        planned_eur_cents: 36000,
        actual_eur_cents: 36000,
        expense_date: '2026-07-10',
        linked_entity_type: 'accommodations',
        linked_entity_id: MOCK_ACC_MILAN_ID,
        notes: null,
      },
      {
        ...META,
        id: '55555555-5555-4555-8555-555555555503',
        trip_id: MOCK_TRIP_ITALY_ID,
        category: 'rental',
        label: 'Location voiture Europcar (4 jours)',
        planned_eur_cents: 24000,
        actual_eur_cents: 22900,
        expense_date: '2026-07-10',
        linked_entity_type: null,
        linked_entity_id: null,
        notes: null,
      },
      {
        ...META,
        id: '55555555-5555-4555-8555-555555555504',
        trip_id: MOCK_TRIP_ITALY_ID,
        category: 'food',
        label: 'Budget repas (estimation 5 jours)',
        planned_eur_cents: 35000,
        actual_eur_cents: 0,
        expense_date: null,
        linked_entity_type: null,
        linked_entity_id: null,
        notes: null,
      },
      {
        ...META,
        id: '55555555-5555-4555-8555-555555555505',
        trip_id: MOCK_TRIP_ITALY_ID,
        category: 'activity',
        label: 'Duomo & Villa Balbianello',
        planned_eur_cents: 9500,
        actual_eur_cents: 4800,
        expense_date: '2026-07-10',
        linked_entity_type: 'places_activities',
        linked_entity_id: MOCK_PLACE_DUOMO_ID,
        notes: null,
      },
    ],
    attachments: [
      {
        id: MOCK_ATTACHMENT_FLIGHT_ID,
        trip_id: MOCK_TRIP_ITALY_ID,
        entity_type: 'bookings',
        entity_id: MOCK_BOOKING_FLIGHT_OUT_ID,
        filename: 'Billet_AirFrance_AF842K.pdf',
        mime_type: 'application/pdf',
        size_bytes: samplePdfBlob.size,
        sha256: 'a'.repeat(64),
        storage_path: `/data/files/${MOCK_ATTACHMENT_FLIGHT_ID}.pdf`,
        server_seq: 10,
        created_at: '2026-12-27T10:00:00.000Z',
        deleted_at: null,
      },
    ],
    blobs,
  };
}
