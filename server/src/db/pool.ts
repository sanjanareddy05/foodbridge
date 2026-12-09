import { Pool, PoolClient, QueryResultRow } from 'pg'
import logger from '../utils/logger'

// ─── Connection Pool ──────────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  min:              Number(process.env.DB_POOL_MIN) || 2,
  max:              Number(process.env.DB_POOL_MAX) || 10,
  idleTimeoutMillis:    30_000,
  connectionTimeoutMillis: 5_000,
  // Verify database certificates by default. Set this to false only when a
  // managed provider explicitly documents a self-signed/internal certificate.
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' }
    : false,
})

pool.on('error', (err) => {
  logger.error('Unexpected DB pool error', { error: err.message })
})

pool.on('connect', () => {
  logger.debug('New DB client connected')
})

// ─── Query helper with logging ────────────────────────────────────────────────
export async function query<T extends QueryResultRow = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const start = Date.now()
  try {
    const res = await pool.query<T>(text, params)
    const duration = Date.now() - start
    logger.debug('Query executed', { text: text.slice(0, 80), duration, rows: res.rowCount })
    return res.rows
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown DB error'
    logger.error('Query failed', { text: text.slice(0, 80), error: message })
    throw err
  }
}

export async function queryOne<T extends QueryResultRow = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(text, params)
  return rows[0] ?? null
}

// ─── Transaction helper ───────────────────────────────────────────────────────
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect()
  let released = false
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    try {
      await client.query('ROLLBACK')
    } catch (rollbackErr: unknown) {
      // A client which cannot roll back cannot safely return to the pool.
      const releaseError = rollbackErr instanceof Error ? rollbackErr : new Error('Database rollback failed')
      client.release(releaseError)
      released = true
      throw err
    }
    throw err
  } finally {
    if (!released) client.release()
  }
}

// ─── SERIALIZABLE transaction (prevents double-booking) ──────────────────────
export async function withSerializableTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const maxAttempts = 3

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const client = await pool.connect()
    let began = false
    let releaseError: Error | undefined

    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE')
      began = true
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (err: unknown) {
      if (began) {
        try {
          await client.query('ROLLBACK')
        } catch (rollbackErr: unknown) {
          // Do not return a client whose transaction state could not be reset.
          releaseError = rollbackErr instanceof Error ? rollbackErr : new Error('Database rollback failed')
          logger.error('Serializable transaction rollback failed', { error: releaseError.message })
        }
      }

      const pgErr = err as { code?: string }
      if (pgErr.code !== '40001' || attempt === maxAttempts) {
        throw err
      }

      logger.warn(`Serialization conflict, retrying (${maxAttempts - attempt} left)`)
    } finally {
      client.release(releaseError)
    }

    // The client has been released before yielding to avoid holding a pool slot
    // between retries.
    await new Promise<void>(resolve => setTimeout(resolve, attempt * 25))
  }

  // The loop either returns a committed result or throws the original error.
  throw new Error('Unreachable transaction state')
}

export const db = { query, queryOne, withTransaction, withSerializableTransaction }
export default pool
