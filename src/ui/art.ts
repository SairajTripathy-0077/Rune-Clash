// The painted pictures in public/art: who is in them, and what is said about them.

/** src: 1920x1080. tall: 1080x1920, for phones held upright. focus: what must stay visible, as a CSS object-position. */
export type Art = { id: string; src: string; tall: string; focus: string; title: string; line: string }
const art = (id: string, title: string, line: string, focus = '60% 40%'): Art => ({ id, src: `${import.meta.env.BASE_URL}art/${id}.webp`, tall: `${import.meta.env.BASE_URL}art/${id}-tall.webp`, focus, title, line })

/** One for the start, one for each chapter, by the id of its rival. */
export const ARTS: Record<string, Art> = Object.fromEntries([
  art('ninth', 'The ninth apprentice', 'Eight came before you. Isaura burned the words out of every one.'),
  art('isaura', 'Isaura Nine', 'She burned them to save them. She has never said so aloud.'),
  art('pip', 'Pip Tallow', 'He can’t read his own pages. He throws them anyway.'),
  art('marrow', 'Sister Marrow', 'Whoever reads her missing page stops sleeping.'),
  art('quill', 'Quill Hastings', 'He knows how the story ends. He never gets that far.'),
  art('ondine', 'Ondine Vell', 'A curse did not take her voice. The last page did.'),
  art('corvane', 'Lord Corvane', 'Everything has a price. The truth costs a little more.'),
  art('bramm', 'Bramm the Late', 'He came too late that night, and brought the roof down trying.'),
  art('vesper', 'Archmage Vesper', 'She tore the book apart to keep something asleep.'),
  art('page', 'The Last Page', 'It has read every word you ever cast.'),
].map((a) => [a.id, a]))

/** For an <img>: the tall picture on upright phones, the wide one everywhere else. */
export const picture = ({ src, tall, focus }: Art, cls = '') =>
  `<picture class="ui-art ${cls}"><source media="(max-aspect-ratio: 4/5)" srcset="${tall}"><img src="${src}" alt="" decoding="async" style="object-position:${focus}"></picture>`
