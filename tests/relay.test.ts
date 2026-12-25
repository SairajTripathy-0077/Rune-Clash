import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { WebSocket } from 'ws'
import { relay } from '../server/relay.ts'

const server = createServer()
let line: ReturnType<typeof relay>
beforeAll(async () => {
  line = relay(server)
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up))
})
afterAll(() => {
  line.close()
  server.close()
})

function dial(path: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/duel/${path}`)
  const got: string[] = []
  const hear: (() => void)[] = []
  let closed = false
  socket.on('message', (data) => { got.push(String(data)); hear.splice(0).forEach((f) => f()) })
  socket.on('close', () => { closed = true; hear.splice(0).forEach((f) => f()) })
  socket.on('error', () => {})
  const until = async (done: () => boolean) => { while (!done()) await new Promise<void>((r) => hear.push(r)) }
  return { socket, got, heard: (text: string) => until(() => got.some((g) => g.startsWith(text))), ended: () => until(() => closed) }
}

test('two players meet, talk, and hear when the other leaves', async () => {
  const first = dial('ABCDE')
  await first.heard('!open')
  const second = dial('ABCDE')
  await Promise.all([first.heard('!here 0'), second.heard('!here 1')])
  first.socket.send('{"ping":1}')
  await second.heard('{"ping":1}')
  second.socket.send('[1,2]')
  await first.heard('[1,2]')
  const third = dial('ABCDE')
  await third.heard('!full')
  await third.ended()
  second.socket.close()
  await first.heard('!left')
  await first.ended()
  await dial('ABCDE').heard('!open') // the code can be used again
})

test('wrong codes, forged notices and floods are cut off', async () => {
  const host = dial('FGHJK')
  await host.heard('!open')
  const guest = dial('FGHJK')
  await guest.heard('!here')
  guest.socket.send('!here 0')
  await guest.ended()
  expect(host.got.filter((g) => g.startsWith('!here'))).toEqual(['!here 0'])

  const loud = dial('LMNPQ')
  await loud.heard('!open')
  for (let i = 0; i < 400; i++) loud.socket.send('x')
  await loud.ended()

  let refused = false
  server.once('upgrade', (_, socket) => { refused = true; socket.destroy() }) // what the relay leaves alone
  await dial('abc').ended()
  expect(refused).toBe(true)
  await dial('abc').ended() // and with nobody else there to answer, it hangs up itself
})
