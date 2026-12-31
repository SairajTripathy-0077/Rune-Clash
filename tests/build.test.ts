import { expect, it } from 'vitest'
import { build } from 'vite'

// They close the account of a game that brings other ads.
it.each(['crazygames', 'crazygames-ads'])('the build for CrazyGames (%s) has no code of GameMonetize, even with a number set', async (mode) => {
  process.env.VITE_GAMEMONETIZE = 'some-number'
  const { output } = await build({ mode, logLevel: 'silent', build: { write: false } }) as { output: { type: string; code?: string }[] }
  const code = output.map((file) => file.code ?? '').join('')
  expect(code).toContain('gameplayStart')
  expect(code).not.toMatch(/gamemonetize/i)
}, 60_000)
