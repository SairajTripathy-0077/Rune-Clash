import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, expect, test, vi } from 'vitest'
import { WebSocket } from 'ws'
import { relay } from '../server/relay.ts'
import { callFriend } from '../src/friend.ts'

// Node's own WebSocket doesn't say when a call was refused. Browsers do, and so does this one.
vi.stubGlobal('WebSocket', class extends WebSocket {
  constructor(url: string) {
    super(url)
    this.on('error', () => {})
  }
})

let port = 0
let awake: { server: Server; line: ReturnType<typeof relay> } | null = null
async function wake(): Promise<void> {
  const server = createServer()
  awake = { server, line: relay(server) }
  await new Promise<void>((up) => server.listen(port, '127.0.0.1', up))
  port = (server.address() as AddressInfo).port
}
async function sleep(): Promise<void> {
  const { server, line } = awake!
  line.close()
  await new Promise((down) => server.close(down))
}
afterAll(sleep)

test('friends who call while the relay sleeps find each other once it wakes', async () => {
  await wake()
  await sleep()
  vi.stubGlobal('location', { origin: `http://127.0.0.1:${port}` })

  const host = callFriend('ABCDE', ['fireball'])
  const seen: (string | null)[] = []
  host.changed = () => seen.push(host.status)
  await vi.waitFor(() => expect(seen).toContain(null), 5000) // refused, and it knows
  expect(host.over.aborted).toBe(false)

  await wake()
  await vi.waitFor(() => expect(host.status).toBe('Waiting for your friend…'), 5000)

  // Nobody came for so long that it fell asleep again.
  await sleep()
  await vi.waitFor(() => expect(host.status).toBe(null), 5000)
  const guest = callFriend('ABCDE', ['ember'])
  await wake()
  await vi.waitFor(() => expect([host.theirs?.book, guest.theirs?.book]).toEqual([['ember'], ['fireball']]), 8000)

  // A relay that restarts is not a friend who leaves.
  await sleep()
  await vi.waitFor(() => expect(host.over.reason).toMatch(/connection/), 5000)
}, 20000)

test('a friend who leaves is told apart from a broken line', async () => {
  await wake()
  const [host, guest] = [callFriend('FGHJK', ['fireball']), callFriend('FGHJK', ['ember'])]
  await vi.waitFor(() => expect(host.theirs && guest.theirs).toBeTruthy(), 5000)
  guest.hangUp()
  await vi.waitFor(() => expect(host.over.reason).toBe('Your friend has left.'), 5000)
})
