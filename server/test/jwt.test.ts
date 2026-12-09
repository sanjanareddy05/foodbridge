import test from 'node:test'
import assert from 'node:assert/strict'
import { generateRefreshToken, hashRefreshToken } from '../src/utils/jwt'

test('refresh tokens are high-entropy values and only their digest is suitable for storage', () => {
  const token = generateRefreshToken()
  const digest = hashRefreshToken(token)

  assert.match(token, /^[a-f0-9]{128}$/)
  assert.notEqual(digest, token)
  assert.equal(hashRefreshToken(token), digest)
})
