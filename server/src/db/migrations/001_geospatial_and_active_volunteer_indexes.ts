import { PoolClient } from 'pg'

export const id = '001_geospatial_and_active_volunteer_indexes'

export async function up(client: PoolClient): Promise<void> {
  await client.query('CREATE EXTENSION IF NOT EXISTS postgis')
  await client.query(
    'CREATE INDEX IF NOT EXISTS idx_listings_pickup_geography ON listings ' +
    'USING GIST ((ST_SetSRID(ST_MakePoint(pickup_lng, pickup_lat), 4326)::geography))'
  )
  await client.query(
    'CREATE INDEX IF NOT EXISTS idx_volunteer_location_geography ON volunteer_profiles ' +
    'USING GIST ((ST_SetSRID(ST_MakePoint(last_location_lng, last_location_lat), 4326)::geography)) ' +
    'WHERE last_location_lat IS NOT NULL AND last_location_lng IS NOT NULL'
  )
  await client.query(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_pickups_one_active_volunteer ON pickups(volunteer_id) ' +
    "WHERE delivered_at IS NULL AND current_step <> 'delivered'"
  )
}
