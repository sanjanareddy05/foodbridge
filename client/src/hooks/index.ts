import { useState, useEffect, useCallback, useRef } from 'react'
import { api } from '../lib/api'
import type { Listing, Volunteer, ImpactSummary, Notification, SpoilagePrediction, RouteResult } from '../types'

// ─── Generic async data hook ──────────────────────────────────────────────────
function useAsync<T>(fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [data,    setData]    = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState<string | null>(null)

  const fetch = useCallback(async () => {
    setLoading(true); setError(null)
    try   { setData(await fetcher()) }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Error') }
    finally { setLoading(false) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => { fetch() }, [fetch])

  return { data, loading, error, refetch: fetch }
}

// ─── Listings ─────────────────────────────────────────────────────────────────
interface ListingsFilter {
  status?: string; type?: string; sort?: string; page?: number; limit?: number
}

interface ListingsResult {
  listings:   Listing[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

export function useListings(filter: ListingsFilter = {}) {
  const params = new URLSearchParams()
  if (filter.status && filter.status !== 'all') params.set('status', filter.status)
  if (filter.type   && filter.type   !== 'all') params.set('type',   filter.type)
  if (filter.sort)   params.set('sort',  filter.sort)
  if (filter.page)   params.set('page',  String(filter.page))
  if (filter.limit)  params.set('limit', String(filter.limit))
  const qs = params.toString()

  return useAsync<ListingsResult>(
    () => api.get<ListingsResult>(`/listings${qs ? `?${qs}` : ''}`),
    [qs]
  )
}

export function useListing(id: string) {
  return useAsync<Listing>(() => api.get<Listing>(`/listings/${id}`), [id])
}

// ─── Volunteers ───────────────────────────────────────────────────────────────
export function useVolunteers() {
  return useAsync<Volunteer[]>(() => api.get<Volunteer[]>('/volunteers'), [])
}

// ─── Impact ───────────────────────────────────────────────────────────────────
export function useImpact() {
  return useAsync<ImpactSummary>(() => api.get<ImpactSummary>('/impact/summary'), [])
}

// ─── Notifications ────────────────────────────────────────────────────────────
export function useNotifications() {
  const { data, loading, refetch } = useAsync<Notification[]>(
    () => api.get<Notification[]>('/notifications'),
    []
  )

  const markRead = useCallback(async (id: string) => {
    await api.patch(`/notifications/${id}/read`, {})
    refetch()
  }, [refetch])

  const markAllRead = useCallback(async () => {
    await api.post('/notifications/read-all', {})
    refetch()
  }, [refetch])

  return { notifications: data ?? [], loading, markRead, markAllRead, refetch }
}

// ─── AI Spoilage Prediction (client-side with API fallback) ───────────────────
export function useSpoilagePrediction() {
  const [prediction, setPrediction] = useState<SpoilagePrediction | null>(null)
  const [loading,    setLoading]    = useState(false)
  const [error,      setError]      = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const predict = useCallback((input: { foodType: string; storage: string; preparedAt?: string; quantity: number }) => {
    if (!input.foodType || !input.storage) { setPrediction(null); return }
    if (timerRef.current) clearTimeout(timerRef.current)
    setLoading(true); setError(null)

    timerRef.current = setTimeout(async () => {
      try {
        const result = await api.post<SpoilagePrediction>('/ai/predict-spoilage', {
          food_type: input.foodType,
          storage: input.storage,
          prepared_at: input.preparedAt,
          quantity: input.quantity,
        })
        setPrediction(result)
      } catch (err: unknown) {
        setPrediction(null)
        setError(err instanceof Error ? err.message : 'Estimate unavailable')
      } finally {
        setLoading(false)
      }
    }, 200)
  }, [])

  const reset = useCallback(() => { setPrediction(null); setError(null) }, [])
  return { prediction, loading, error, predict, reset }
}

// ─── Route Optimiser ──────────────────────────────────────────────────────────
export function useRouteOptimiser() {
  const [route,      setRoute]      = useState<RouteResult | null>(null)
  const [optimising, setOptimising] = useState(false)

  const optimise = useCallback(async (
    from: { lat: number; lng: number },
    to:   { lat: number; lng: number; name?: string }
  ) => {
    setOptimising(true)
    try {
      const result = await api.post<RouteResult>('/volunteers/optimise-route', { from, to })
      setRoute(result)
    } catch {
      // Preserve a useful, but explicitly non-road, estimate if the API cannot
      // be reached. Do not fabricate turns, traffic, or a road polyline.
      const R    = 6371
      const dLat = (to.lat - from.lat) * Math.PI / 180
      const dLng = (to.lng - from.lng) * Math.PI / 180
      const h    = Math.sin(dLat/2)**2 + Math.cos(from.lat*Math.PI/180)*Math.cos(to.lat*Math.PI/180)*Math.sin(dLng/2)**2
      const dist = R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1-h))
      setRoute({ distanceKm:dist.toFixed(1), etaMinutes:0, fuelSavedL:'0.00', timeSavingPct:0, algorithm:'Geodesic estimate (route API unavailable)', polyline:[from,to], steps:[{instruction:`Direct distance estimate to ${to.name??'pickup'}`,distance:`${dist.toFixed(1)} km`,duration:'Driving ETA unavailable'}] })
    } finally {
      setOptimising(false)
    }
  }, [])

  const reset = useCallback(() => setRoute(null), [])
  return { route, optimising, optimise, reset }
}

// ─── Listing actions ──────────────────────────────────────────────────────────
export function useListingActions() {
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)

  const accept = useCallback(async (listingId: string, volunteerId: string) => {
    setLoading(true); setError(null)
    try   { return await api.post(`/listings/${listingId}/accept`, { volunteerId }) }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Error'); throw err }
    finally { setLoading(false) }
  }, [])

  const verifyQR = useCallback(async (listingId: string, qrCode: string) => {
    setLoading(true); setError(null)
    try   { return await api.post(`/listings/${listingId}/verify-qr`, { qrCode }) }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Error'); throw err }
    finally { setLoading(false) }
  }, [])

  const markDelivered = useCallback(async (listingId: string) => {
    setLoading(true); setError(null)
    try   { return await api.post(`/listings/${listingId}/deliver`, {}) }
    catch (err: unknown) { setError(err instanceof Error ? err.message : 'Error'); throw err }
    finally { setLoading(false) }
  }, [])

  return { loading, error, accept, verifyQR, markDelivered }
}
