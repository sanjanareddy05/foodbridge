import { PoolClient } from 'pg'
import pool, { withTransaction } from './pool'
import * as geospatialAndActiveVolunteerIndexes from './migrations/001_geospatial_and_active_volunteer_indexes'

interface Migration {
  id: string
  up(client: PoolClient): Promise<void>
}

const migrations: Migration[] = [geospatialAndActiveVolunteerIndexes]

async function migrate(): Promise<void> {
  try {
    await withTransaction(async (client) => {
      await client.query(
        'CREATE TABLE IF NOT EXISTS schema_migrations (' +
        'id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())'
      )

      const applied = await client.query<{ id: string }>('SELECT id FROM schema_migrations')
      const appliedIds = new Set(applied.rows.map(row => row.id))

      for (const migration of migrations) {
        if (appliedIds.has(migration.id)) continue
        await migration.up(client)
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [migration.id])
        console.log(`Applied migration ${migration.id}`)
      }
    })
  } finally {
    await pool.end()
  }
}

migrate().catch((error: unknown) => {
  console.error('Migration failed', error)
  process.exitCode = 1
})
