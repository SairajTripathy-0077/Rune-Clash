// The relay by itself, for a host that keeps it apart from the game: see render.yaml. Vite runs it as well: see vite.config.ts.
import { createServer } from 'node:http'
import { relay } from './relay.ts'

const server = createServer((_, response) => { response.end('Runeclash') })
relay(server)
server.listen(Number(process.env.PORT ?? 8787))
