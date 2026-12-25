import type { Server } from 'node:http'
import { defineConfig } from 'vite'
import { relay } from './server/relay.ts'

// A static site on Render can't run the relay itself. render.yaml passes on where it is; without that, this is where it should be.
if (process.env.RENDER_SERVICE_TYPE === 'static') process.env.VITE_RELAY ||= 'https://runeclash-relay.onrender.com'

export default defineConfig({
  // Two players must run the same rules: src/friend.ts compares this.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  plugins: [{
    name: 'duel-relay',
    configureServer: ({ httpServer }) => { if (httpServer) relay(httpServer as Server) },
    configurePreviewServer: ({ httpServer }) => { relay(httpServer as Server) },
  }],
})
