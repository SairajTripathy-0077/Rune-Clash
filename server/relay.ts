// Passes messages between the two players of a room. It never looks inside them: each game checks what it receives.
import { createSocket } from 'node:dgram'
import type { Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'

const ROOM = /^\/duel\/([A-HJ-NP-Z2-9]{5})$/
const MAX_ROOMS = 1000
/** Messages a second. A game sends one per frame. */
const MAX_RATE = 300
/** Seconds. A phone that fell asleep must not hold its room for long. */
const HEARTBEAT = 5

type Player = { socket: WebSocket; sent: number; alive: boolean }

/** Notices from the relay itself start with "!": open, here 0, here 1, left, full. */
export function relay(server: Pick<Server, 'on' | 'address' | 'listenerCount'>): { close(): void } {
  const rooms = new Map<string, Player[]>()
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 })

  server.on('upgrade', (request, socket, head) => {
    const code = ROOM.exec(request.url ?? '')?.[1]
    if (!code) {
      // Vite has its own socket on the same server. Without Vite nobody would ever answer this one.
      if (server.listenerCount('upgrade') === 1) socket.destroy()
      return
    }
    const local = /^(localhost|127\.)/.test(request.headers.host ?? '')
    sockets.handleUpgrade(request, socket, head, (opened) => enter(opened, code, local))
  })

  /** Whoever comes first waits for the other. */
  function enter(socket: WebSocket, code: string, local: boolean): void {
    const room = rooms.get(code) ?? []
    socket.on('error', () => socket.terminate())
    if (room.length > 1 || (!room.length && rooms.size >= MAX_ROOMS)) {
      socket.send('!full')
      return socket.close()
    }
    const player: Player = { socket, sent: 0, alive: true }
    room.push(player)
    rooms.set(code, room)
    socket.on('pong', () => { player.alive = true })
    socket.on('message', (data, binary) => {
      const text = data.toString()
      if (binary || text[0] === '!' || ++player.sent > MAX_RATE) return socket.terminate()
      room.find((p) => p !== player)?.socket.send(text)
    })
    socket.on('close', () => {
      if (rooms.get(code) === room) rooms.delete(code)
      for (const { socket: friend } of room) if (friend.readyState === friend.OPEN) {
        friend.send('!left')
        friend.close()
      }
    })
    if (room.length === 2) room.forEach((p, seat) => p.socket.send(`!here ${seat}`))
    else if (local) homeAddress().then((home) => socket.send(`!open ${home}`))
    else socket.send('!open')
  }

  /** Where others on the same Wi-Fi find this computer, for whoever opened the game as localhost. Empty if they can't. */
  function homeAddress(): Promise<string> {
    const at = server.address()
    return new Promise((found) => {
      if (!at || typeof at === 'string' || !['::', '0.0.0.0'].includes(at.address)) return found('')
      const probe = createSocket('udp4')
      const answer = (host: string) => { probe.close(); found(host) }
      probe.on('error', () => answer(''))
      // Sends nothing: it only asks the system which of its addresses leads outside.
      probe.connect(53, '192.0.2.1', () => answer(`http://${probe.address().address}:${at.port}`))
    })
  }

  let seconds = 0
  const beat = setInterval(() => {
    const check = ++seconds % HEARTBEAT === 0
    for (const player of [...rooms.values()].flat()) {
      player.sent = 0
      if (!check) continue
      if (!player.alive) player.socket.terminate()
      player.alive = false
      player.socket.ping()
    }
  }, 1000)
  beat.unref()
  return {
    close() {
      clearInterval(beat)
      for (const client of sockets.clients) client.terminate()
      sockets.close()
    },
  }
}
