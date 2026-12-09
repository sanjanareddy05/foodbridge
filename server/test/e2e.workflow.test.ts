import test from 'node:test'
import assert from 'node:assert/strict'

const baseUrl = process.env.E2E_BASE_URL

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
  })
  const body = await response.json() as { success: boolean; data: any; message?: string }
  assert.equal(response.ok, true, body.message ?? `Request failed: ${path}`)
  assert.equal(body.success, true, body.message ?? `API response failed: ${path}`)
  return body.data
}

test('restaurant-to-NGO pickup workflow completes with a one-time QR code', { skip: !baseUrl }, async () => {
  const suffix = Date.now().toString(36)
  const restaurant = await request('/api/auth/register', { method: 'POST', body: JSON.stringify({
    name: 'E2E Restaurant', email: `restaurant-${suffix}@example.test`, password: 'correct-horse-battery-staple', role: 'restaurant',
  }) })
  const ngo = await request('/api/auth/register', { method: 'POST', body: JSON.stringify({
    name: 'E2E NGO', email: `ngo-${suffix}@example.test`, password: 'correct-horse-battery-staple', role: 'ngo',
  }) })
  const volunteer = await request('/api/auth/register', { method: 'POST', body: JSON.stringify({
    name: 'E2E Volunteer', email: `volunteer-${suffix}@example.test`, password: 'correct-horse-battery-staple', role: 'volunteer', vehicle: 'bicycle',
  }) })

  const volunteerHeaders = { authorization: `Bearer ${volunteer.accessToken}` }
  await request('/api/volunteers/location', { method: 'PUT', headers: volunteerHeaders, body: JSON.stringify({ lat: 23.2599, lng: 77.4126 }) })

  const deadline = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  const listing = await request('/api/listings', { method: 'POST', headers: { authorization: `Bearer ${restaurant.accessToken}` }, body: JSON.stringify({
    name: 'E2E cooked meal', food_type: 'cooked_meals', quantity: 10, unit: 'kg', storage: 'refrigerated',
    prepared_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(), pickup_deadline: deadline,
    pickup_lat: 23.2599, pickup_lng: 77.4126, pickup_address: 'E2E pickup address',
  }) })

  const match = await request('/api/match', { method: 'POST', headers: { authorization: `Bearer ${ngo.accessToken}` }, body: JSON.stringify({ listingId: listing.id }) })
  const suggested = match.suggestions.find((item: { userId: string }) => item.userId === volunteer.user.id)
  assert.ok(suggested, 'the available volunteer should be matchable')

  const accepted = await request(`/api/listings/${listing.id}/accept`, { method: 'POST', headers: { authorization: `Bearer ${ngo.accessToken}` }, body: JSON.stringify({ volunteerId: suggested.volunteerId }) })
  assert.match(accepted.pickupCode, /^FB-/)

  const listingPage = await request('/api/listings?status=all')
  const activeListing = listingPage.listings.find((item: { id: string }) => item.id === listing.id)
  assert.equal(activeListing?.volunteer_user_id, volunteer.user.id)

  await request(`/api/listings/${listing.id}/verify-qr`, { method: 'POST', headers: volunteerHeaders, body: JSON.stringify({ qrCode: accepted.pickupCode }) })
  await request(`/api/listings/${listing.id}/deliver`, { method: 'POST', headers: volunteerHeaders, body: '{}' })

  const completed = await request(`/api/listings/${listing.id}`)
  assert.equal(completed.status, 'delivered')
  assert.ok(completed.qr_verified_at)
})
