'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MultiSelect }        from '@/components/multi-select'
import { ImageUploadField }   from '@/components/image-upload-field'
import { PdfUploadField }     from '@/components/pdf-upload-field'
import { DatePicker } from '@/components/date-picker'
import { InclusionSelect } from '@/components/inclusion-select'
import { X } from 'lucide-react'
import { formatBaggage } from '@/lib/format-baggage'
import { TRIP_CATEGORIES, normalizeInclusion, normalizeTripCategory } from '@/lib/types'
import type { Trip, City, Hotel, Airline, Excursion, TripCategory, InclusionStatus } from '@/lib/types'

// ─── Schema ──────────────────────────────────────────────────────────────────

const tripSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters'),
  trip_number: z.string().min(1, 'Trip number is required'),
  description: z.string().min(1, 'Description is required'),
  destination: z.string().min(1, 'Destination is required'),
  // WordPress returns '' (not undefined) for trips without a category set —
  // must accept '' explicitly, same as featured_image below, or zod rejects
  // it silently (no rendered error for this field) and the whole form
  // fails to submit with no visible feedback.
  trip_category: z.enum(TRIP_CATEGORIES).or(z.literal('')).optional(),
  travel_date: z.string().min(1, 'Travel date is required'),
  end_date: z.string().min(1, 'End date is required'),
  duration_days: z.coerce.number().int().nonnegative(),
  duration_nights: z.coerce.number().int().nonnegative(),
  price_adult: z.coerce.number().positive('Must be greater than 0'),
  price_child: z.coerce.number().nonnegative('Must be 0 or more'),
  deposit: z.coerce.number().nonnegative('Must be 0 or more'),
  single_rate: z.coerce.number().nonnegative('Must be 0 or more'),
  featured_image: z.string().url('Must be a valid URL').or(z.literal('')).optional(),
  brochure_url: z.string().url('Must be a valid URL').or(z.literal('')).optional(),
  status: z.enum(['draft', 'published']),
  city_ids: z.array(z.string()),
  hotel_ids: z.array(z.string()),
  airline_ids: z.array(z.string()),
  excursion_ids: z.array(z.string()),
})

type TripFormValues = z.infer<typeof tripSchema>

interface TripFormProps {
  trip?: Trip
  cities: City[]
  hotels: Hotel[]
  airlines: Airline[]
  excursions: Excursion[]
  nextTripNumber?: string   // pre-filled for new trips, e.g. "WH-221"
}

// ─── Section header ───────────────────────────────────────────────────────────

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3 pt-4">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 whitespace-nowrap">{title}</p>
      <div className="flex-1 h-px bg-[#1c1c1c]" />
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function TripForm({ trip, cities, hotels, airlines, excursions, nextTripNumber }: TripFormProps) {
  const router = useRouter()
  const isEditing = !!trip

  // Drop any selected library IDs that no longer resolve to a real item —
  // e.g. a City/Hotel/Airline/Excursion that was deleted from its library
  // after this trip selected it. Without this, a stale ID lingers forever:
  // the MultiSelect can't render a chip for it (so there's no "×" to remove
  // it with), yet it keeps getting resaved every time the trip is edited.
  // Pruning here means the very next save cleans it out for good.
  const cityIdSet      = new Set(cities.map(c => c.id))
  const hotelIdSet     = new Set(hotels.map(h => h.id))
  const airlineIdSet   = new Set(airlines.map(a => a.id))
  const excursionIdSet = new Set(excursions.map(e => e.id))

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<TripFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(tripSchema) as any,
    defaultValues: {
      title: trip?.title ?? '',
      trip_number: trip?.trip_number ?? nextTripNumber ?? '',
      description: trip?.description ?? '',
      destination: trip?.destination ?? '',
      trip_category: normalizeTripCategory(trip?.trip_category),
      travel_date: trip?.travel_date ?? '',
      end_date: trip?.end_date ?? '',
      duration_days: trip?.duration_days ?? undefined,
      duration_nights: trip?.duration_nights ?? undefined,
      price_adult: trip?.price_adult ?? undefined,
      price_child: trip?.price_child ?? undefined,
      deposit: trip?.deposit ?? undefined,
      single_rate: trip?.single_rate ?? undefined,
      featured_image: trip?.featured_image ?? '',
      brochure_url: trip?.brochure_url ?? '',
      status: trip?.status ?? 'draft',
      city_ids: (trip?.city_ids ?? []).filter(id => cityIdSet.has(id)),
      hotel_ids: (trip?.hotel_ids ?? []).filter(id => hotelIdSet.has(id)),
      airline_ids: (trip?.airline_ids ?? []).filter(id => airlineIdSet.has(id)),
      excursion_ids: (trip?.excursion_ids ?? []).filter(id => excursionIdSet.has(id)),
    },
  })

  // ── Nights per selected city — the source of truth for trip duration ──────
  // (travel_date/end_date are independently editable and no longer reconciled
  // against duration; see plan notes on this tradeoff)
  const [cityNights, setCityNights] = useState<Record<string, number>>(trip?.city_nights ?? {})
  const cityIds = watch('city_ids')

  // Keep cityNights in sync with the selected city list: prune removed
  // cities, default newly-added ones to 1 night.
  useEffect(() => {
    setCityNights(prev => {
      const next: Record<string, number> = {}
      for (const id of cityIds) next[id] = prev[id] ?? 1
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cityIds.join(',')])

  // Removes a city from the trip entirely — updates the same city_ids field
  // the "Select Cities" picker uses, so its chip disappears too. This is the
  // only way to remove a city whose library entry was since deleted, since
  // MultiSelect can't render a chip (and therefore no "×") for an ID it
  // doesn't recognize.
  function removeCity(id: string) {
    setValue('city_ids', cityIds.filter(cid => cid !== id))
  }

  // Duration is always the sum of per-city nights (+1 day)
  useEffect(() => {
    const nights = Object.values(cityNights).reduce((a, b) => a + b, 0)
    setValue('duration_nights', nights)
    setValue('duration_days', nights + 1)
  }, [cityNights, setValue])

  // ── Day-by-day itinerary — plain state, merged into the payload on submit
  // (same pattern as cityNights above; not part of the zod schema) ──────────
  type ItineraryDay = { day: number; title: string; description: string; inclusion: InclusionStatus; price?: number }
  const [itinerary, setItinerary] = useState<ItineraryDay[]>(
    (trip?.itinerary ?? []).map(d => ({ ...d, inclusion: normalizeInclusion(d.inclusion) }))
  )

  // Multi-select for bulk-deleting itinerary days (indices into `itinerary`).
  const [selectedDays, setSelectedDays] = useState<Set<number>>(new Set())

  function addDay() {
    setItinerary(prev => [...prev, { day: prev.length + 1, title: '', description: '', inclusion: 'empty' }])
  }
  function removeDay(index: number) {
    setItinerary(prev => prev.filter((_, i) => i !== index).map((d, i) => ({ ...d, day: i + 1 })))
    // Shift selected indices down past the removed day so an active bulk
    // selection stays pointed at the same rows.
    setSelectedDays(prev => {
      const next = new Set<number>()
      Array.from(prev).forEach(i => {
        if (i < index) next.add(i)
        else if (i > index) next.add(i - 1)
      })
      return next
    })
  }
  function toggleDaySelected(index: number) {
    setSelectedDays(prev => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }
  function toggleAllDaysSelected() {
    setSelectedDays(prev =>
      prev.size === itinerary.length ? new Set() : new Set(itinerary.map((_, i) => i))
    )
  }
  function removeSelectedDays() {
    setItinerary(prev => prev.filter((_, i) => !selectedDays.has(i)).map((d, i) => ({ ...d, day: i + 1 })))
    setSelectedDays(new Set())
  }
  function updateDay(index: number, field: 'title' | 'description', value: string) {
    setItinerary(prev => prev.map((d, i) => (i === index ? { ...d, [field]: value } : d)))
  }
  function updateDayInclusion(index: number, inclusion: InclusionStatus) {
    setItinerary(prev => prev.map((d, i) => (i === index ? { ...d, inclusion } : d)))
  }
  function updateDayPrice(index: number, price: number | undefined) {
    setItinerary(prev => prev.map((d, i) => (i === index ? { ...d, price } : d)))
  }

  // ── Per-trip excursion inclusion — the status (and price, if any) of each
  // selected excursion in THIS trip. Same plain-state pattern as
  // cityNights/itinerary. New selections default from the excursion
  // library item's own inclusion/price. ────────────────────────────────────
  type ExcursionInclusion = { status: InclusionStatus; price?: number }
  const [excursionInclusion, setExcursionInclusion] = useState<Record<string, ExcursionInclusion>>(
    Object.fromEntries(
      Object.entries(trip?.excursion_inclusion ?? {}).map(([id, v]) => [id, { status: normalizeInclusion(v?.status), price: v?.price }])
    )
  )
  const excursionIds = watch('excursion_ids')

  useEffect(() => {
    setExcursionInclusion(prev => {
      const next: Record<string, ExcursionInclusion> = {}
      for (const id of excursionIds) {
        const libExcursion = excursions.find(e => e.id === id)
        next[id] = prev[id] ?? { status: normalizeInclusion(libExcursion?.inclusion), price: libExcursion?.price }
      }
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [excursionIds.join(',')])

  // ── Featured image's WordPress attachment ID — only known right after a
  // fresh upload (see ImageUploadField). Omitted from the payload when unset
  // so editing a trip without re-uploading doesn't clobber an existing
  // featured image that was set some other way (e.g. via the Telegram bot).
  const [featuredImageId, setFeaturedImageId] = useState<number | undefined>(undefined)

  // Set when a submit fails validation, so it's never a silent no-op.
  const [invalidSubmit, setInvalidSubmit] = useState(false)

  const mutation = useMutation({
    mutationFn: async (data: TripFormValues) => {
      const url = isEditing ? `/api/trips/${trip.id}` : '/api/trips'
      const method = isEditing ? 'PUT' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          city_nights: cityNights,
          itinerary,
          excursion_inclusion: excursionInclusion,
          ...(featuredImageId ? { featured_image_id: featuredImageId } : {}),
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? 'Failed to save trip')
      }
      return res.json()
    },
    onSuccess: () => {
      router.push('/trips')
      router.refresh()
    },
  })

  const f = 'bg-[#09090b] border-[#1c1c1c] text-zinc-50 placeholder:text-zinc-600 focus-visible:ring-sky-500'
  const lbl = 'text-xs font-medium text-zinc-400'
  const err = 'text-xs text-red-400 mt-1'

  return (
    <form
      onSubmit={handleSubmit(
        data => { setInvalidSubmit(false); mutation.mutate(data) },
        () => {
          setInvalidSubmit(true)
          // After the error messages render, bring the first one into view.
          setTimeout(() => {
            document.querySelector('form p.text-red-400')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }, 0)
        },
      )}
      className="space-y-5 max-w-3xl"
    >

      {/* ── API error banner ── */}
      {mutation.isError && (
        <div className="rounded-md border border-red-800/60 bg-red-950/40 px-4 py-3 text-sm text-red-400">
          {(mutation.error as Error).message}
        </div>
      )}

      {/* ── Basic Info ── */}
      <SectionHeader title="Basic Information" />

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className={lbl}>Trip Title</Label>
          <Input {...register('title')} className={f} placeholder="e.g. Hunza Valley Explorer" />
          {errors.title && <p className={err}>{errors.title.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label className={lbl}>Trip Number</Label>
          <Input {...register('trip_number')} className={`${f} text-lg font-semibold`} placeholder="e.g. WH-001" />
          {errors.trip_number && <p className={err}>{errors.trip_number.message}</p>}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className={lbl}>Description</Label>
        <Textarea {...register('description')} className={f} rows={3} placeholder="Describe the trip…" />
        {errors.description && <p className={err}>{errors.description.message}</p>}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className={lbl}>Destination</Label>
          <Input {...register('destination')} className={f} placeholder="e.g. Hunza, Gilgit-Baltistan" />
          {errors.destination && <p className={err}>{errors.destination.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label className={lbl}>Status</Label>
          <Select
            defaultValue={watch('status')}
            onValueChange={val => setValue('status', val as 'draft' | 'published')}
          >
            <SelectTrigger className={f}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#111111] border-[#1c1c1c]">
              <SelectItem value="draft" className="text-zinc-300 focus:bg-zinc-800">Draft</SelectItem>
              <SelectItem value="published" className="text-zinc-300 focus:bg-zinc-800">Published</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className={lbl}>Trip Category <span className="text-zinc-600">(optional)</span></Label>
        <Select
          defaultValue={watch('trip_category')}
          onValueChange={val => setValue('trip_category', val as TripCategory)}
        >
          <SelectTrigger className={f}>
            <SelectValue placeholder="Not specified" />
          </SelectTrigger>
          <SelectContent className="bg-[#111111] border-[#1c1c1c]">
            {TRIP_CATEGORIES.map(cat => (
              <SelectItem key={cat} value={cat} className="text-zinc-300 focus:bg-zinc-800">
                {cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.trip_category && <p className={err}>Please pick a category from the list.</p>}
      </div>

      {/* ── Dates & Duration ── */}
      <SectionHeader title="Dates & Duration" />

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className={lbl}>Travel Date</Label>
          <DatePicker
            value={watch('travel_date')}
            onChange={val => setValue('travel_date', val, { shouldValidate: true })}
            placeholder="Pick travel date"
          />
          {errors.travel_date && <p className={err}>{errors.travel_date.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label className={lbl}>End Date</Label>
          <DatePicker
            value={watch('end_date')}
            onChange={val => setValue('end_date', val, { shouldValidate: true })}
            placeholder="Pick end date"
          />
          {errors.end_date && <p className={err}>{errors.end_date.message}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className={lbl}>Duration (Days) <span className="text-zinc-600 font-normal">· auto (from city nights)</span></Label>
          <Input
            {...register('duration_days')}
            type="number"
            readOnly
            className={`${f} opacity-50 cursor-not-allowed select-none`}
            placeholder="Auto-calculated"
          />
        </div>
        <div className="space-y-1.5">
          <Label className={lbl}>Duration (Nights) <span className="text-zinc-600 font-normal">· auto (from city nights)</span></Label>
          <Input
            {...register('duration_nights')}
            type="number"
            readOnly
            className={`${f} opacity-50 cursor-not-allowed select-none`}
            placeholder="Auto-calculated"
          />
        </div>
      </div>

      {/* ── Pricing ── */}
      <SectionHeader title="Pricing (EGP)" />

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className={lbl}>Adult Price</Label>
          <Input {...register('price_adult')} type="number" min="0" step="0.01" className={f} placeholder="1200" />
          {errors.price_adult && <p className={err}>{errors.price_adult.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label className={lbl}>Child Price</Label>
          <Input {...register('price_child')} type="number" min="0" step="0.01" className={f} placeholder="800" />
          {errors.price_child && <p className={err}>{errors.price_child.message}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className={lbl}>Deposit</Label>
          <Input {...register('deposit')} type="number" min="0" step="0.01" className={f} placeholder="300" />
          {errors.deposit && <p className={err}>{errors.deposit.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label className={lbl}>Single Rate</Label>
          <Input {...register('single_rate')} type="number" min="0" step="0.01" className={f} placeholder="1450" />
          {errors.single_rate && <p className={err}>{errors.single_rate.message}</p>}
        </div>
      </div>

      {/* ── Featured Image ── */}
      <SectionHeader title="Featured Image" />

      <div className="space-y-1.5">
        <Label className={lbl}>Image <span className="text-zinc-600">(optional)</span></Label>
        <ImageUploadField
          value={watch('featured_image') ?? ''}
          onChange={(url, id) => {
            setValue('featured_image', url)
            setFeaturedImageId(id)
          }}
        />
        {errors.featured_image && <p className={err}>{errors.featured_image.message}</p>}
      </div>

      {/* ── Brochure PDF ── */}
      <SectionHeader title="Brochure PDF" />

      <div className="space-y-1.5">
        <Label className={lbl}>
          PDF <span className="text-zinc-600">(optional — the download button is hidden on the trip page without one)</span>
        </Label>
        <PdfUploadField
          value={watch('brochure_url') ?? ''}
          onChange={url => setValue('brochure_url', url, { shouldDirty: true })}
        />
        {errors.brochure_url && <p className={err}>{errors.brochure_url.message}</p>}
      </div>

      {/* ── Cities ── */}
      <SectionHeader title="Cities" />

      <div className="space-y-1.5">
        <Label className={lbl}>Select Cities</Label>
        <MultiSelect
          options={cities.map(c => ({ id: c.id, label: c.name, sublabel: `${c.country} · ${c.location}`, imageUrl: c.photo }))}
          selected={watch('city_ids')}
          onChange={ids => setValue('city_ids', ids)}
          placeholder="Select cities…"
          emptyMessage="No cities found. Create one in the Cities library."
        />
      </div>

      {cityIds.length > 0 && (
        <div className="space-y-2">
          <Label className={lbl}>Nights per City</Label>
          {cityIds.map(id => {
            const city = cities.find(c => c.id === id)
            return (
              <div key={id} className="flex items-center justify-between gap-3 bg-[#09090b] border border-[#1c1c1c] rounded-md px-3 py-2">
                <span className="text-sm text-zinc-300">{city?.name ?? id}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={cityNights[id] ?? 1}
                    onChange={e => setCityNights(prev => ({ ...prev, [id]: Math.max(0, parseInt(e.target.value) || 0) }))}
                    className="w-20 bg-[#111111] border border-[#1c1c1c] rounded px-2 py-1 text-sm text-zinc-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <span className="text-xs text-zinc-500">nights</span>
                  <button
                    type="button"
                    onClick={() => removeCity(id)}
                    title="Remove city"
                    className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-950/40 cursor-pointer transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ── Hotels ── */}
      <SectionHeader title="Hotels" />

      <div className="space-y-1.5">
        <Label className={lbl}>Select Hotels</Label>
        <MultiSelect
          options={hotels.map(h => ({ id: h.id, label: h.name, sublabel: `${'★'.repeat(h.stars)} · ${h.location}`, imageUrl: h.photo }))}
          selected={watch('hotel_ids')}
          onChange={ids => setValue('hotel_ids', ids)}
          placeholder="Select hotels…"
          emptyMessage="No hotels found. Create one in the Hotels library."
        />
      </div>

      {/* ── Airlines ── */}
      <SectionHeader title="Airlines" />

      <div className="space-y-1.5">
        <Label className={lbl}>Select Airlines</Label>
        <MultiSelect
          options={airlines.map(a => ({
            id: a.id,
            label: a.name,
            sublabel: [formatBaggage(a) || null, a.type ? `(${a.type})` : null].filter(Boolean).join(' · ') || undefined,
            imageUrl: a.photo,
          }))}
          selected={watch('airline_ids')}
          onChange={ids => setValue('airline_ids', ids)}
          placeholder="Select airlines…"
          emptyMessage="No airlines found. Create one in the Airlines library."
        />
      </div>

      {/* ── Excursions ── */}
      <SectionHeader title="Excursions" />

      <div className="space-y-1.5">
        <Label className={lbl}>Select Excursions</Label>
        <MultiSelect
          options={excursions.map(e => ({ id: e.id, label: e.name, sublabel: e.description.slice(0, 80) + (e.description.length > 80 ? '…' : '') }))}
          selected={watch('excursion_ids')}
          onChange={ids => setValue('excursion_ids', ids)}
          placeholder="Select excursions…"
          emptyMessage="No excursions found. Create one in the Excursions library."
        />
      </div>

      {excursionIds.length > 0 && (
        <div className="space-y-2">
          <Label className={lbl}>Included in This Trip?</Label>
          {excursionIds.map(id => {
            const excursion = excursions.find(e => e.id === id)
            const entry = excursionInclusion[id] ?? { status: 'included' as InclusionStatus }
            return (
              <div key={id} className="flex items-center justify-between gap-3 bg-[#09090b] border border-[#1c1c1c] rounded-md px-3 py-2">
                <span className="text-sm text-zinc-300">{excursion?.name ?? id}</span>
                <InclusionSelect
                  status={entry.status}
                  price={entry.price}
                  onStatusChange={status => setExcursionInclusion(prev => ({ ...prev, [id]: { ...prev[id], status } }))}
                  onPriceChange={price => setExcursionInclusion(prev => ({ ...prev, [id]: { ...prev[id], price } }))}
                />
              </div>
            )
          })}
        </div>
      )}

      {/* ── Itinerary ── */}
      <div className="flex items-center justify-between gap-3 pt-4">
        <div className="flex items-center gap-3">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 whitespace-nowrap">Itinerary</p>
          <div className="flex-1 h-px bg-[#1c1c1c]" />
        </div>
        {selectedDays.size > 0 && (
          <button
            type="button"
            onClick={removeSelectedDays}
            className="text-xs font-semibold text-red-400 hover:text-red-300 cursor-pointer whitespace-nowrap"
          >
            Delete {selectedDays.size} selected
          </button>
        )}
      </div>

      {itinerary.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-zinc-500 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={selectedDays.size === itinerary.length}
            onChange={toggleAllDaysSelected}
            className="w-3.5 h-3.5 rounded border-zinc-600 bg-zinc-800 accent-sky-500 cursor-pointer"
          />
          Select all
        </label>
      )}

      <div className="space-y-3">
        {itinerary.map((dayItem, index) => (
          <div
            key={index}
            className={`space-y-2 border rounded-md px-3 py-3 ${
              selectedDays.has(index) ? 'bg-sky-950/20 border-sky-800/60' : 'bg-[#09090b] border-[#1c1c1c]'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={selectedDays.has(index)}
                  onChange={() => toggleDaySelected(index)}
                  className="w-3.5 h-3.5 rounded border-zinc-600 bg-zinc-800 accent-sky-500 cursor-pointer"
                />
                <span className="text-xs font-semibold text-zinc-400 whitespace-nowrap">Day {dayItem.day}</span>
              </div>
              <div className="flex items-center gap-3">
                <InclusionSelect
                  status={dayItem.inclusion}
                  price={dayItem.price}
                  onStatusChange={inclusion => updateDayInclusion(index, inclusion)}
                  onPriceChange={price => updateDayPrice(index, price)}
                />
                <button
                  type="button"
                  onClick={() => removeDay(index)}
                  className="text-xs text-red-400 hover:text-red-300 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            </div>
            <Input
              value={dayItem.title}
              onChange={e => updateDay(index, 'title', e.target.value)}
              className={f}
              placeholder="e.g. Arrival in Hunza & Attabad Lake"
            />
            <Textarea
              value={dayItem.description}
              onChange={e => updateDay(index, 'description', e.target.value)}
              className={f}
              rows={2}
              placeholder="Describe what happens on this day…"
            />
          </div>
        ))}

        <Button
          type="button"
          variant="ghost"
          onClick={addDay}
          className="text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 cursor-pointer border border-dashed border-[#1c1c1c] w-full"
        >
          + Add Day
        </Button>
      </div>

      {/* ── Error / Submit ── */}
      {invalidSubmit && Object.keys(errors).length > 0 && (
        <p className="text-xs text-red-400 bg-red-950/40 border border-red-900/50 rounded-md px-3 py-2">
          Some fields need attention — see the messages in red above.
        </p>
      )}
      {mutation.isError && (
        <p className="text-xs text-red-400 bg-red-950/40 border border-red-900/50 rounded-md px-3 py-2">
          Failed to save trip. Please try again.
        </p>
      )}

      <div className="flex gap-3 pt-4 border-t border-[#1c1c1c]">
        <Button
          type="submit"
          disabled={mutation.isPending}
          className="bg-sky-500 hover:bg-sky-600 text-white cursor-pointer transition-colors duration-150"
        >
          {mutation.isPending ? 'Saving…' : isEditing ? 'Update Trip' : 'Create Trip'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.back()}
          className="text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 cursor-pointer"
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
