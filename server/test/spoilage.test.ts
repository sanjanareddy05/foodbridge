import test from 'node:test'
import assert from 'node:assert/strict'
import { SpoilageService } from '../src/services/spoilage'

test('elapsed time increases a room-temperature cooked-meal estimate', async () => {
  const fresh = await SpoilageService.predict({
    foodType: 'cooked_meals', storage: 'room_temperature', quantity: 20,
  })
  const older = await SpoilageService.predict({
    foodType: 'cooked_meals', storage: 'room_temperature', quantity: 20,
    preparedAt: new Date(Date.now() - 3 * 3_600_000),
  })

  assert.ok(older.risk > fresh.risk)
  assert.equal(older.features.timeDecay, 21)
})

test('cold storage produces a lower estimate than room temperature for the same dairy food', async () => {
  const preparedAt = new Date(Date.now() - 2 * 3_600_000)
  const room = await SpoilageService.predict({ foodType: 'dairy', storage: 'room_temperature', quantity: 10, preparedAt })
  const refrigerated = await SpoilageService.predict({ foodType: 'dairy', storage: 'refrigerated', quantity: 10, preparedAt })

  assert.ok(room.risk > refrigerated.risk)
  assert.equal(room.method, 'rule-based')
})

test('missing preparation time reduces data completeness and discloses the limitation', async () => {
  const result = await SpoilageService.predict({
    foodType: 'bakery', storage: 'room_temperature', quantity: 10,
  })

  assert.equal(result.confidence, 0.55)
  assert.equal(result.features.batchFactor, 0)
  assert.match(result.assumptions[2], /not supplied/)
})
