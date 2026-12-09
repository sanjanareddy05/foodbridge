import assert from 'node:assert/strict'
import test from 'node:test'
import { RouteService } from '../src/services/route'

test('returns a truthful geodesic estimate when no routing provider is configured', async () => {
  const originalKey = process.env.GOOGLE_MAPS_API_KEY
  delete process.env.GOOGLE_MAPS_API_KEY

  try {
    const route = await RouteService.optimise(
      { lat: 23.2599, lng: 77.4126 },
      { lat: 23.2720, lng: 77.4320, name: 'Pickup' },
    )

    assert.match(route.algorithm, /^Geodesic estimate/)
    assert.equal(route.etaMinutes, 0)
    assert.equal(route.timeSavingPct, 0)
    assert.equal(route.polyline.length, 2)
    assert.match(route.steps[0].duration, /unavailable/)
  } finally {
    if (originalKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY
    else process.env.GOOGLE_MAPS_API_KEY = originalKey
  }
})
