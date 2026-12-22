// ─── Standalone Library types ─────────────────────────────────────────────────

export interface City {
  id: string
  name: string
  country: string
  location: string
  photo?: string
  map_url?: string
}

export interface Hotel {
  id: string
  name: string
  stars: number
  location: string
  photo?: string
  website?: string
  map_url?: string
}

export interface Airline {
  id: string
  name: string
  photo?: string
  type?: 'domestic' | 'international'
  checked_bags_count?: number
  checked_bags_weight_kg?: number
  carry_on_weight_kg?: number
}

// Inclusion state used for both itinerary days and excursions. `price` only
// applies when `excluded` — an optional add-on amount for booking it
// separately; left unset, it's just excluded with nothing to add on.
// 'empty' is a real, explicit "not decided yet" state — new itinerary days
// and newly-added excursions start there instead of being assumed
// Included, and it renders no pill at all on the public trip page.
export type InclusionStatus = 'empty' | 'excluded' | 'included'

// Coerces a stored inclusion value into the current model. Data saved by an
// earlier version of this feature may still hold the old boolean
// (true/false), or the short-lived 3-state strings
// ('included_free'/'included_paid'); those, and the current 'included'
// string, all normalize to 'included'. 'excluded'/'empty' pass through
// as-is. A value that's missing entirely — every itinerary day and
// excursion saved before this field existed — defaults to 'included', so
// trips that predate this feature keep displaying exactly as before.
export function normalizeInclusion(raw: unknown): InclusionStatus {
  if (raw === 'excluded' || raw === false) return 'excluded'
  if (raw === 'empty') return 'empty'
  return 'included'
}

export interface Excursion {
  id: string
  name: string
  description: string
  photo?: string
  inclusion: InclusionStatus   // default used when this excursion is added to a trip
  price?: number                // optional add-on EGP amount, only when inclusion is 'excluded'
}

// ─── Core types ───────────────────────────────────────────────────────────────

// The 8 curated tour-destination taxonomy terms (also used by the site's
// homepage "Popular Destinations" widget) — the only values ever assigned to
// a trip's category, so the taxonomy never gets polluted with one-off terms.
export const TRIP_CATEGORIES = [
  'Western Europe',
  'Eastern Europe',
  'Southern Europe',
  'Northern Europe',
  'Middle East',
  'Far East',
  'Asia',
  'African Adventure',
] as const

export type TripCategory = typeof TRIP_CATEGORIES[number]

// WordPress term names can carry invisible format characters (a leading
// U+2060 on "Eastern Europe" broke form validation). Anything that still
// isn't a known category becomes undefined so it can never block saving.
export function normalizeTripCategory(raw?: string | null): TripCategory | undefined {
  const cleaned = (raw ?? '').replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '').trim()
  return (TRIP_CATEGORIES as readonly string[]).includes(cleaned) ? cleaned as TripCategory : undefined
}

export interface Trip {
  id: string
  title: string
  trip_number: string
  description: string
  destination: string
  trip_category?: TripCategory

  // Dates
  travel_date: string   // ISO date string, e.g. "2026-07-01"
  end_date: string      // ISO date string
  duration_days: number
  duration_nights: number

  // Pricing
  price_adult: number
  price_child: number
  deposit: number
  single_rate: number

  featured_image?: string
  brochure_url?: string   // uploaded brochure PDF; public trip page hides the button when unset
  status: 'draft' | 'published'
  availability: 'available' | 'completed'   // manually set; 'completed' = greyed out on public site
  created_at: string

  // Library ID references
  city_ids: string[]
  hotel_ids: string[]
  airline_ids: string[]
  excursion_ids: string[]

  // Inclusion status (and optional add-on price, when excluded) of each
  // selected excursion in THIS trip, keyed by excursion id. Decided per trip
  // (the same excursion can be included on one trip and a paid add-on on
  // another), not on the Excursion library item itself — see
  // components/trip-form.tsx.
  excursion_inclusion: Record<string, { status: InclusionStatus; price?: number }>

  // Nights stayed per city (city_id -> nights); duration_nights/duration_days
  // are derived from this as the source of truth (see components/trip-form.tsx)
  city_nights: Record<string, number>

  // Day-by-day itinerary. Ordered by array position (day numbers are kept
  // sequential 1..N by the editor UI, not independently reorderable — see
  // components/trip-form.tsx).
  itinerary: { day: number; title: string; description: string; inclusion: InclusionStatus; price?: number }[]
}

export type TripInput = Omit<Trip, 'id' | 'created_at'> & {
  featured_image_id?: number   // WordPress attachment ID — set as post thumbnail
}
export type CityInput = Omit<City, 'id'>
export type HotelInput = Omit<Hotel, 'id'>
export type AirlineInput = Omit<Airline, 'id'>
export type ExcursionInput = Omit<Excursion, 'id'>

export interface Booking {
  id: string
  customer_name: string
  customer_email: string
  trip_id: string
  trip_title: string
  booking_date: string
  status: 'confirmed' | 'pending' | 'cancelled'
  amount: number
  notes?: string
}

export interface Customer {
  id: string
  name: string
  email: string
  phone?: string
  trip_id?: string
  trip_title?: string
  enquiry_date: string
}

export interface Package {
  id: string
  name: string
  price: number
  trip_id: string
  trip_title: string
  inclusions: string
  max_people: number
  created_at: string
}

export type PackageInput = Omit<Package, 'id' | 'created_at' | 'trip_title'>
