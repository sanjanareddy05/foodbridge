import assert from 'node:assert/strict'
import test from 'node:test'
import { generateQRCode, hashQRCode, verifyQRCode } from '../src/utils/jwt'

test('generates opaque, high-entropy pickup codes that fit the database column', () => {
  const first = generateQRCode()
  const second = generateQRCode()

  assert.match(first, /^FB-[A-Za-z0-9_-]{43}$/)
  assert.notEqual(first, second)
  assert.ok(first.length <= 50)
})

test('only accepts the exact stored pickup code', () => {
  const code = generateQRCode()
  const hash = hashQRCode(code)

  assert.notEqual(hash, code)
  assert.equal(verifyQRCode(code, hash), true)
  assert.equal(verifyQRCode(`${code}x`, hash), false)
  assert.equal(verifyQRCode(code, null), false)
})
