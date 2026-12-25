import './screens.css'
import { codeIn } from '../friend.ts'
import { RIVALS } from '../rules/ladder.ts'
import { GLYPHS } from '../rules/rune.ts'
import { spellOf, type SpellType } from '../rules/spells.ts'
import type { Next, Progress, Screens, Settings } from '../types.ts'
import { ELEMENT_COLOR, ELEMENT_ICON, ink, TYPE_ICON } from './icons.ts'

// ---- drawings ----

const icon = (path: string, cls = '', color = 'currentColor') =>
  `<svg class="rc-icon ${cls}" viewBox="0 0 64 64" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${path}"/></svg>`
const cap = (word: string) => word[0].toUpperCase() + word.slice(1)
const rune = (id: string) => `M${GLYPHS[id].map((p) => `${p.x} ${p.y}`).join('L')}`

/** Hat or hair on a 100x100 square, then the colours of coat and eyes. */
const LOOKS: Record<string, [string, string, string]> = {
  pip: ['M20 45C34 36 66 36 80 45C70 46 62 40 60 30C58 18 70 16 77 23C68 3 44 6 40 26C38 38 32 45 20 45Z', '#a8482c', '#ffd773'],
  marrow: ['M50 14C76 14 78 40 76 62L86 88H66C70 66 68 46 50 41C32 46 30 66 34 88H14L24 62C22 40 24 14 50 14Z', '#8f8aa6', '#ffe9b8'],
  quill: ['M18 43C16 25 44 18 62 23C80 27 84 38 80 45C60 36 38 36 18 43ZM56 25C64 12 78 4 95 2C92 18 80 29 62 33Z', '#2f7f6d', '#c8ffe6'],
  ondine: ['M50 16C78 16 80 46 78 64C78 80 88 88 95 92C80 97 68 90 66 74C68 58 66 44 50 37C34 44 32 58 34 74C32 90 20 97 5 92C12 88 22 80 22 64C20 46 22 16 50 16Z', '#2b6fb0', '#a9e6ff'],
  corvane: ['M30 43L22 17L38 29L50 8L62 29L78 17L70 43C58 36 42 36 30 43ZM5 98L15 52L35 75ZM95 98L85 52L65 75Z', '#5a3a94', '#ff8a70'],
  bramm: ['M28 45C28 20 72 20 72 45C58 37 42 37 28 45ZM31 36C15 37 8 26 10 9C18 23 28 23 37 25ZM69 36C85 37 92 26 90 9C82 23 72 23 63 25ZM31 63C40 71 60 71 69 63C71 82 58 96 50 100C42 96 29 82 31 63Z', '#7a6148', '#ffb52e'],
  isaura: ['M16 47C30 38 70 38 84 47C75 40 78 20 90 5C70 6 58 17 50 30C42 17 30 6 10 5C22 20 25 40 16 47Z', '#b03048', '#ff9a4e'],
  friend: ['M2 47C24 34 34 36 38 32L51 0L62 32C66 36 76 34 98 47C74 52 26 52 2 47Z', '#8a2f52', '#54e0ff'],
  vesper: ['M2 47C24 34 34 36 38 32L51 0L62 32C66 36 76 34 98 47C74 52 26 52 2 47Z', '#33408f', '#c9a2ff'],
}
const bust = ({ id }: { id: string }, unknown = false) => {
  const [hat, coat, eyes] = LOOKS[id] ?? LOOKS.vesper
  const [cloth, glow] = unknown ? ['#0c0820', '#54447f'] : [coat, eyes]
  return `
  <svg class="rc-bust" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="52" r="46" fill="${unknown ? '#2a2146' : '#6d5bb0'}" stroke="#0c0820" stroke-width="4"/>
    ${unknown ? '' : '<path d="M50 6A46 46 0 0 1 96 52A46 46 0 0 1 82 85A46 46 0 0 0 50 6Z" fill="#8b74c4"/>'}
    <g stroke="#0c0820" stroke-width="4" stroke-linejoin="round">
      <path d="M16 83C22 74 36 71 50 71C64 71 78 74 84 83A46 46 0 0 1 16 83Z" fill="${cloth}"/>
      <ellipse cx="50" cy="55" rx="16" ry="19" fill="#160d2b"/><path d="${hat}" fill="${cloth}"/>
    </g>
    <path d="M38 53L48 57L45 61L39 59ZM62 53L52 57L55 61L61 59Z" fill="${glow}"/>
  </svg>`
}

// Lettered with a broad nib, like the runes. The e is a gust winding up, the a a squared spiral cut in stone.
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

const DRAW_ART = `
  <svg viewBox="0 0 240 170" aria-hidden="true">
    <g transform="translate(-4 6) scale(.158)" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${rune('fireball')}" stroke="#0c0820" stroke-width="120"/><path d="${rune('fireball')}" stroke="${ELEMENT_COLOR.fire}" stroke-width="66"/><path d="${rune('fireball')}" stroke="#fff0c8" stroke-width="22"/>
      <path d="M840 230L960 150M880 390L1010 370" stroke="#54447f" stroke-width="26"/>
    </g>
    <circle cx="62" cy="104" r="19" fill="none" stroke="#f2e6cf" stroke-width="3" stroke-dasharray="9 6"/><circle cx="62" cy="104" r="11" fill="#f2e6cf" stroke="#0c0820" stroke-width="4"/>
    <text x="180" y="122" text-anchor="middle" font-size="27" font-weight="900">Fireball</text>
    <text x="180" y="146" text-anchor="middle" font-size="21" font-weight="800" fill="#ffd773">Perfect</text>
  </svg>`

const GUARD_ART = `
  <svg viewBox="0 0 240 170" aria-hidden="true">
    <path d="M222 26L140 62" stroke="#0c0820" stroke-width="20"/><path d="M222 26L140 62" stroke="${ELEMENT_COLOR.fire}" stroke-width="10" stroke-dasharray="34 7"/>
    <path d="M136 100L196 128" stroke="#0c0820" stroke-width="20"/><path d="M136 100L196 128" stroke="#ffd773" stroke-width="10"/><path d="M224 141L188 140L200 113Z" fill="#ffd773" stroke="#0c0820" stroke-width="4"/>
    <circle cx="82" cy="80" r="62" fill="none" stroke="#ffd773" stroke-width="4" stroke-dasharray="20 12"/>
    <g transform="translate(34 32) scale(1.5)"><path d="${TYPE_ICON.ward}" fill="#f2e6cf" fill-rule="evenodd" stroke="#0c0820" stroke-width="5" paint-order="stroke"/></g>
    <path d="M136 50L143 70L164 66L149 82L163 98L142 94L134 113L128 93L112 82L128 71Z" fill="#fff3dc" stroke="#0c0820" stroke-width="4" stroke-linejoin="round"/>
  </svg>`

const TRIANGLE_ART = (() => {
  const node = (type: SpellType, word: string, x: number, y: number) => `
    <g transform="translate(${x} ${y})">
      <path d="M-24 -24H24L33 0L24 24H-24L-33 0Z" fill="#0c0820" stroke="#e8b04a" stroke-width="3"/>
      <path d="${TYPE_ICON[type]}" transform="translate(-16 -16) scale(.5)" fill="#f2e6cf" fill-rule="evenodd"/>
      <text y="43" text-anchor="middle" font-size="22" font-weight="900">${word}</text>
    </g>`
  const arrow = (d: string, tip: string) => `<path d="${d}" fill="none" stroke="#ff7a2e" stroke-width="5"/><path d="${tip}" fill="#ff7a2e"/>`
  const verb = (word: string, x: number, y: number) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="19" font-weight="700" fill="#ffd773">${word}</text>`
  return `
  <svg viewBox="4 0 292 210" role="img" aria-label="Strikes interrupt hexes. Hexes slip past guards. Guards stop strikes.">
    ${arrow('M186 52L240 110', 'M253 124L230 113L245 99Z')}
    ${arrow('M206 160H108', 'M88 160L109 149V171Z')}
    ${arrow('M52 124L104 66', 'M118 50L112 75L96 61Z')}
    ${verb('interrupts', 254, 80)}${verb('slips past', 150, 186)}${verb('stops', 56, 80)}
    ${node('strike', 'Strike', 150, 28)}${node('hex', 'Hex', 250, 160)}${node('ward', 'Guard', 50, 160)}
  </svg>`
})()

const PACE_ART = (() => {
  const page = (x: number, id: string, color: string, wait = 0) => `
    <g transform="translate(${x} 12)">
      <path d="M10 0H48L58 10V74H0V10Z" fill="#2a2146" stroke="#0c0820" stroke-width="8"/><path d="M10 0H48L58 10V74H0V10Z" fill="none" stroke="#e8b04a" stroke-width="3"/>
      <path d="${rune(id)}" transform="translate(8 13) scale(.042)" fill="none" stroke="${color}" stroke-width="95" stroke-linejoin="round" stroke-linecap="round"/>
      ${wait ? `<path d="M2 24H56V72H2Z" fill="#0c0820" opacity=".86"/><text x="29" y="58" text-anchor="middle" font-size="30" font-weight="900">${wait}</text>` : ''}
    </g>`
  const bar = (y: number, color: string, amount: number, word: string) => `
    <rect x="84" y="${y}" width="138" height="17" fill="#0c0820" stroke="#e8b04a" stroke-width="2.5"/><rect x="87" y="${y + 3}" width="${132 * amount}" height="11" fill="${color}"/>
    <text x="74" y="${y + 15}" text-anchor="end" font-size="21" font-weight="800">${word}</text>`
  return `
  <svg viewBox="0 0 240 170" aria-hidden="true">
    ${page(14, 'ember', ELEMENT_COLOR.fire)}${page(91, 'ice-lance', ELEMENT_COLOR.water, 3)}${page(168, 'stone-wall', ELEMENT_COLOR.earth)}
    ${bar(106, '#3aa8ff', 0.62, 'Mana')}${bar(138, '#e8b04a', 1, 'Focus')}
  </svg>`
})()

// ---- words ----

const HELP = `
  <ol class="rc-steps">
    <li><div class="rc-art">${DRAW_ART}</div><div><h3>Draw to cast</h3><p>Draw a spell’s rune from memory, anywhere on the screen. The cleaner it is, the harder it hits.</p></div></li>
    <li><div class="rc-art">${GUARD_ART}</div><div><h3>Block, or throw it back</h3><p>Hold <b>Space</b> or the shield button to block. Tap it just before a strike lands to send it back.</p></div></li>
    <li class="rc-wide"><div class="rc-art">${TRIANGLE_ART}</div><div><h3>Read your rival</h3><p>The mark over their head shows what is coming. Strikes interrupt hexes, hexes slip past guards, guards stop strikes.</p></div></li>
    <li><div class="rc-art">${PACE_ART}</div><div><h3>Keep your rhythm</h3><p>Spells cost mana, and a used page rests. Perfect runes and parries fill your focus: when full, your next big spell surges.</p></div></li>
  </ol>`

const choice = (name: string, heading: string, options: [string, string][]) => `
  <fieldset class="rc-choice"><legend>${heading}</legend>${options
    .map(([value, word]) => `<label><input type="radio" name="${name}" value="${value}"><span>${word}</span></label>`)
    .join('')}</fieldset>`
const SETTINGS = `
  <label class="rc-row"><span>Effects</span><input type="range" name="volume" min="0" max="100" step="5"><output></output></label>
  <label class="rc-row"><span>Music</span><input type="range" name="music" min="0" max="100" step="5"><output></output></label>
  ${choice('pace', 'Duel speed', [['1', 'Full'], ['0.8', 'Relaxed 80%'], ['0.6', 'Slow 60%']])}
  ${choice('quality', 'Picture quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}
  <label class="rc-row rc-switch"><span>Left-handed</span><input type="checkbox" role="switch" name="lefty"><i aria-hidden="true"></i><b aria-hidden="true"></b></label>
  <p class="rc-credits">Lettering: Grenze Gotisch by The Grenze Gotisch Project Authors, SIL Open Font License 1.1. 3D: three.js by the three.js authors, MIT License.</p>`

/** Seconds a tip stays on the loading screen. */
const TIP = 7
const TIPS: [SpellType, string, string][] = [
  ['ward', 'Throw it back', 'Tap your guard just before a strike lands, and it flies back at its sender.'],
  ['hex', 'Watch the mark', 'The mark over your rival shows what is coming: a strike, a ward or a hex.'],
  ['strike', 'Break the spell', 'Land a hit while a hex or a grand spell builds up, and it falls apart.'],
  ['ward', 'Don’t only hide', 'Hexes slip past a guard, and grand strikes break it.'],
  ['strike', 'Fill your focus', 'Perfect runes, parries and clean hits fill it. When it is full, your next big spell surges.'],
  ['hex', 'Mix your pages', 'A used page needs a rest. Switch spells to keep the pressure up.'],
]
const tip = (title: string, text: string, art: string) => `
  <svg viewBox="-180 -180 1360 1360" aria-hidden="true"><circle class="rc-disc" cx="500" cy="500" r="640"/><circle class="rc-ring" cx="500" cy="500" r="640"/><circle class="rc-ticks" cx="500" cy="500" r="575"/>${art}</svg>
  <h2>${title}</h2><p>${text}</p>`
/** The rules of a duel, and between them the runes this player brings, drawn as they should be. */
const tipsFor = (pages: string[]) => TIPS.flatMap(([type, title, text], i) => {
  const { id, name, weave, text: about } = spellOf(pages[i % pages.length])
  return [
    tip(name, about, `<defs>${ink('rc-ink', weave)}</defs><g transform="translate(100 100) scale(.8)"><path class="rc-shape" d="${rune(id)}"/><path class="rc-trace" pathLength="100" stroke="url(#rc-ink)" d="${rune(id)}"/></g>`),
    tip(title, text, `<path class="rc-sign" transform="translate(212 212) scale(9)" d="${TYPE_ICON[type]}"/>`),
  ]
})

const ENDINGS = {
  win: { word: 'Victory', line: (name: string) => `${name} is beaten.` },
  lose: { word: 'Defeat', line: (name: string) => `${name} wins this one.` },
  draw: { word: 'Draw', line: (name: string) => `${name} fell together with you.` },
}
const ENDING_ART = {
  win: `<svg viewBox="-300 -150 600 300" aria-hidden="true"><path class="rc-rays" fill="#e8b04a" stroke="#0c0820" stroke-width="5" stroke-linejoin="round" d="${Array.from({ length: 24 }, (_, i) => {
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

const KEY = 'runeclash.settings'

function load(): Settings {
  let raw: Partial<Record<keyof Settings, unknown>> | null = null
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {} // blocked or broken storage: start fresh
  const level = (v: unknown, normal: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : normal)
  return {
    volume: level(raw?.volume, 0.8),
    music: level(raw?.music, 0.6),
    quality: (['low', 'medium', 'high'] as const).find((q) => q === raw?.quality) ?? 'auto',
    pace: ([0.8, 0.6] as const).find((p) => p === raw?.pace) ?? 1,
    lefty: raw?.lefty === true,
  }
}

// ---- screens ----

export function createScreens(root: HTMLElement, onSettings: (settings: Settings) => void, openBook: () => Promise<void>): Screens {
  const settings = load()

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
  const rivals = dialog('rivals', 'Rivals', '<ol class="rc-climb rc-list"></ol>')
  const pause = dialog('pause', 'Paused', `
    <div class="rc-list">
      <button type="button" class="rc-button rc-main" data-close autofocus>Back to the duel</button>
      <button type="button" class="rc-button" data-open="help">How to play</button>
      <button type="button" class="rc-button" data-open="settings">Settings</button>
      <button type="button" class="rc-button" data-open="leave">Leave the duel</button>
    </div>`)
  const leave = dialog('leave', 'Leave the duel?', `
    <p>You give up this duel. Your pages are safe.</p>
    <div class="rc-list">
      <button type="button" class="rc-button rc-main" data-close autofocus>Keep fighting</button>
      <button type="button" class="rc-button" data-leave>Leave</button>
    </div>`)
  const dialogs = { help, settings: options, rivals, pause, leave }
  const isOpen = () => Object.values(dialogs).some((d) => d.open)
  const closeAll = () => Object.values(dialogs).reverse().forEach((d) => d.close())

  function open(name: keyof typeof dialogs): void {
    dialogs[name].showModal()
    if (name === 'help') help.querySelector('.rc-body')!.scrollTop = 0
    if (name === 'rivals') rivals.querySelector<HTMLElement>('[data-first]')!.focus()
  }
  root.addEventListener('click', (event) => {
    const name = (event.target as Element).closest<HTMLElement>('[data-open]')?.dataset.open
    if (name) open(name as keyof typeof dialogs)
  })
  // Arrow keys walk through any list of buttons.
  root.addEventListener('keydown', (event) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key]
    const list = (event.target as Element).closest('.rc-list')
    if (!step || !list) return
    const buttons = [...list.querySelectorAll('button')]
    // The upright ladder is climbed from the bottom, so its first rung is the lowest.
    const flipped = event.key.length < 10 && getComputedStyle(list).flexDirection === 'column-reverse'
    buttons[(buttons.indexOf(event.target as HTMLButtonElement) + (flipped ? -step : step) + buttons.length) % buttons.length].focus()
    event.preventDefault()
  })

  const inputs = [...options.querySelectorAll('input')]
  const paint = () => {
    for (const input of inputs) {
      const value = settings[input.name as keyof Settings]
      if (input.type === 'radio') input.checked = input.value === String(value)
      else if (input.type === 'checkbox') {
        input.checked = settings.lefty
        input.parentElement!.querySelector('b')!.textContent = settings.lefty ? 'On' : 'Off'
      } else {
        const percent = Math.round(Number(value) * 100)
        input.value = String(percent)
        input.style.setProperty('--at', `${percent}%`)
        input.setAttribute('aria-valuetext', `${percent}%`)
        input.parentElement!.querySelector('output')!.textContent = percent ? String(percent) : 'Off'
      }
    }
  }
  paint()
  options.addEventListener('input', (event) => {
    const { name, value, checked } = event.target as HTMLInputElement
    if (name === 'quality') settings.quality = value as Settings['quality']
    else if (name === 'pace') settings.pace = Number(value) as Settings['pace']
    else if (name === 'lefty') settings.lefty = checked
    else settings[name as 'volume' | 'music'] = Number(value) / 100
    paint()
    try {
      localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {} // blocked or full: the choice still holds for this visit
    onSettings(settings)
  })

  const pauseButton = document.createElement('button')
  pauseButton.type = 'button'
  pauseButton.className = 'rc-pause-button'
  pauseButton.dataset.open = 'pause'
  pauseButton.setAttribute('aria-label', 'Pause')
  pauseButton.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M13 4H35L44 13V35L35 44H13L4 35V13Z"/><path d="M18 15V33M30 15V33"/></svg>'
  pauseButton.hidden = true
  root.append(pauseButton)
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.repeat || pauseButton.hidden || isOpen()) return
    event.preventDefault() // or the same key press would close it again
    open('pause')
  })
  let onLeave = () => {}
  leave.querySelector('[data-leave]')!.addEventListener('click', () => {
    closeAll()
    onLeave()
  })

  /**
   * Show a full screen until one of its choices is made. The chosen button may also sit in the rivals dialog.
   * until can take the screen down before that: then its reason is the answer.
   */
  function ask(name: string, label: string, html: string, until?: AbortSignal): Promise<string> {
    const el = document.createElement('section')
    el.className = `rc-screen rc-${name}`
    el.setAttribute('aria-label', label)
    el.innerHTML = html
    root.append(el)
    el.querySelector<HTMLElement>('[data-first]')!.focus({ preventScroll: true })
    return new Promise((resolve) => {
      const done = new AbortController()
      let reading = Promise.resolve()
      const answer = (choice: string) => {
        done.abort()
        closeAll()
        el.remove()
        resolve(choice)
      }
      until?.addEventListener('abort', () => reading.then(() => { if (!done.signal.aborted) answer(until.reason) }), { signal: done.signal })
      root.addEventListener('click', async (event) => {
        const button = (event.target as Element).closest<HTMLElement>('[data-choice]')
        if (!button) return
        if (button.dataset.choice === 'book') {
          el.hidden = true
          await (reading = openBook())
          el.hidden = false
          button.focus({ preventScroll: true })
          return
        }
        answer(button.dataset.choice!)
      }, { signal: done.signal })
    })
  }
  const button = (attributes: string, text: string, main = false) =>
    `<button type="button" class="rc-button ${main ? 'rc-main' : ''}" ${attributes}>${text}</button>`

  const brings = (book: string[]) => book.map(spellOf).map((s) => `
    <li class="rc-${s.type}">${icon(TYPE_ICON[s.type], 'rc-type')}<div><strong>${s.name}</strong><span><b>${s.weight === 'grand' ? `Grand ${s.type}` : cap(s.type)}</b><i>${s.weave.map((e) => icon(ELEMENT_ICON[e], '', ELEMENT_COLOR[e])).join('')}</i></span></div></li>`).join('')

  let together = false
  function drawClimb(beaten: number): void {
    rivals.querySelector('ol')!.innerHTML = RIVALS.map((r, i) => {
      const state = i < beaten ? 'beaten' : i === beaten ? 'next' : 'locked'
      const first = i === Math.min(beaten, RIVALS.length - 1) ? 'data-first' : ''
      const inside = `${bust(r, state === 'locked')}<strong>${state === 'locked' ? 'Unknown' : r.name}</strong><em>${{ beaten: 'Beaten', next: 'Next', locked: '' }[state]}</em>`
      return `<li class="rc-${state}" style="--i:${i}">${state === 'locked'
        ? `<div class="rc-rung">${inside}</div>`
        : `<button type="button" class="rc-rung" data-choice="${r.id}" ${first}>${inside}</button>`}</li>`
    }).join('')
  }

  return {
    settings,
    get paused() {
      return !pauseButton.hidden && !together && isOpen()
    },
    async menu({ beaten }: Progress) {
      drawClimb(beaten)
      const next = RIVALS.at(beaten)
      const id = await ask('title', 'Runeclash', `
        <h1>${LOGO}</h1>
        <div class="rc-list">
          <button type="button" class="rc-fight" data-first ${next ? `data-choice="${next.id}"` : 'data-open="rivals"'}>
            ${next ? bust(next) : icon(TYPE_ICON.strike)}<strong>Fight</strong> <span>${next ? next.name : 'Choose any rival'}</span></button>
          ${button('data-choice="friend"', 'Duel a friend')}
          <div class="rc-pair">
            ${button('data-open="rivals"', 'Rivals')}${button('data-choice="book"', 'Grimoire')}
            ${button('data-open="help"', 'How to play')}${button('data-open="settings"', 'Settings')}
          </div>
        </div>`)
      return id === 'friend' ? id : RIVALS.find((r) => r.id === id)!
    },
    lobby(friend, code, invited, pages) {
      const done = new AbortController()
      const back = button(`data-choice="back" ${invited ? 'data-first' : ''}`, 'Back')
      const asked = ask('lobby', 'Duel a friend', `
        <div class="rc-loading">
          <div class="rc-tip"></div>
          <div class="rc-bar" role="progressbar" aria-label="Waking the arena"><i></i></div>
          <p class="rc-waking" role="status"></p>
          <div class="rc-list">${invited ? '' : button('data-copy data-first', 'Copy the link', true)}${back}</div>
        </div>
        <h1>Duel a friend</h1>
        <div class="rc-panel">
          ${invited ? `<p>You are joining duel <b class="rc-code">${code}</b></p>` : `
          <label>Send your friend this link<input class="rc-link" readonly></label>
          ${button('data-copy data-first', 'Copy the link', true)}
          <p class="rc-local" hidden>This link only works on this computer. To let others on your Wi-Fi in, start the game with <b>npm run play</b>.</p>
          <p>or tell them the code <b class="rc-code">${code}</b></p>`}
          <p class="rc-status" role="status"></p>
        </div>
        ${invited ? '' : `
        <form class="rc-panel"><label>Did a friend send you a code?<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"></label>
          <button class="rc-button">Join</button><p class="rc-wrong" role="alert"></p></form>`}
        <div class="rc-list">${back}</div>`, done.signal)
      const el = root.querySelector('.rc-lobby')!
      const link = el.querySelector<HTMLInputElement>('.rc-link')
      let asleep: boolean | null = null
      friend.changed = () => {
        if (friend.theirs || friend.over.aborted) return done.abort('')
        if (asleep !== (asleep = friend.status === null)) {
          el.classList.toggle('rc-asleep', asleep)
          ;[...el.querySelectorAll<HTMLElement>('[data-first]')].find((b) => b.offsetParent)?.focus({ preventScroll: true })
        }
        el.querySelector('.rc-status')!.textContent = friend.status
        if (!link) return
        link.value = `${friend.home ?? location.origin}${location.pathname}#duel=${code}`
        el.querySelector<HTMLElement>('.rc-local')!.hidden = friend.home !== null
      }
      friend.changed()

      const tips = tipsFor(pages)
      const first = Math.floor(Math.random() * tips.length)
      let seconds = 0
      const load = () => {
        if (!asleep) return void (seconds = 0)
        if (seconds % TIP === 0) el.querySelector('.rc-tip')!.innerHTML = tips[(first + seconds / TIP) % tips.length]
        // Nobody can tell how far the relay is, so the bar follows the usual minute and slows down towards the end.
        el.querySelector<HTMLElement>('.rc-bar i')!.style.width = `${100 - 100 * Math.exp(-seconds / 25)}%`
        const news = !navigator.onLine ? 'You are offline. Check your connection.'
          : seconds < 90 ? 'The arena sleeps when nobody duels. Waking it takes about a minute.' : 'The arena is slow to wake today. Still trying…'
        const line = el.querySelector('.rc-waking')!
        if (line.textContent !== news) line.textContent = news // or screen readers would say it every second
        seconds++
      }
      load()
      const timer = setInterval(load, 1000)

      for (const copy of el.querySelectorAll<HTMLButtonElement>('[data-copy]')) copy.addEventListener('click', async () => {
        // Phones share it straight into a chat. Browsers offer neither this nor the clipboard on a plain Wi-Fi address.
        if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: 'Runeclash', text: 'Duel me!', url: link!.value }).catch(() => {})
        link!.select()
        const copied = await (navigator.clipboard?.writeText(link!.value).then(() => true, () => false) ?? document.execCommand('copy'))
        copy.textContent = copied ? 'Copied' : 'Copy the marked link above'
      })
      el.querySelector('form')?.addEventListener('submit', (event) => {
        event.preventDefault()
        const other = codeIn(el.querySelector<HTMLInputElement>('[name="code"]')!.value)
        if (other && other !== code) done.abort(other)
        else el.querySelector('.rc-wrong')!.textContent = other ? 'That is your own code.' : 'A code has five letters or digits. It never has I, O, 0 or 1.'
      })
      return asked.finally(() => clearInterval(timer))
    },
    meet(friend, progress) {
      const done = new AbortController()
      const asked = ask('versus rc-friendly', 'Your friend is here', `
        <div class="rc-intro">${bust({ id: 'friend' })}<div><h1>Your friend</h1><p role="status"></p></div></div>
        <div class="rc-brings"><h2>What they bring</h2><ul></ul></div>
        <div class="rc-list">${button('data-ready data-first', 'Ready', true)}${button('data-choice="book"', 'Change pages')}${button('data-open="help"', 'How to play')}${button('data-choice="back"', 'Leave')}</div>`, done.signal)
      const el = root.querySelector('.rc-friendly')!
      const ready = el.querySelector<HTMLButtonElement>('[data-ready]')!
      let shown = ''
      friend.changed = () => {
        if (friend.over.aborted || friend.duel) return done.abort('')
        const theirs = friend.theirs!
        el.querySelector('.rc-intro p')!.textContent = theirs.ready ? 'Ready, and waiting for you.' : 'Still choosing their pages.'
        if (shown !== theirs.book.join()) el.querySelector('ul')!.innerHTML = brings(theirs.book)
        shown = theirs.book.join()
      }
      friend.changed()
      ready.addEventListener('click', () => {
        ready.textContent = 'Waiting…'
        ready.disabled = el.querySelector<HTMLButtonElement>('[data-choice="book"]')!.disabled = true
        friend.show({ book: progress.equipped, ready: true })
      })
      return asked
    },
    async notice(text) {
      await ask('notice', text, `<p class="rc-line" role="alert">${text}</p><div class="rc-list">${button('data-choice="ok" data-first', 'Back to the title', true)}</div>`)
    },
    async versus(rival) {
      await ask('versus', `Your rival: ${rival.name}`, `
        <div class="rc-intro">${bust(rival)}<div><h1>${rival.name}</h1><p>${rival.line}</p></div></div>
        <div class="rc-brings">
          <h2>What to expect</h2>
          <ul>${brings(rival.book)}</ul>
        </div>
        <div class="rc-list">${button('data-choice="duel" data-first', 'Duel', true)}${button('data-choice="book"', 'Change pages')}</div>`)
    },
    async result(outcome, name, { seconds, parries, perfects }, withFriend) {
      const { word, line } = ENDINGS[outcome]
      const fact = (value: string | number, name: string) => `<div><dt>${name}</dt><dd>${value}</dd></div>`
      const again = (main: boolean) => button(`data-choice="again" ${main ? 'data-first' : ''}`, main && !withFriend ? 'Try again' : 'Fight again', main)
      const on = (main: boolean) => button(`data-choice="ladder" ${main ? 'data-first' : ''}`, main ? 'Continue' : 'Back to the title', main)
      return (await ask(`result rc-${outcome}`, word, `
        <div class="rc-ending">${ENDING_ART[outcome]}<h1>${word}</h1></div>
        <p class="rc-line">${line(name)}</p>
        <dl class="rc-facts">${fact(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, 'Time')}${fact(parries, 'Parries')}${fact(perfects, 'Perfect runes')}</dl>
        <div class="rc-list">${outcome === 'win' && !withFriend ? on(true) + again(false) : again(true) + on(false)}</div>`)) as Next
    },
    inDuel(on, leaving, shared = false) {
      closeAll()
      together = shared
      pause.querySelector('h2')!.textContent = shared ? 'The duel goes on' : 'Paused'
      pauseButton.hidden = !on
      onLeave = leaving
    },
  }
}
