import type { Server } from 'node:http'
import { defineConfig } from 'vite'
import { relay } from './server/relay.ts'

export default defineConfig({
  // Two players must run the same rules: src/friend.ts compares this.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  plugins: [{
    name: 'duel-relay',
    configureServer: ({ httpServer }) => { if (httpServer) relay(httpServer as Server) },
    configurePreviewServer: ({ httpServer }) => { relay(httpServer as Server) },
  }],
})
