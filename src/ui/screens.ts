import './screens.css'
import type { Difficulty } from '../rules/ai.ts'
import { GLYPHS } from '../rules/rune.ts'
import { SPELLS, type Element as Elem, type Spell, type SpellType } from '../rules/spells.ts'
import type { Screens, Settings } from '../types.ts'
import { ready } from './hud.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, TYPE_ICON } from './icons.ts'

const RIVALS: [Difficulty, string, string][] = [
  ['apprentice', 'Apprentice', 'Forgiving. Learn the runes.'],
  ['adept', 'Adept', 'A fair fight.'],
  ['archmage', 'Archmage', 'Reads you like a book.'],
]

// ---- drawings ----

const icon = (path: string) => `<svg class="rc-icon" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`
const cap = (word: string) => word[0].toUpperCase() + word.slice(1)

/** A hexagonal element stone, the same one the health plaques carry. Drawn around 0,0 and 64 wide. */
const gem = (e: Elem, spent = false) => `
  <g transform="translate(-32 -32)" stroke-linejoin="round">
    <path d="M32 3L58 17V47L32 61L6 47V17Z" fill="${spent ? '#423d4e' : '#171030'}" stroke="#0c0820" stroke-width="6"/>
    <path d="M32 10L52 21V43L32 54L12 43V21Z" fill="none" stroke="${spent ? '#1b1724' : ELEMENT_COLOR[e]}" stroke-width="5"/>
    <path d="${ELEMENT_ICON[e]}" fill-rule="evenodd" transform="translate(14.7 14.7) scale(.54)" fill="${spent ? '#8c8798' : ELEMENT_COLOR[e]}"/>
    ${spent ? '<path d="M41 5L29 24L39 33L24 45L29 60M29 24L13 27" fill="none" stroke="#f2e6cf" stroke-width="4"/>' : ''}
  </g>`
const gems = (weave: Elem[]) =>
  `<svg class="rc-gems" viewBox="0 0 ${weave.length * 64} 64" style="--n:${weave.length}" role="img" aria-label="${weave.map(cap).join(' and ')}">${weave
    .map((e, i) => `<g transform="translate(${32 + i * 64} 32)">${gem(e)}</g>`)
    .join('')}</svg>`

/** How hard a rival is, as one, two or three set stones. */
const seal = (rank: number) => `
  <svg class="rc-seal" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="28" fill="#e8b04a" stroke="#0c0820" stroke-width="5"/>
    <circle cx="32" cy="32" r="20.5" fill="#160d2b" stroke="#0c0820" stroke-width="3"/>
    ${[[[32, 32]], [[24, 32], [40, 32]], [[32, 24], [23, 38], [41, 38]]][rank]
      .map(([x, y]) => `<path d="M${x} ${y - 9}L${x + 7} ${y}L${x} ${y + 9}L${x - 7} ${y}Z" fill="#ff7a2e"/><path d="M${x} ${y - 9}L${x + 7} ${y}H${x - 7}Z" fill="#ffd773"/>`)
      .join('')}
  </svg>`

const rune = (e: Elem) => `M${GLYPHS[e].map((p) => `${p.x} ${p.y}`).join('L')}`

// Lettered with a broad nib, like the runes. The e is the air rune and the a is the earth rune, stroke for stroke.
const LOGO = `
<svg viewBox="-6 0 482 390" role="img" aria-label="Runeclash">
  <defs>
    <linearGradient id="rc-face" gradientUnits="userSpaceOnUse" x2="0" y2="390"><stop offset="0%" stop-color="#fff4dc"/><stop offset="19%" stop-color="#fff4dc"/><stop offset="19%" stop-color="#f2e6cf"/><stop offset="34.9%" stop-color="#f2e6cf"/><stop offset="34.9%" stop-color="#d9b98a"/><stop offset="50.3%" stop-color="#d9b98a"/><stop offset="50.3%" stop-color="#fff4dc"/><stop offset="61.5%" stop-color="#fff4dc"/><stop offset="61.5%" stop-color="#f2e6cf"/><stop offset="77.4%" stop-color="#f2e6cf"/><stop offset="77.4%" stop-color="#d9b98a"/><stop offset="100%" stop-color="#d9b98a"/></linearGradient>
    <g id="rc-letters"><path id="rc-nib" stroke="none" d="M32.2 33.2L55.8 14.8L33.8 38.8L10.2 57.2ZM32.2 33.2L55.8 14.8L55.8 156.8L32.2 175.2ZM32.2 175.2L55.8 156.8L71.8 172.8L48.2 191.2ZM32.2 51.2L55.8 32.8L81.8 12.8L58.2 31.2ZM58.2 31.2L81.8 12.8L115.8 36.8L92.2 55.2ZM92.2 55.2L115.8 36.8L115.8 68.8L92.2 87.2ZM68.2 105.2L91.8 86.8L115.8 68.8L92.2 87.2ZM34.2 105.2L57.8 86.8L91.8 86.8L68.2 105.2ZM62.2 105.2L85.8 86.8L123.8 164.8L100.2 183.2ZM100.2 183.2L123.8 164.8L153.8 150.8L130.2 169.2ZM146.2 95.2L169.8 76.8L157.8 86.8L134.2 105.2ZM146.2 95.2L169.8 76.8L169.8 152.8L146.2 171.2ZM146.2 171.2L169.8 152.8L187.8 170.8L164.2 189.2ZM190.2 167.2L213.8 148.8L187.8 170.8L164.2 189.2ZM190.2 95.2L213.8 76.8L213.8 156.8L190.2 175.2ZM190.2 175.2L213.8 156.8L227.8 170.8L204.2 189.2ZM238.2 95.2L261.8 76.8L249.8 86.8L226.2 105.2ZM238.2 95.2L261.8 76.8L261.8 170.8L238.2 189.2ZM266.2 95.2L289.8 76.8L261.8 100.8L238.2 119.2ZM266.2 95.2L289.8 76.8L307.8 92.8L284.2 111.2ZM284.2 111.2L307.8 92.8L307.8 156.8L284.2 175.2ZM284.2 175.2L307.8 156.8L321.8 170.8L298.2 189.2ZM412.2 160.4L435.8 142L432.3 146L408.6 164.5ZM408.6 164.5L432.3 146L427.2 151.9L403.6 170.3ZM403.6 170.3L427.2 151.9L421.3 158L397.7 176.4ZM391.5 181.2L415.1 162.8L421.3 158L397.7 176.4ZM384.9 184.6L408.5 166.1L415.1 162.8L391.5 181.2ZM377.7 187.2L401.4 168.8L408.5 166.1L384.9 184.6ZM370.3 188.9L394 170.4L401.4 168.8L377.7 187.2ZM363.1 189.2L386.8 170.8L394 170.4L370.3 188.9ZM356 188.3L379.6 169.8L386.8 170.8L363.1 189.2ZM348.7 186.1L372.4 167.7L379.6 169.8L356 188.3ZM341.9 182.7L365.5 164.3L372.4 167.7L348.7 186.1ZM335.9 178L359.6 159.6L365.5 164.3L341.9 182.7ZM330.8 171.6L354.4 153.1L359.6 159.6L335.9 178ZM326.2 163.5L349.9 145.1L354.4 153.1L330.8 171.6ZM322.7 154.7L346.4 136.3L349.9 145.1L326.2 163.5ZM320.7 146L344.3 127.6L346.4 136.3L322.7 154.7ZM320.2 137L343.8 118.6L344.3 127.6L320.7 146ZM321.1 127.5L344.7 109.1L343.8 118.6L320.2 137ZM323.1 118.5L346.7 100L344.7 109.1L321.1 127.5ZM326.1 110.8L349.7 92.4L346.7 100L323.1 118.5ZM330.4 104.5L354.1 86L349.7 92.4L326.1 110.8ZM336 99L359.7 80.6L354.1 86L330.4 104.5ZM336 99L359.7 80.6L365.8 76.6L342.1 95.1ZM342.1 95.1L365.8 76.6L371.5 74.8L347.9 93.2ZM347.9 93.2L371.5 74.8L377.2 75.5L353.6 93.9ZM353.6 93.9L377.2 75.5L383 78.3L359.4 96.7ZM359.4 96.7L383 78.3L388.3 82.5L364.7 101ZM364.7 101L388.3 82.5L392.2 87.6L368.6 106ZM368.6 106L392.2 87.6L394.7 94L371.1 112.5ZM371.1 112.5L394.7 94L396.2 102L372.5 120.4ZM372.5 120.4L396.2 102L396.5 109.9L372.8 128.4ZM372.8 128.4L396.5 109.9L395.5 116.4L371.9 134.8ZM371.9 134.8L395.5 116.4L392.6 121.3L369 139.8ZM369 139.8L392.6 121.3L388.2 125.5L364.5 143.9ZM359.6 146.7L383.2 128.3L388.2 125.5L364.5 143.9ZM355.5 147.6L379.2 129.2L383.2 128.3L359.6 146.7ZM352.4 145.6L376 127.1L379.2 129.2L355.5 147.6ZM349.6 141.2L373.2 122.8L376 127.1L352.4 145.6ZM347.3 136.5L371 118L373.2 122.8L349.6 141.2ZM345.7 133.2L369.4 114.8L371 118L347.3 136.5ZM80.2 259.2L103.8 240.8L123.8 256.8L100.2 275.2ZM50.2 281.2L73.8 262.8L103.8 240.8L80.2 259.2ZM50.2 281.2L73.8 262.8L73.8 314.8L50.2 333.2ZM50.2 333.2L73.8 314.8L95.8 336.8L72.2 355.2ZM72.2 355.2L95.8 336.8L125.8 316.8L102.2 335.2ZM132.2 199.2L155.8 180.8L143.8 192.8L120.2 211.2ZM132.2 199.2L155.8 180.8L155.8 320.8L132.2 339.2ZM132.2 339.2L155.8 320.8L171.8 336.8L148.2 355.2ZM172.2 263.2L195.8 244.8L265.8 244.8L242.2 263.2ZM242.2 263.2L265.8 244.8L265.8 334.8L242.2 353.2ZM172.2 353.2L195.8 334.8L265.8 334.8L242.2 353.2ZM172.2 300.8L195.8 282.4L195.8 334.8L172.2 353.2ZM172.2 300.8L195.8 282.4L233.9 282.4L210.3 300.8ZM310.2 259.2L333.8 240.8L353.8 254.8L330.2 273.2ZM282.2 275.2L305.8 256.8L333.8 240.8L310.2 259.2ZM282.2 275.2L305.8 256.8L305.8 272.8L282.2 291.2ZM282.2 291.2L305.8 272.8L351.8 300.8L328.2 319.2ZM328.2 319.2L351.8 300.8L351.8 320.8L328.2 339.2ZM302.2 355.2L325.8 336.8L351.8 320.8L328.2 339.2ZM272.2 339.2L295.8 320.8L325.8 336.8L302.2 355.2ZM370.2 199.2L393.8 180.8L381.8 192.8L358.2 211.2ZM370.2 199.2L393.8 180.8L393.8 336.8L370.2 355.2ZM398.2 261.2L421.8 242.8L393.8 266.8L370.2 285.2ZM398.2 261.2L421.8 242.8L441.8 258.8L418.2 277.2ZM418.2 277.2L441.8 258.8L441.8 326.8L418.2 345.2ZM418.2 345.2L441.8 326.8L419.8 360.8L396.2 379.2Z"/><path fill="none" d="M424 151.2L420.5 155.2L415.4 161.1L409.5 167.2L403.3 172L396.7 175.3L389.5 178L382.2 179.7L375 180L367.8 179L360.5 176.9L353.7 173.5L347.7 168.8L342.6 162.3L338.1 154.3L334.6 145.5L332.5 136.8L332 127.8L332.9 118.3L334.9 109.2L337.9 101.6L342.2 95.2L347.9 89.8L354 85.8L359.7 84L365.4 84.7L371.2 87.5L376.5 91.8L380.4 96.8L382.9 103.2L384.4 111.2L384.7 119.2L383.7 125.6L380.8 130.6L376.3 134.7L371.4 137.5L367.3 138.4L364.2 136.4L361.4 132L359.1 127.2L357.5 124"/><path fill="none" d="M184 254L254 254L254 344L184 344L184 291.6L222.1 291.6"/></g>
  </defs>
  <g stroke-linejoin="round" stroke-linecap="round">
    <g fill="#0c0820" stroke="#0c0820"><use href="#rc-letters" y="6" stroke-width="42"/><path stroke-width="20" transform="translate(0 8)" d="M32.2 33.2L55.8 14.8L33.8 38.8L10.2 57.2ZM32.2 33.2L55.8 14.8L55.8 156.8L32.2 175.2ZM32.2 175.2L55.8 156.8L71.8 172.8L48.2 191.2ZM32.2 51.2L55.8 32.8L81.8 12.8L58.2 31.2ZM58.2 31.2L81.8 12.8L115.8 36.8L92.2 55.2ZM92.2 55.2L115.8 36.8L115.8 68.8L92.2 87.2ZM68.2 105.2L91.8 86.8L115.8 68.8L92.2 87.2ZM34.2 105.2L57.8 86.8L91.8 86.8L68.2 105.2ZM62.2 105.2L85.8 86.8L123.8 164.8L100.2 183.2ZM100.2 183.2L123.8 164.8L153.8 150.8L130.2 169.2ZM146.2 95.2L169.8 76.8L157.8 86.8L134.2 105.2ZM146.2 95.2L169.8 76.8L169.8 152.8L146.2 171.2ZM146.2 171.2L169.8 152.8L187.8 170.8L164.2 189.2ZM190.2 167.2L213.8 148.8L187.8 170.8L164.2 189.2ZM190.2 95.2L213.8 76.8L213.8 156.8L190.2 175.2ZM190.2 175.2L213.8 156.8L227.8 170.8L204.2 189.2ZM238.2 95.2L261.8 76.8L249.8 86.8L226.2 105.2ZM238.2 95.2L261.8 76.8L261.8 170.8L238.2 189.2ZM266.2 95.2L289.8 76.8L261.8 100.8L238.2 119.2ZM266.2 95.2L289.8 76.8L307.8 92.8L284.2 111.2ZM284.2 111.2L307.8 92.8L307.8 156.8L284.2 175.2ZM284.2 175.2L307.8 156.8L321.8 170.8L298.2 189.2ZM412.2 160.4L435.8 142L432.3 146L408.6 164.5ZM408.6 164.5L432.3 146L427.2 151.9L403.6 170.3ZM403.6 170.3L427.2 151.9L421.3 158L397.7 176.4ZM391.5 181.2L415.1 162.8L421.3 158L397.7 176.4ZM384.9 184.6L408.5 166.1L415.1 162.8L391.5 181.2ZM377.7 187.2L401.4 168.8L408.5 166.1L384.9 184.6ZM370.3 188.9L394 170.4L401.4 168.8L377.7 187.2ZM363.1 189.2L386.8 170.8L394 170.4L370.3 188.9ZM356 188.3L379.6 169.8L386.8 170.8L363.1 189.2ZM348.7 186.1L372.4 167.7L379.6 169.8L356 188.3ZM341.9 182.7L365.5 164.3L372.4 167.7L348.7 186.1ZM335.9 178L359.6 159.6L365.5 164.3L341.9 182.7ZM330.8 171.6L354.4 153.1L359.6 159.6L335.9 178ZM326.2 163.5L349.9 145.1L354.4 153.1L330.8 171.6ZM322.7 154.7L346.4 136.3L349.9 145.1L326.2 163.5ZM320.7 146L344.3 127.6L346.4 136.3L322.7 154.7ZM320.2 137L343.8 118.6L344.3 127.6L320.7 146ZM321.1 127.5L344.7 109.1L343.8 118.6L320.2 137ZM323.1 118.5L346.7 100L344.7 109.1L321.1 127.5ZM326.1 110.8L349.7 92.4L346.7 100L323.1 118.5ZM330.4 104.5L354.1 86L349.7 92.4L326.1 110.8ZM336 99L359.7 80.6L354.1 86L330.4 104.5ZM336 99L359.7 80.6L365.8 76.6L342.1 95.1ZM342.1 95.1L365.8 76.6L371.5 74.8L347.9 93.2ZM347.9 93.2L371.5 74.8L377.2 75.5L353.6 93.9ZM353.6 93.9L377.2 75.5L383 78.3L359.4 96.7ZM359.4 96.7L383 78.3L388.3 82.5L364.7 101ZM364.7 101L388.3 82.5L392.2 87.6L368.6 106ZM368.6 106L392.2 87.6L394.7 94L371.1 112.5ZM371.1 112.5L394.7 94L396.2 102L372.5 120.4ZM372.5 120.4L396.2 102L396.5 109.9L372.8 128.4ZM372.8 128.4L396.5 109.9L395.5 116.4L371.9 134.8ZM371.9 134.8L395.5 116.4L392.6 121.3L369 139.8ZM369 139.8L392.6 121.3L388.2 125.5L364.5 143.9ZM359.6 146.7L383.2 128.3L388.2 125.5L364.5 143.9ZM355.5 147.6L379.2 129.2L383.2 128.3L359.6 146.7ZM352.4 145.6L376 127.1L379.2 129.2L355.5 147.6ZM349.6 141.2L373.2 122.8L376 127.1L352.4 145.6ZM347.3 136.5L371 118L373.2 122.8L349.6 141.2ZM345.7 133.2L369.4 114.8L371 118L347.3 136.5ZM80.2 259.2L103.8 240.8L123.8 256.8L100.2 275.2ZM50.2 281.2L73.8 262.8L103.8 240.8L80.2 259.2ZM50.2 281.2L73.8 262.8L73.8 314.8L50.2 333.2ZM50.2 333.2L73.8 314.8L95.8 336.8L72.2 355.2ZM72.2 355.2L95.8 336.8L125.8 316.8L102.2 335.2ZM132.2 199.2L155.8 180.8L143.8 192.8L120.2 211.2ZM132.2 199.2L155.8 180.8L155.8 320.8L132.2 339.2ZM132.2 339.2L155.8 320.8L171.8 336.8L148.2 355.2ZM172.2 263.2L195.8 244.8L265.8 244.8L242.2 263.2ZM242.2 263.2L265.8 244.8L265.8 334.8L242.2 353.2ZM172.2 353.2L195.8 334.8L265.8 334.8L242.2 353.2ZM172.2 300.8L195.8 282.4L195.8 334.8L172.2 353.2ZM172.2 300.8L195.8 282.4L233.9 282.4L210.3 300.8ZM310.2 259.2L333.8 240.8L353.8 254.8L330.2 273.2ZM282.2 275.2L305.8 256.8L333.8 240.8L310.2 259.2ZM282.2 275.2L305.8 256.8L305.8 272.8L282.2 291.2ZM282.2 291.2L305.8 272.8L351.8 300.8L328.2 319.2ZM328.2 319.2L351.8 300.8L351.8 320.8L328.2 339.2ZM302.2 355.2L325.8 336.8L351.8 320.8L328.2 339.2ZM272.2 339.2L295.8 320.8L325.8 336.8L302.2 355.2ZM370.2 199.2L393.8 180.8L381.8 192.8L358.2 211.2ZM370.2 199.2L393.8 180.8L393.8 336.8L370.2 355.2ZM398.2 261.2L421.8 242.8L393.8 266.8L370.2 285.2ZM398.2 261.2L421.8 242.8L441.8 258.8L418.2 277.2ZM418.2 277.2L441.8 258.8L441.8 326.8L418.2 345.2ZM418.2 345.2L441.8 326.8L419.8 360.8L396.2 379.2Z"/></g>
    <use href="#rc-letters" y="9" fill="#8a5a1c" stroke="#8a5a1c" stroke-width="24"/>
    <use href="#rc-letters" fill="url(#rc-face)" stroke="url(#rc-face)" stroke-width="24"/>
    <g fill="none"><path d="M424 151.2L420.5 155.2L415.4 161.1L409.5 167.2L403.3 172L396.7 175.3L389.5 178L382.2 179.7L375 180L367.8 179L360.5 176.9L353.7 173.5L347.7 168.8L342.6 162.3L338.1 154.3L334.6 145.5L332.5 136.8L332 127.8L332.9 118.3L334.9 109.2L337.9 101.6L342.2 95.2L347.9 89.8L354 85.8L359.7 84L365.4 84.7L371.2 87.5L376.5 91.8L380.4 96.8L382.9 103.2L384.4 111.2L384.7 119.2L383.7 125.6L380.8 130.6L376.3 134.7L371.4 137.5L367.3 138.4L364.2 136.4L361.4 132L359.1 127.2L357.5 124M184 254L254 254L254 344L184 344L184 291.6L222.1 291.6" stroke="#0c0820" stroke-width="13"/>
      <path class="rc-groove" pathLength="100" d="M424 151.2L420.5 155.2L415.4 161.1L409.5 167.2L403.3 172L396.7 175.3L389.5 178L382.2 179.7L375 180L367.8 179L360.5 176.9L353.7 173.5L347.7 168.8L342.6 162.3L338.1 154.3L334.6 145.5L332.5 136.8L332 127.8L332.9 118.3L334.9 109.2L337.9 101.6L342.2 95.2L347.9 89.8L354 85.8L359.7 84L365.4 84.7L371.2 87.5L376.5 91.8L380.4 96.8L382.9 103.2L384.4 111.2L384.7 119.2L383.7 125.6L380.8 130.6L376.3 134.7L371.4 137.5L367.3 138.4L364.2 136.4L361.4 132L359.1 127.2L357.5 124" stroke="#8ff0c8" stroke-width="6.5"/><path class="rc-groove" pathLength="100" d="M184 254L254 254L254 344L184 344L184 291.6L222.1 291.6" stroke="#ffb52e" stroke-width="6.5"/></g>
  </g>
</svg>`

const WEAVE_ART = `
  <svg viewBox="0 0 240 170" aria-hidden="true">
    <path d="M62 62L120 122L178 62" fill="none" stroke="#0c0820" stroke-width="13"/>
    <path d="M62 62L120 122" stroke="${ELEMENT_COLOR.fire}" stroke-width="6"/><path d="M178 62L120 122" stroke="${ELEMENT_COLOR.air}" stroke-width="6"/>
    <g transform="translate(62 52) scale(1.2)">${gem('fire')}</g><g transform="translate(178 52) scale(1.2)">${gem('air')}</g>
    <path d="M30 116H210L226 137L210 158H30L14 137Z" fill="#0c0820" stroke="#e8b04a" stroke-width="3"/>
    <g transform="translate(36 125) scale(.38)"><path d="${TYPE_ICON.strike}" fill="#e8b04a" fill-rule="evenodd"/></g>
    <text x="133" y="145" text-anchor="middle" font-size="25" font-weight="800">Firestorm</text>
  </svg>`

const TRACE_ART = `
  <svg viewBox="0 0 240 170" aria-hidden="true">
    <g transform="translate(37 2) scale(.166)" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${rune('water')}" stroke="#0c0820" stroke-width="110"/>
      <path d="${rune('water')}" stroke="#54447f" stroke-width="58"/>
      <g class="rc-trace">
        <path pathLength="100" d="${rune('water')}" stroke="${ELEMENT_COLOR.water}" stroke-width="58"/>
        <path pathLength="100" d="${rune('water')}" stroke="#eaf6ff" stroke-width="20"/>
      </g>
    </g>
    <circle cx="47" cy="135" r="11" fill="#f2e6cf" stroke="#0c0820" stroke-width="4"/>
    <text x="172" y="150" text-anchor="middle" font-size="25" font-weight="900" fill="#ffd773">Perfect</text>
  </svg>`

const TRIANGLE_ART = (() => {
  const node = (type: SpellType, x: number, y: number) => `
    <g transform="translate(${x} ${y})">
      <path d="M-24 -24H24L33 0L24 24H-24L-33 0Z" fill="#0c0820" stroke="#e8b04a" stroke-width="3"/>
      <path d="${TYPE_ICON[type]}" transform="translate(-16 -16) scale(.5)" fill="#f2e6cf" fill-rule="evenodd"/>
      <text y="43" text-anchor="middle" font-size="21" font-weight="900" fill="#f2e6cf">${cap(type)}</text>
    </g>`
  const arrow = (d: string, tip: string) => `<path d="${d}" fill="none" stroke="#ff7a2e" stroke-width="5"/><path d="${tip}" fill="#ff7a2e"/>`
  const verb = (word: string, x: number, y: number) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="18" font-weight="700" fill="#ffd773">${word}</text>`
  return `
  <svg viewBox="14 0 274 210" role="img" aria-label="Strike breaks Hex. Hex slips past Ward. Ward blocks Strike.">
    ${arrow('M186 52L240 110', 'M253 124L230 113L245 99Z')}
    ${arrow('M206 160H108', 'M88 160L109 149V171Z')}
    ${arrow('M52 124L104 66', 'M118 50L112 75L96 61Z')}
    ${verb('breaks', 250, 82)}${verb('slips past', 150, 186)}${verb('blocks', 52, 82)}
    ${node('strike', 150, 28)}${node('hex', 250, 160)}${node('ward', 50, 160)}
  </svg>`
})()

const REST_ART = `
  <svg viewBox="0 0 240 170" aria-hidden="true">
    <text x="120" y="24" text-anchor="middle" font-size="19" font-weight="700">You cast Firestorm</text>
    ${(['fire', 'water', 'earth', 'air'] as Elem[]).map((e, i) => `<g transform="translate(${33 + i * 58} 80) scale(.84)">${gem(e, e === 'fire' || e === 'air')}</g>`).join('')}
    <path d="M33 114v18H207v-18" fill="none" stroke="#e8b04a" stroke-width="3"/>
    <text x="120" y="157" text-anchor="middle" font-size="19" font-weight="700" fill="#ffd773">Resting for a turn</text>
  </svg>`

// ---- words ----

const GROUPS: [SpellType, string][] = [
  ['strike', 'Deals its power as damage. When two strikes meet, the stronger one gets through.'],
  ['ward', 'Stops a strike up to its power, and throws half of that back.'],
  ['hex', 'Deals half its power as damage. Fails against a strike.'],
]

function extraOf({ type, extra }: Spell): string {
  if (extra === 'burn') return `${type === 'ward' ? 'If it stops a strike, sets' : 'Sets'} your rival alight: 4 more damage after the next clash.`
  if (extra === 'heal') return 'Heals you for 8, unless a hex slips past.'
  if (extra === 'jinx') return 'Your rival’s next spell is a quarter weaker.'
  if (extra === 'drain') return 'Your rival loses one more element for a turn.'
  if (extra === 'reflect') return 'Throws back everything it stops, not just half.'
  return 'No extra, just raw power.'
}

const HELP = `
  <ol class="rc-steps">
    <li><div class="rc-art">${WEAVE_ART}</div><div><h3>Weave a spell</h3><p>Pick two or three elements. Each mix is a different spell.</p></div></li>
    <li><div class="rc-art">${TRACE_ART}</div><div><h3>Trace its runes</h3><p>Accuracy is power. Perfect adds a quarter, a fizzle loses half.</p></div></li>
    <li class="rc-wide"><div class="rc-art">${TRIANGLE_ART}</div><div><h3>Outguess your rival</h3><p>You both choose in secret, then the spells clash.</p></div></li>
    <li><div class="rc-art">${REST_ART}</div><div><h3>Watch what rests</h3><p>Used elements rest for a turn. You can see your rival’s, and they can see yours.</p></div></li>
  </ol>
  <h2 class="rc-chapter">Spellbook</h2>
  <p class="rc-lead">A spell’s extra only happens if the spell works.</p>
  <div class="rc-book">${GROUPS.map(([type, rule]) => `
    <section>
      <h3>${icon(TYPE_ICON[type])}${cap(type)}</h3>
      <p class="rc-rule">${rule}</p>
      <ul>${SPELLS.filter((s) => s.type === type).map((s) => `
        <li>${gems(s.weave)}<div><h4>${s.name} <span>Power ${s.power}</span></h4><p>${extraOf(s)}</p></div></li>`).join('')}
      </ul>
    </section>`).join('')}
  </div>`

const SETTINGS = `
  <label class="rc-row"><span>Effects</span><input type="range" name="volume" min="0" max="100" step="5"><output></output></label>
  <label class="rc-row"><span>Music</span><input type="range" name="music" min="0" max="100" step="5"><output></output></label>
  <label class="rc-row rc-switch"><span>Turn timer</span><input type="checkbox" role="switch" name="timer" aria-describedby="rc-timer-note"><i aria-hidden="true"></i><b aria-hidden="true"></b></label>
  <p class="rc-note" id="rc-timer-note">Turn it off to take as long as you like. Changes start with the next turn.</p>
  <p class="rc-credits">Lettering: Grenze Gotisch by The Grenze Gotisch Project Authors, under the SIL Open Font License 1.1. 3D: three.js by the three.js authors, under the MIT License.</p>`

const ENDINGS = {
  win: { word: 'Victory', line: (n: string) => `Your rival fell in ${n}.` },
  lose: { word: 'Defeat', line: (n: string) => `You fell in ${n}.` },
  draw: { word: 'Draw', line: (n: string) => `You both fell in ${n}.` },
}
const ENDING_ART = {
  win: `<svg viewBox="-300 -150 600 300" aria-hidden="true"><path fill="#e8b04a" stroke="#0c0820" stroke-width="5" stroke-linejoin="round" d="${Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI) / 12
    const at = (t: number, r: number) => `${(Math.cos(t) * r * 1.9).toFixed(1)} ${(Math.sin(t) * r).toFixed(1)}`
    return `M${at(a - 0.05, 78)}L${at(a, i % 2 ? 112 : 146)}L${at(a + 0.05, 78)}Z`
  }).join('')}"/><path d="M-250 -56H250L292 0L250 56H-250L-292 0Z" fill="#0c0820" stroke="#ffd773" stroke-width="5"/></svg>`,
  lose: `<svg viewBox="-300 -150 600 300" aria-hidden="true"><g fill="#15121f" stroke="#8d889b" stroke-width="4" stroke-linejoin="round">
    <path class="rc-shard-a" d="M-262 -58L-8 -62L-34 -20L4 8L-26 60L-250 54L-288 18L-268 -4L-290 -26Z"/>
    <path class="rc-shard-b" d="M14 -60L244 -54L286 -22L262 6L290 30L238 60L-6 58L26 6L-12 -20Z"/></g></svg>`,
  draw: `<svg viewBox="-300 -150 600 300" aria-hidden="true"><g stroke="#0c0820" stroke-width="5" stroke-linejoin="round">
    <path class="rc-shard-a" fill="#c93a2c" d="M-292 0L-250 -56H34L-34 56H-250Z"/><path class="rc-shard-b" fill="#1d7f9c" d="M292 0L250 56H-34L34 -56H250Z"/>
    <path fill="#f2e6cf" d="M58 -100L6 -8L20 0L-58 100L-6 8L-20 0Z"/></g></svg>`,
}

// ---- storage ----

const KEY = 'runeclash'
type Saved = { settings: Settings; rival: Difficulty | null }

function load(): Saved {
  let raw: { settings?: Partial<Settings>; rival?: unknown } | null = null
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {} // blocked or broken storage: start fresh
  const level = (v: unknown, normal: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : normal)
  return {
    settings: { volume: level(raw?.settings?.volume, 0.8), music: level(raw?.settings?.music, 0.6), timer: raw?.settings?.timer !== false },
    rival: RIVALS.find(([id]) => id === raw?.rival)?.[0] ?? null,
  }
}

// ---- screens ----

export function createScreens(root: HTMLElement, onSettings: (settings: Settings) => void): Screens {
  const saved = load()
  const { settings } = saved
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved))
    } catch {} // blocked or full: the choice still holds for this visit
  }

  // <dialog> traps focus, closes on Escape and returns focus by itself.
  function dialog(name: string, heading: string, body: string): HTMLDialogElement {
    const el = document.createElement('dialog')
    el.className = `rc-dialog rc-${name}`
    el.setAttribute('aria-labelledby', `rc-${name}-heading`)
    el.innerHTML = `<div class="rc-slab">
      <header><h2 id="rc-${name}-heading">${heading}</h2><button type="button" class="rc-close" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19"/></svg></button></header>
      <div class="rc-body">${body}</div></div>`
    el.addEventListener('click', (event) => {
      if (event.target === el || (event.target as Element).closest('[data-close]')) el.close()
    })
    root.append(el)
    return el
  }
  const help = dialog('help', 'How to play', HELP)
  help.querySelector('.rc-body')!.setAttribute('tabindex', '0')
  const options = dialog('settings', 'Settings', SETTINGS)
  const menu = dialog('menu', 'Paused', `
    <div class="rc-list">
      <button type="button" class="rc-button rc-main" data-close>Back to the duel</button>
      <button type="button" class="rc-button" data-open="help">How to play</button>
      <button type="button" class="rc-button" data-open="settings">Settings</button>
      <button type="button" class="rc-button" data-open="leave">Leave the duel</button>
    </div>`)
  const leave = dialog('leave', 'Leave the duel?', `
    <p>This duel ends here and won’t be saved.</p>
    <div class="rc-list">
      <button type="button" class="rc-button rc-main" data-close>Keep playing</button>
      <button type="button" class="rc-button" data-leave>Leave</button>
    </div>`)
  const dialogs = { help, settings: options, menu, leave }
  const closeAll = () => Object.values(dialogs).reverse().forEach((d) => d.close())

  root.addEventListener('click', (event) => {
    const name = (event.target as Element).closest<HTMLElement>('[data-open]')?.dataset.open as keyof typeof dialogs | undefined
    if (!name) return
    dialogs[name].showModal()
    if (name === 'help') help.querySelector('.rc-body')!.scrollTop = 0
  })
  // Arrow keys walk through any list of buttons.
  root.addEventListener('keydown', (event) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key]
    const list = (event.target as Element).closest('.rc-list')
    if (!step || !list) return
    const buttons = [...list.querySelectorAll('button')]
    buttons[(buttons.indexOf(event.target as HTMLButtonElement) + step + buttons.length) % buttons.length].focus()
    event.preventDefault()
  })

  const inputs = [...options.querySelectorAll('input')]
  const paint = () => {
    for (const input of inputs) {
      if (input.name === 'timer') {
        input.checked = settings.timer
        input.parentElement!.querySelector('b')!.textContent = settings.timer ? 'On' : 'Off'
        continue
      }
      const percent = Math.round(settings[input.name as 'volume' | 'music'] * 100)
      input.value = String(percent)
      input.style.setProperty('--at', `${percent}%`)
      input.setAttribute('aria-valuetext', `${percent}%`)
      input.parentElement!.querySelector('output')!.textContent = percent ? String(percent) : 'Off'
    }
  }
  paint()
  options.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement
    if (input.name === 'timer') settings.timer = input.checked
    else settings[input.name as 'volume' | 'music'] = Number(input.value) / 100
    paint()
    save()
    onSettings(settings)
  })

  const menuButton = document.createElement('button')
  menuButton.type = 'button'
  menuButton.className = 'rc-menu-button'
  menuButton.dataset.open = 'menu'
  menuButton.setAttribute('aria-label', 'Pause and menu')
  menuButton.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M13 4H35L44 13V35L35 44H13L4 35V13Z"/><path d="M15 17H33M15 24H33M15 31H33"/></svg>'
  menuButton.hidden = true
  root.append(menuButton)
  let onLeave = () => {}
  leave.querySelector('[data-leave]')!.addEventListener('click', () => {
    closeAll()
    onLeave()
  })

  /** Show a full screen until one of its choices is made. */
  function ask<T extends string>(name: string, label: string, html: string): Promise<T> {
    const el = document.createElement('section')
    el.className = `rc-screen ${name}`
    el.setAttribute('aria-label', label)
    el.innerHTML = html
    root.append(el)
    el.querySelector<HTMLElement>('[data-first]')!.focus({ preventScroll: true })
    return new Promise((resolve) => {
      el.addEventListener('click', (event) => {
        const choice = (event.target as Element).closest<HTMLElement>('[data-choice]')?.dataset.choice
        if (!choice) return
        el.remove()
        resolve(choice as T)
      })
    })
  }

  return {
    settings,
    get paused() {
      return !menuButton.hidden && Object.values(dialogs).some((d) => d.open)
    },
    async title() {
      ready()
      const isNew = !saved.rival
      const plate = (attributes: string, art: string, name: string, line: string) =>
        `<button type="button" class="rc-plate" ${attributes}>${art}<strong>${name}</strong> <span>${line}</span></button>`
      const rivals = RIVALS.map(([id, name, line], i) =>
        plate(`data-choice="${id}" ${id === saved.rival ? 'data-first' : ''}`, seal(i), name, line)).join('')
      const choice = await ask<Difficulty>(`rc-title ${isNew ? 'rc-new' : ''}`, 'Title', `
        <h1>${LOGO}</h1>
        <div class="rc-list">
          ${isNew ? `<button type="button" class="rc-button rc-main" data-open="help" data-first>New here? How to play</button>` : ''}
          <h2>Choose your rival</h2>
          ${rivals}
          <div class="rc-pair">
            ${isNew ? '' : '<button type="button" class="rc-button" data-open="help">How to play</button>'}
            <button type="button" class="rc-button" data-open="settings">Settings</button>
          </div>
        </div>`)
      saved.rival = choice
      save()
      return choice
    },
    result(outcome, turns) {
      const kind = outcome === 'draw' ? 'draw' : outcome === 0 ? 'win' : 'lose'
      const { word, line } = ENDINGS[kind]
      return ask(`rc-result rc-${kind}`, word, `
        <div class="rc-ending" role="status">${ENDING_ART[kind]}<h1>${word}</h1></div>
        <p class="rc-line">${line(turns === 1 ? 'one turn' : `${turns} turns`)}</p>
        <div class="rc-list">
          <button type="button" class="rc-button rc-main" data-choice="rematch" data-first>Rematch</button>
          <button type="button" class="rc-button" data-choice="title">Change opponent</button>
        </div>`)
    },
    inDuel(on, leaving) {
      if (!on) closeAll()
      menuButton.hidden = !on
      onLeave = leaving
    },
  }
}
