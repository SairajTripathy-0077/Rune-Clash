import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { defineConfig } from 'vite'
import { app } from './server/app.ts'
import { rulesHash } from './server/build.ts'
import { openLocal } from './server/db.ts'

/** The whole server next to the game, with a database of its own that lives in node_modules. The admin page's key is "admin". */
function arena(server: Server): (request: IncomingMessage, response: ServerResponse, next: () => void) => void {
  const { handle, listen } = app(openLocal('node_modules/.arena'), { adminKey: 'admin' })
  listen(server)
  return handle
}

export default defineConfig(({ mode }) => {
  // Two versions for CrazyGames: `crazygames` for their trial, which has no ads, and `crazygames-ads` for after it.
  const crazy = mode.startsWith('crazygames')
  if (crazy) process.env.VITE_PORTAL = 'crazygames'
  if (mode === 'crazygames') process.env.VITE_TRIAL = '1'
  // The version GameMonetize hosts and passes on, with the game's id there. It is not a secret.
  const monetize = mode === 'gamemonetize'
  if (monetize) process.env.VITE_GAMEMONETIZE = 'gnxh43x2htbh7xi89rfsqrr0t908xhib'
  const guest = crazy || monetize
  // A static site can't run the relay itself. render.yaml passes on where it is; without that, this is where it should be.
  if (guest || process.env.RENDER_SERVICE_TYPE === 'static') process.env.VITE_RELAY ||= 'https://runeclash-relay.onrender.com'

  return {
    // A database takes seconds to start on a busy computer.
    test: { testTimeout: 30_000, hookTimeout: 30_000 },
    // Other sites serve the game from a folder of its own.
    base: guest ? './' : '/',
    build: { outDir: crazy ? 'dist-crazygames' : monetize ? 'dist-gamemonetize' : 'dist', rollupOptions: { input: guest ? ['index.html'] : ['index.html', 'admin/index.html'] } },
    // Two players must run the same rules: src/friend.ts compares this.
    define: { __BUILD__: JSON.stringify(rulesHash()) },
    plugins: [{
      name: 'arena',
      configureServer: ({ httpServer, middlewares }) => { if (httpServer) middlewares.use(arena(httpServer as Server)) },
      configurePreviewServer: ({ httpServer, middlewares }) => { middlewares.use(arena(httpServer as Server)) },
    }, guest && {
      name: 'guest-page',
      // Without our visitor counter. The SDK of CrazyGames has to be there from the start; src/portal.ts loads the other one.
      transformIndexHtml: (html) => ({
        html: html.replace(/<script data-goatcounter.*<\/script>\r?\n/, ''),
        tags: crazy ? [{ tag: 'script', attrs: { src: 'https://sdk.crazygames.com/crazygames-sdk-v3.js' }, injectTo: 'head' }] : [],
      }),
    }],
  }
})
