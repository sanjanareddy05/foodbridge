import jwt from 'jsonwebtoken'
import crypto from 'crypto'

export interface JWTPayload {
  userId:  string
  role:    string
  email:   string
  orgId?:  string
}

// ─── Access Token (short-lived) ───────────────────────────────────────────────
export function signAccessToken(payload: JWTPayload): string {
  return jwt.sign(payload, process.env.JWT_SECRET!, {
    expiresIn: (process.env.JWT_EXPIRES_IN || '15m') as jwt.SignOptions['expiresIn'],
    issuer:    'foodbridge-api',
    audience:  'foodbridge-client',
  })
}

export function verifyAccessToken(token: string): JWTPayload {
  return jwt.verify(token, process.env.JWT_SECRET!, {
    issuer:   'foodbridge-api',
    audience: 'foodbridge-client',
  }) as JWTPayload
}

// ─── Refresh Token (long-lived, opaque) ──────────────────────────────────────
export function generateRefreshToken(): string {
  return crypto.randomBytes(64).toString('hex')
}

/** Store only a digest so a database disclosure cannot be used as a session. */
export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('base64url')
}

// ─── QR Code generation ───────────────────────────────────────────────────────
export function generateQRCode(): string {
  // A pickup code is an opaque, one-time secret. It must not disclose listing
  // metadata or be reproducible from an identifier and timestamp.
  return `FB-${crypto.randomBytes(32).toString('base64url')}`
}

export function hashQRCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('base64url')
}

export function verifyQRCode(code: string, expectedCodeHash: string | null): boolean {
  if (!expectedCodeHash) return false
  const supplied = Buffer.from(hashQRCode(code))
  const expected = Buffer.from(expectedCodeHash)
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected)
}
