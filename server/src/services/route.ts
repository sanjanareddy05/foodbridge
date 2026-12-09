import logger from '../utils/logger'

interface LatLng { lat: number; lng: number; name?: string }
interface RouteStep { instruction: string; distance: string; duration: string }

interface RouteResult {
  distanceKm: string
  etaMinutes: number
  fuelSavedL: string
  timeSavingPct: number
  algorithm: string
  polyline: LatLng[]
  steps: RouteStep[]
}

export class RouteService {
  static async optimise(from: LatLng, to: LatLng): Promise<RouteResult> {
    if (!RouteService.hasGoogleMapsKey()) return RouteService.geodesicEstimate(from, to)

    try {
      return await RouteService.callGoogleMaps(from, to)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      logger.warn('Google Maps route request failed; returning a geodesic estimate', { error: message })
      return RouteService.geodesicEstimate(from, to)
    }
  }

  private static hasGoogleMapsKey(): boolean {
    const key = process.env.GOOGLE_MAPS_API_KEY
    return Boolean(key && !key.includes('your_google_maps_api_key'))
  }

  private static haversine(a: LatLng, b: LatLng): number {
    const radiusKm = 6371
    const dLat = (b.lat - a.lat) * Math.PI / 180
    const dLng = (b.lng - a.lng) * Math.PI / 180
    const h = Math.sin(dLat / 2) ** 2
      + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2
    return radiusKm * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  }

  private static geodesicEstimate(from: LatLng, to: LatLng): RouteResult {
    const distanceKm = RouteService.haversine(from, to)
    return {
      distanceKm: distanceKm.toFixed(1),
      etaMinutes: 0,
      fuelSavedL: '0.00',
      timeSavingPct: 0,
      algorithm: 'Geodesic estimate (routing provider unavailable)',
      polyline: [from, to],
      steps: [{
        instruction: `Direct distance estimate to ${to.name ?? 'destination'}`,
        distance: `${distanceKm.toFixed(1)} km`,
        duration: 'Driving ETA unavailable',
      }],
    }
  }

  private static decodePolyline(encoded: string): LatLng[] {
    const points: LatLng[] = []
    let index = 0
    let lat = 0
    let lng = 0

    while (index < encoded.length) {
      let result = 0
      let shift = 0
      let byte: number
      do {
        byte = encoded.charCodeAt(index++) - 63
        result |= (byte & 0x1f) << shift
        shift += 5
      } while (byte >= 0x20)
      lat += result & 1 ? ~(result >> 1) : result >> 1

      result = 0
      shift = 0
      do {
        byte = encoded.charCodeAt(index++) - 63
        result |= (byte & 0x1f) << shift
        shift += 5
      } while (byte >= 0x20)
      lng += result & 1 ? ~(result >> 1) : result >> 1
      points.push({ lat: lat / 1e5, lng: lng / 1e5 })
    }

    return points
  }

  private static async callGoogleMaps(from: LatLng, to: LatLng): Promise<RouteResult> {
    const url = new URL(process.env.GOOGLE_MAPS_DIRECTIONS_URL || 'https://maps.googleapis.com/maps/api/directions/json')
    url.searchParams.set('origin', `${from.lat},${from.lng}`)
    url.searchParams.set('destination', `${to.lat},${to.lng}`)
    url.searchParams.set('mode', 'driving')
    url.searchParams.set('key', process.env.GOOGLE_MAPS_API_KEY!)

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`Maps API ${res.status}`)

    const data = await res.json() as {
      status?: string
      error_message?: string
      routes?: Array<{
        legs: Array<{
          distance: { text: string; value: number }
          duration: { text: string; value: number }
          steps: Array<{ html_instructions: string; distance: { text: string }; duration: { text: string } }>
        }>
        overview_polyline: { points: string }
      }>
    }
    if (data.status && data.status !== 'OK') throw new Error(data.error_message || `Maps API status ${data.status}`)

    const route = data.routes?.[0]
    const leg = route?.legs?.[0]
    if (!route || !leg) throw new Error('No route returned')

    return {
      distanceKm: (leg.distance.value / 1000).toFixed(1),
      etaMinutes: Math.round(leg.duration.value / 60),
      fuelSavedL: ((leg.distance.value / 1000) * 0.08).toFixed(2),
      timeSavingPct: 0,
      algorithm: 'Google Maps Directions',
      polyline: RouteService.decodePolyline(route.overview_polyline.points),
      steps: leg.steps.map(step => ({
        instruction: step.html_instructions.replace(/<[^>]*>/g, ''),
        distance: step.distance.text,
        duration: step.duration.text,
      })),
    }
  }
}
