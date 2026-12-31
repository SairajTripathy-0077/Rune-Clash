import { beforeEach, expect, it } from 'vitest'
import { build } from 'vite'

type Built = { output: { type: string; fileName: string; code?: string; source?: string | Uint8Array }[] }

// vite.config.ts sets these for the whole process.
beforeEach(() => { for (const name of ['VITE_PORTAL', 'VITE_TRIAL', 'VITE_GAMEMONETIZE', 'VITE_RELAY']) delete process.env[name] })

// They close the account of a game that brings other ads.
it.each(['crazygames', 'crazygames-ads'])('the build for CrazyGames (%s) has no code of GameMonetize, even with a number set', async (mode) => {
  process.env.VITE_GAMEMONETIZE = 'some-number'
  const { output } = await build({ mode, logLevel: 'silent', build: { write: false } }) as Built
  const code = output.map((file) => file.code ?? '').join('')
  expect(code).toContain('gameplayStart')
  expect(code).not.toMatch(/gamemonetize/i)
}, 60_000)

it('the build for GameMonetize runs from any folder, with its id and without the SDK of others', async () => {
  const { output } = await build({ mode: 'gamemonetize', logLevel: 'silent', build: { write: false } }) as Built
  const page = String(output.find((file) => file.fileName === 'index.html')!.source)
  expect(page).not.toMatch(/(src|href|srcset)="\/|goatcounter|crazygames/)
  const code = output.map((file) => file.code ?? '').join('')
  expect(code).toMatch(/gnxh43x2htbh7xi89rfsqrr0t908xhib/)
  expect(code).toContain('https://runeclash-relay.onrender.com')
}, 60_000)
