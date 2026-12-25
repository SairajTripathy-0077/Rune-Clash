import type { Server } from 'node:http'
import { defineConfig } from 'vite'
import { relay } from './server/relay.ts'

// Render runs the relay apart from the game (render.yaml). Better no new version than one whose online duels can't connect.
if (process.env.RENDER && !process.env.VITE_RELAY) throw new Error('VITE_RELAY is missing. Set it to the address of the relay, such as https://runeclash-relay.onrender.com')

export default defineConfig({
  // Two players must run the same rules: src/friend.ts compares this.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  plugins: [{
    name: 'duel-relay',
    configureServer: ({ httpServer }) => { if (httpServer) relay(httpServer as Server) },
    configurePreviewServer: ({ httpServer }) => { relay(httpServer as Server) },
  }],
})
