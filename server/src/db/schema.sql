CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

INSERT OR IGNORE INTO sync_meta (key, value) VALUES ('server_seq', 0);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  server_seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_device TEXT NOT NULL,
  deleted_at TEXT,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  notes TEXT,
  day_cities TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_trips_seq ON trips (server_seq);

CREATE TABLE IF NOT EXISTS accommodations (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  server_seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_device TEXT NOT NULL,
  deleted_at TEXT,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  name TEXT NOT NULL,
  city TEXT,
  accommodation_type TEXT NOT NULL DEFAULT 'hotel',
  status TEXT NOT NULL DEFAULT 'confirmed',
  address TEXT,
  lat REAL,
  lng REAL,
  maps_url TEXT,
  check_in_date TEXT NOT NULL,
  check_in_time TEXT,
  check_out_date TEXT NOT NULL,
  check_out_time TEXT,
  booking_ref TEXT,
  provider TEXT,
  phone TEXT,
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_accommodations_trip ON accommodations (trip_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_accommodations_seq ON accommodations (server_seq);

CREATE TABLE IF NOT EXISTS accommodation_legs (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  server_seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_device TEXT NOT NULL,
  deleted_at TEXT,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  from_accommodation_id TEXT NOT NULL REFERENCES accommodations(id),
  to_accommodation_id TEXT NOT NULL REFERENCES accommodations(id),
  travel_date TEXT NOT NULL,
  transport_mode TEXT NOT NULL,
  distance_km REAL,
  duration_minutes INTEGER,
  maps_directions_url TEXT,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_legs_trip ON accommodation_legs (trip_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_legs_seq ON accommodation_legs (server_seq);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  server_seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_device TEXT NOT NULL,
  deleted_at TEXT,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed',
  title TEXT NOT NULL,
  provider TEXT,
  booking_ref TEXT,
  start_local_datetime TEXT NOT NULL,
  start_timezone TEXT,
  end_local_datetime TEXT,
  end_timezone TEXT,
  departure_location TEXT,
  arrival_location TEXT,
  address TEXT,
  lat REAL,
  lng REAL,
  maps_url TEXT,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_bookings_trip ON bookings (trip_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_bookings_seq ON bookings (server_seq);

CREATE TABLE IF NOT EXISTS places_activities (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  server_seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_device TEXT NOT NULL,
  deleted_at TEXT,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  day_date TEXT,
  start_local_time TEXT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  address TEXT,
  lat REAL,
  lng REAL,
  maps_url TEXT,
  status TEXT NOT NULL,
  booking_ref TEXT,
  provider TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_places_trip ON places_activities (trip_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_places_seq ON places_activities (server_seq);

CREATE TABLE IF NOT EXISTS budget_items (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  server_seq INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_device TEXT NOT NULL,
  deleted_at TEXT,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  planned_eur_cents INTEGER NOT NULL DEFAULT 0,
  actual_eur_cents INTEGER NOT NULL DEFAULT 0,
  expense_date TEXT,
  linked_entity_type TEXT,
  linked_entity_id TEXT,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_budget_trip ON budget_items (trip_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_budget_seq ON budget_items (server_seq);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  server_seq INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_attachments_trip ON attachments (trip_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments (entity_type, entity_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_attachments_seq ON attachments (server_seq);
