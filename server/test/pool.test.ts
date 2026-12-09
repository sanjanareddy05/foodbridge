import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolClient } from 'pg'
import pool, { withSerializableTransaction } from '../src/db/pool'

type MockClient = {
  queries: string[]
  releasedWith: unknown[]
  query: (text: string) => Promise<unknown>
  release: (error?: Error) => void
}

function createClient(): MockClient {
  const client: MockClient = {
    queries: [],
    releasedWith: [],
    async query(text: string) {
      client.queries.push(text)
      return { rows: [] }
    },
    release(error?: Error) {
      client.releasedWith.push(error)
    },
  }
  return client
}

function setConnect(clients: MockClient[]) {
  let index = 0
  const poolWithConnect = pool as unknown as { connect: () => Promise<PoolClient> }
  poolWithConnect.connect = async () => clients[index++] as unknown as PoolClient
}

test('commits and releases a client after a successful serializable transaction', async () => {
  const client = createClient()
  setConnect([client])

  const result = await withSerializableTransaction(async () => 'accepted')

  assert.equal(result, 'accepted')
  assert.deepEqual(client.queries, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'COMMIT'])
  assert.deepEqual(client.releasedWith, [undefined])
})

test('rolls back, releases, and propagates a non-retryable error', async () => {
  const client = createClient()
  setConnect([client])
  const failure = new Error('listing is no longer available')

  await assert.rejects(
    withSerializableTransaction(async () => { throw failure }),
    error => error === failure,
  )

  assert.deepEqual(client.queries, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'ROLLBACK'])
  assert.deepEqual(client.releasedWith, [undefined])
})

test('releases the failed attempt before retrying a serialization failure', async () => {
  const first = createClient()
  const second = createClient()
  setConnect([first, second])
  const conflict = Object.assign(new Error('serialization failure'), { code: '40001' })
  let calls = 0

  const result = await withSerializableTransaction(async () => {
    calls++
    if (calls === 1) throw conflict
    return 'accepted on retry'
  })

  assert.equal(result, 'accepted on retry')
  assert.deepEqual(first.queries, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'ROLLBACK'])
  assert.deepEqual(first.releasedWith, [undefined])
  assert.deepEqual(second.queries, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'COMMIT'])
  assert.deepEqual(second.releasedWith, [undefined])
})

test('releases every client when serialization retries are exhausted', async () => {
  const clients = [createClient(), createClient(), createClient()]
  setConnect(clients)
  const conflict = Object.assign(new Error('serialization failure'), { code: '40001' })

  await assert.rejects(withSerializableTransaction(async () => { throw conflict }), error => error === conflict)

  for (const client of clients) {
    assert.deepEqual(client.queries, ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'ROLLBACK'])
    assert.deepEqual(client.releasedWith, [undefined])
  }
})
