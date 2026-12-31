// The story of the ninth apprentice: chapters, speakers and every line spoken before and after a battle.
// Kept secrets, checked in tests/story.test.ts: the echoes carry one sentence between them, Quill never finishes his,
// and Vesper never says its last word until it does the damage.
import type { Line } from './types.ts'

export const CHAPTERS: { title: string; learned: string }[] = [
  { title: 'The first lesson', learned: 'You did not burn. Isaura Nine was as surprised as you were.' },
  { title: 'Smoke in the yard', learned: 'Echoes are all that is left of Isaura’s eight apprentices. Also, you have a friend.' },
  { title: 'Lights out', learned: 'Tobin read one line for nineteen nights. Sister Marrow still brings him water.' },
  { title: 'Overdue', learned: 'Quill copied half of the last page. He hasn’t finished a sentence since.' },
  { title: 'High water', learned: 'No curse took Ondine’s voice. The last page did. It said it was only borrowing.' },
  { title: 'Everything has a price', learned: 'Archmage Vesper tore the great book on purpose, and told nobody why.' },
  { title: 'No roof, nice view', learned: 'If the words go home to their page, the apprentices might come home too.' },
  { title: 'The ninth hook', learned: 'Isaura burned the words, to save the children. She kept their coats brushed.' },
  { title: 'Forty-one steps', learned: 'Vesper kept back the last word for eleven years, and then said it to be kind.' },
  { title: 'The last word', learned: 'The thing in the book is yours now. It makes an excellent bookmark.' },
]

export const SPEAKERS: Record<string, string> = {
  you: 'You', echo: 'Echo', page: 'The Last Page',
  pip: 'Pip Tallow', marrow: 'Sister Marrow', quill: 'Quill Hastings', ondine: 'Ondine Vell',
  corvane: 'Lord Corvane', bramm: 'Bramm the Late', isaura: 'Isaura Nine', vesper: 'Archmage Vesper',
}

const says = (who: string) => (text: string): Line => ({ who, text })
const [tell, you, echo, page] = ['', 'you', 'echo', 'page'].map(says)
const [pip, marrow, quill, ondine] = ['pip', 'marrow', 'quill', 'ondine'].map(says)
const [corvane, bramm, isaura, vesper] = ['corvane', 'bramm', 'isaura', 'vesper'].map(says)

export const STORY: Record<string, { before: Line[]; after: Line[] }> = {
  'prologue': {
    before: [
      isaura('Good morning, Ninth. This will hurt less if you block.'),
    ],
    after: [
      tell('The smoke clears. Your sleeve is on fire. The rest of you isn’t.'),
      you('I’m still here.'),
      isaura('So you are. How unusual.'),
      isaura('Please hang your coat on the ninth hook. The first eight are taken.'),
      tell('You count seven coats, brushed and buttoned. The seventh hook is bare. You don’t mention it.'),
      isaura('Our great book was torn, years ago. My colleagues each kept some pages, and they won’t share.'),
      isaura('A page has to be won. So do win them, if it isn’t too much trouble.'),
      isaura('And if a page ever speaks to you, come to me. At once. Please.'),
      tell('She says please the way other people say run.'),
    ],
  },

  // ---- 1: read me slowly ----
  'pip-1': {
    before: [
      tell('The yard, at dusk. Somebody in a pointed hat stands by the pump, counting.'),
      echo('…ninety-one… ninety-two…'),
      tell('You can see the pump right through them.'),
    ],
    after: [
      echo('…read me slowly…'),
      tell('It comes apart, like breath on a window.'),
      pip('Has it gone? I’ve been in this barrel since breakfast. It was counting, so I hid. It seemed polite.'),
    ],
  },
  'pip-2': {
    before: [
      tell('Next evening it’s back at the pump. Now it is tall, thin and covered in ink.'),
      pip('That’s Quill’s face, from the archive! An echo wears whoever it saw last. I read that somewhere.'),
      pip('Then I set fire to it. By accident.'),
    ],
    after: [
      echo('…ninety-nine… a hundred… nobody…'),
      you('It isn’t haunting us. It’s playing hide and seek.'),
      pip('That’s one of Miss Nine’s apprentices. She burned all eight. Everyone knows that.'),
      pip('Nobody told me they were still playing.'),
    ],
  },
  'pip-3': {
    before: [
      quill('Oh, good, a person, I was just on my way to…'),
      quill('You’ve been listening to that thing in the yard, haven’t you, and if it said any words then you mustn’t…'),
      you('Mustn’t what?'),
      quill('There isn’t time, I’m late for the… just duel me, it’s quicker than…'),
      tell('He looks as if one good hit would finish him. After last night, so do you.'),
    ],
    after: [
      quill('Well, that was very nearly a whole…'),
      quill('Listen, whatever it tells you, never, ever read it out to the…'),
      tell('He looks at something behind you, and runs. There is nothing behind you.'),
      pip('He’s left his sandwich. He only had two bites.'),
    ],
  },
  'pip': {
    before: [
      pip('I’ve got something to show you! Pages! Proper ones, from the great book!'),
      you('Where did you find them?'),
      pip('Under the stairs. I was hiding. Not from anything. Just in general.'),
      pip('This one’s fire. This one’s a wall. And this one I can’t read, because there’s nothing on it.'),
      tell('It’s a narrow strip, torn along both edges. It is blank, and a little warm.'),
      you('You could take your coat off, if you’re hot.'),
      pip('It’s my brother’s. I’m growing into it.'),
      pip('You have to win the pages. It’s the rule. I looked it up before I burned the rule book.'),
      pip('I should warn you, it’s my first week. I’ve no idea what I’m about to do. So nor have you!'),
    ],
    after: [
      pip('That was the best thing that’s ever happened to me! Have I still got eyebrows?'),
      you('One.'),
      pip('Take the pages. Take the blank one too. It keeps looking at me.'),
      pip('I could come with you. I could write down what the echoes say.'),
      you('You set fire to your notes.'),
      pip('Only the first lot.'),
      tell('He writes: ONE. READ ME SLOWLY. Then he blows on it, to be safe.'),
    ],
  },

  // ---- 2: read me kindly ----
  'marrow-1': {
    before: [
      tell('The infirmary has twelve beds, all neatly made. Somebody is sitting up in the last one.'),
      pip('That’s me. Why is that me?'),
      you('You came in this morning, about your eyebrow. It must have seen you.'),
    ],
    after: [
      echo('…read me kindly…'),
      pip('Two. Read me kindly. That’s nice, isn’t it? It’s only asking.'),
      you('Yes. But what’s asking?'),
    ],
  },
  'marrow-2': {
    before: [
      tell('Three in the morning. The echo has a nurse’s face now, and is going from bed to bed.'),
      echo('…is it morning…'),
      you('Not yet.'),
    ],
    after: [
      echo('…not tired… not tired… is it morning…'),
      you('Nearly.'),
      tell('It lies down, and is gone. There’s a glass of water by the bed. Somebody poured it tonight.'),
    ],
  },
  'marrow-3': {
    before: [
      pip('Practise with me! They keep the mana out of here, so the patients can rest. It’s perfect!'),
      you('Why is it perfect?'),
      pip('I can’t set fire to much. And I brought sandwiches.'),
      pip('If I win, you have to say I’m good. And mean it.'),
    ],
    after: [
      you('You’re good.'),
      pip('But I lost!'),
      you('You lasted twice as long as last time.'),
      pip('You meant that. You actually meant it. I’m writing that down as well.'),
    ],
  },
  'marrow': {
    before: [
      marrow('Sit. Tongue out. You’re not sleeping, are you?'),
      you('Not much.'),
      marrow('Nor did Tobin. The second one. He sat in that bed for nineteen nights, reading one line.'),
      marrow('I can mend bones and burns, and most broken hearts. I couldn’t mend one line.'),
      you('And Miss Nine?'),
      marrow('Did what I couldn’t. Ask her about it. Nobody does.'),
      marrow('I have pages for you, and one I would rather keep. Whoever reads it stops sleeping.'),
      you('I have to win all of them.'),
      marrow('Then win. I’ll warn you, child, I have never once been the first to sit down.'),
    ],
    after: [
      marrow('Well. Look at that. I’m sitting down.'),
      marrow('Take it, then. It’s gone blank. That’s no comfort. It means the words are somewhere else.'),
      you('Where?'),
      marrow('Think about that. Then stop thinking about it, and sleep.'),
      tell('She fills a clean glass, and puts it beside the last bed.'),
      pip('But there’s nobody in that bed.'),
      marrow('I know that, Mr Tallow.'),
    ],
  },

  // ---- 3: do not stop in the middle ----
  'quill-1': {
    before: [
      tell('The archive goes further down than the academy goes up. Lord Corvane is on a ladder, among the books.'),
      pip('My lord? You’re not standing on the ladder. You’re just near it.'),
      echo('…overdue… overdue…'),
    ],
    after: [
      echo('…do not stop in the middle…'),
      pip('Three. Do not stop in the middle. That’s just good advice.'),
      tell('Somewhere between the shelves, somebody drops a cup.'),
    ],
  },
  'quill-2': {
    before: [
      pip('There’s Quill! We can give him back his sandwich.'),
      echo('…do not stop…'),
      you('That isn’t Quill. That was nearly a whole sentence.'),
    ],
    after: [
      echo('…only came… to bring it back…'),
      tell('It holds out a library book. The name inside is Hester. You try to take it, and there’s no book.'),
      pip('She was returning a book. That’s all she did. She was returning a book.'),
    ],
  },
  'quill-3': {
    before: [
      tell('At night the shelves whisper. Tonight they do it in two voices.'),
      echo('…lend… lend…'),
      echo('…look up…'),
      you('One at a time, please.'),
      tell('To your surprise, they queue.'),
    ],
    after: [
      pip('Two more! How many are there?'),
      you('Eight hooks. Eight echoes.'),
      pip('I don’t like that sum.'),
    ],
  },
  'quill': {
    before: [
      quill('You shouldn’t be down here, it’s nearly dark, and I haven’t even…'),
      tell('His desk is deep in letters. Every one of them breaks off before the end.'),
      you('You copied the last page. Before it was torn.'),
      quill('Only half of it, I stopped right in the…'),
      quill('It’s such a lonely little sentence, you see, it takes you by the hand, and at the end of it…'),
      you('What’s at the end?'),
      quill('I can’t tell you how it ends, because saying how it ends is exactly how it…'),
      quill('Eleven years, and I haven’t finished a letter, or a supper, or one single…'),
      pip('He never gets to the end of the list, either.'),
      quill('And now you’ll want my pages, and you won’t stop, nobody ever stops, so I suppose we’ll have to…'),
    ],
    after: [
      quill('Take them, but promise me, when you have the whole of it in front of you, leave out the…'),
      you('Leave out the what?'),
      quill('The last… it’s the last…'),
      tell('He tries. You can see him try. Then he puts his hand over his own mouth.'),
      you('It’s all right. You don’t have to finish.'),
      quill('Nobody’s ever said that to me, they always want to know what I was going to…'),
      tell('Pip gives him his sandwich back. He eats almost all of it.'),
    ],
  },

  // ---- 4: lend me your voice ----
  'ondine-1': {
    before: [
      tell('The great hall flooded years ago. Everybody has been too polite to mention it.'),
      pip('Sister Marrow is standing on the water. Is that a medical thing?'),
      echo('…hold my shoes…'),
    ],
    after: [
      echo('…lend me your voice…'),
      pip('Four. Lend me your…'),
      tell('Pip’s mouth goes on moving. For a moment, nothing comes out of it.'),
      pip('…voice. Sorry. Frog in my throat.'),
    ],
  },
  'ondine-2': {
    before: [
      tell('The echo has a new face, a sad one. Its lips move without a sound.'),
      pip('That’s Ondine Vell. She had the best voice in the academy. Now she has a slate.'),
    ],
    after: [
      echo('…only wanted… to hear her sing…'),
      tell('A small pair of shoes stands on the stairs, just above the water. Inside is a name: Ives.'),
      pip('They’re the same size as mine.'),
    ],
  },
  'ondine-3': {
    before: [
      marrow('I come on Thursdays, to look at Ondine’s throat. There is nothing wrong with Ondine’s throat.'),
      marrow('You lean on warnings, child. Ondine won’t give you any. So today, nor will I.'),
      marrow('No marks. Watch my hands. And not one word.'),
    ],
    after: [
      marrow('Better. You look at people when they’re quiet. Hardly anybody does.'),
      pip('Can I talk now?'),
      marrow('You never stopped, Mr Tallow.'),
    ],
  },
  'ondine': {
    before: [
      tell('Ondine sits on the stairs with a slate on her knees. She writes fast, and wipes it with her sleeve.'),
      ondine('You are the ninth. You are taller than the fourth.'),
      pip('Is it true you were hexed?'),
      ondine('People like a curse. A curse is somebody’s fault.'),
      ondine('Here is what happens. I find a strip of paper in a song book. Four words. I sing them.'),
      ondine('It says lend. So I think it means to give it back.'),
      ondine('Ives sits at the back, to listen. The words go out of me and into him. I can’t even shout.'),
      you('I’m sorry.'),
      ondine('Now I fight you. I am not angry. I want to see if you listen.'),
    ],
    after: [
      ondine('You listen. Good. Then listen to this.'),
      ondine('That day Isaura comes running. I see her face. It is not the face people tell you about.'),
      you('What was it like?'),
      ondine('Years I look for the word. I have no word.'),
      pip('You can borrow one of mine. Oh. No. Sorry. I didn’t mean…'),
      ondine('I am laughing. This is what it looks like.'),
    ],
  },

  // ---- 5: to the very last word ----
  'corvane-1': {
    before: [
      tell('Lord Corvane’s vault. Everything has a neat white price on it. So does the spider.'),
      pip('Miss Nine! We were just looking! We weren’t even looking!'),
      tell('Isaura Nine doesn’t turn round. The lamp behind her shines straight through her.'),
    ],
    after: [
      echo('…to the very last word…'),
      pip('Five. To the very last word.'),
      you('It had her face. So Miss Nine was here.'),
      pip('Shopping? Miss Nine? I bet the prices went down by themselves.'),
    ],
  },
  'corvane-2': {
    before: [
      tell('Lord Corvane stands at an empty shelf, counting coins that aren’t there.'),
      echo('…one… two… three…'),
      pip('That’s not him. He’d never stop at three.'),
    ],
    after: [
      echo('…will pay it back… honest…'),
      tell('There’s a label on the empty shelf: Three coppers, lent to Dunstan.'),
      you('He never crossed it out.'),
    ],
  },
  'corvane-3': {
    before: [
      corvane('Ladies and gentlemen! One mana storm, freshly caught! Front row two silver, back row three.'),
      pip('Why is the back row more?'),
      corvane('You’ll see. Cast all you like, dear duellists. The storm gives mana away. It pains me to watch.'),
      ondine('He pays me for this. I would do it for nothing. Don’t tell him.'),
    ],
    after: [
      ondine('You are soaked. You are good. So am I.'),
      pip('I was in the front row! I owe him for the ticket until I’m forty!'),
      corvane('Do visit the vault, Ninth. I have something that isn’t on the shelves.'),
    ],
  },
  'corvane': {
    before: [
      corvane('Welcome! Touch nothing you can’t afford. That one, don’t even look at.'),
      you('Miss Nine was here.'),
      corvane('Every autumn. She asks me who tore the great book. I name my price. She goes home.'),
      you('What’s the price?'),
      corvane('Seven coats. Old ones, much brushed. I collect what people can’t bear to part with.'),
      pip('That’s horrible.'),
      corvane('It is excellent business, boy.'),
      tell('Pip pulls his own coat shut, and holds it.'),
      corvane('From you, Ninth, I’ll take a duel. Give me all you’ve got. You’ll have it back, with interest.'),
    ],
    after: [
      corvane('Good heavens. I seem to have made a loss. How draughty it feels.'),
      corvane('Very well. It wasn’t thieves. It wasn’t moths. Vesper tore that book.'),
      corvane('On purpose, in one night, in tears. Then gave us each a piece, and begged us not to ask.'),
      you('Does Miss Nine know?'),
      corvane('My dear customer, how could she? She never paid.'),
      tell('He hears himself say it. He reaches up, and turns Dunstan’s label to the wall.'),
    ],
  },

  // ---- 6: and when you look up ----
  'bramm-1': {
    before: [
      tell('Bramm’s tower has stairs, a door and a bell. It no longer has a roof.'),
      you('Archmage? What are you doing up here?'),
      echo('…up… up…'),
    ],
    after: [
      echo('…and when you look up…'),
      tell('You both look up. You can’t help it. There is a great deal of sky, and it seems to be waiting.'),
      pip('Six. I didn’t like six.'),
    ],
  },
  'bramm-2': {
    before: [
      tell('Bramm the Late stands on the last roof beam. He weighs as much as a horse. The beam doesn’t bend.'),
      pip('And the real one has a bird’s nest on his head. With a bird in it.'),
      echo('…can see my house…'),
    ],
    after: [
      echo('…that one… with the blue door…'),
      tell('Far down in the town there is a blue door. Somebody has left a lamp burning beside it.'),
      pip('It’s scratched into the beam here. “Lark was here.” Somebody’s still waiting for Lark.'),
      you('Then we’re getting them back, Pip. All of them.'),
    ],
  },
  'bramm-3': {
    before: [
      corvane('There you are! One ticket, one chair, some weather. With interest, that’s four hundred.'),
      pip('I’ve got a button.'),
      tell('The tower groans. A stone slides past you, and takes a long time to land.'),
      corvane('Let’s settle this quickly. I am insured. The floor isn’t.'),
    ],
    after: [
      corvane('Paid in full. Now come down from here, both of you. Quickly. Mind the third step.'),
      you('You climbed all this way for a ticket?'),
      corvane('I climbed up to two customers on a falling tower. Kindly don’t tell anyone.'),
    ],
  },
  'bramm': {
    before: [
      tell('You find the real Bramm where the roof used to be. You ask if he’s asleep. You wait. You eat lunch.'),
      bramm('No.'),
      you('What happened to the roof?'),
      bramm('Mind the bird. She’s got eggs.'),
      bramm('Vesper sent a note. Something is talking in the book. Come now. Bring the big spells.'),
      bramm('I finished my tea.'),
      bramm('When I got here, the book was in bits and Vesper was on the floor. I tried to seal it anyway.'),
      bramm('Brought the sky down. Took the roof with it. Too late. The bits were all over the school by then.'),
      bramm('It was good tea. I haven’t had any since.'),
      you('Can the eight come back?'),
      bramm('Hm. Ask me with your hands up. I think better in a fight.'),
    ],
    after: [
      bramm('Maybe.'),
      pip('Maybe what?'),
      bramm('Words want to go home. Put them all back in their page, and they might let go of the children.'),
      you('And then the page is whole again.'),
      bramm('Yes. That’s the bad half.'),
      bramm('Odd one, Vesper. Taught me nine years. Never once said “you”. Always thought it was manners.'),
    ],
  },

  // ---- 7: from the page ----
  'isaura-1': {
    before: [
      tell('The burned classroom. Black walls, black desks, and by the door seven coats without a speck of ash.'),
      tell('Pip is standing at the back. Pip is also standing next to you.'),
      pip('It saw me last. I come here sometimes. I should have told you.'),
    ],
    after: [
      echo('…from the page…'),
      pip('Seven. That’s Odo. He’s my brother. This is his coat.'),
      pip('I was meant to be the ninth. I knocked, to get him back. Then I heard her coming, and I ran.'),
      you('I’m glad you ran. I’d never have met you.'),
    ],
  },
  'isaura-2': {
    before: [
      tell('Isaura Nine sits at the front of the class. She has no shadow.'),
      echo('…one more minute… please… nearly finished…'),
    ],
    after: [
      echo('…don’t cry, Miss…'),
      tell('It puts out a hand, as if to somebody’s face. Then there is only the desk.'),
      pip('That’s him. That’s just what he’d say.'),
      you('Miss Nine was the last thing he saw, Pip. And she was crying.'),
    ],
  },
  'isaura-3': {
    before: [
      quill('Don’t go in to her, you have seven of them already, and if you get the…'),
      bramm('He means stop.'),
      quill('I was getting to the…'),
      you('I have to ask her what happened.'),
      bramm('I was late once. Not today.'),
    ],
    after: [
      bramm('Hm. On time. Made no difference.'),
      quill('If she asks how many words you’ve heard, tell her the truth, she’s had enough of people…'),
      bramm('Lying. He means lying.'),
    ],
  },
  'isaura': {
    before: [
      isaura('Good evening, Ninth. I believe you’ve met my class.'),
      isaura('I asked you to come to me if a page spoke. How many words have you heard?'),
      you('Twenty-nine.'),
      isaura('Twenty-nine. Forgive me. I need to hold on to this desk.'),
      isaura('I sent them out for my pages. Each came back with a few words that weren’t theirs.'),
      isaura('Such words grow. First they take the name, then the face. So I burned them out, as fast as I could.'),
      isaura('Every time I was faster. Every time, there was only an echo left.'),
      you('Then why take a ninth?'),
      isaura('You knocked. So I taught you to block before I taught you anything else.'),
      isaura('I hoped you might be the first one I couldn’t hurt.'),
      isaura('Now hold still, please. There are twenty-nine words in you, and I have to get them out.'),
    ],
    after: [
      isaura('You’re still here.'),
      you('I’m still here.'),
      isaura('And nothing has taken hold. Of course. You only heard them. You never read them aloud.'),
      you('Vesper tore the book on purpose. If we mend the page, your class might come back.'),
      isaura('Vesper knew what it was. Vesper knew, and let me send eight children to look for it.'),
      tell('She walks to the hooks, and straightens a coat that was already straight. Then she sees Pip’s.'),
      isaura('That is Odo’s coat, Mr Tallow. It wants brushing. May I?'),
    ],
  },

  // ---- 8: I will be ----
  'vesper-1': {
    before: [
      tell('Vesper’s stairs. At the top, somebody in a pointed hat is knocking on a door of polished brass.'),
      pip('That’s the face from the yard! The very first one! So whose is it?'),
      you('Her own. She saw herself in the door. Nobody opened it, so she never saw anyone else.'),
    ],
    after: [
      echo('…Archmage… are you awake…'),
      tell('Behind the door, somebody is holding their breath.'),
      pip('That’s Sunniva. Miss Nine told me all their names. Wren’s the one in the yard, who counts.'),
      you('Then it’s Sunniva she’s been looking for.'),
    ],
  },
  'vesper-2': {
    before: [
      tell('Next night, the echo on the stairs has the Archmage’s face.'),
      you('So the door did open. After we’d gone.'),
      pip('Good. That’s good. It’s just so late.'),
    ],
    after: [
      echo('…I will be…'),
      pip('Eight! That’s all of them! And I’ve got them in order, look, they join up!'),
      pip('Read me slowly, read me kindly, do not stop in the middle, lend me your voice'),
      pip('to the very last word, and when you look up from the page, I will be…'),
      tell('All the candles on the stairs lean towards him.'),
      pip('Be what? There’s a word missing. “Here”, I expect. That would be nice.'),
      quill('Pip, close the notebook, please, and whatever you do, don’t try to guess the…'),
      you('It was never eight messages. It was one.'),
      pip('I wrote it all down. I was so careful.'),
    ],
  },
  'vesper-3': {
    before: [
      isaura('May I ask you something, Ninth? Please don’t go in.'),
      isaura('I’ve done the sum. I would rather keep one than win back eight. I’m not proud of it.'),
      you('They’re still here, Miss Nine. Somebody has to open the door.'),
      isaura('Then I’m afraid I’m in your way. Do be quick. I think the stairs are coming down.'),
    ],
    after: [
      isaura('You block beautifully. I wish I’d never taught you.'),
      isaura('No. I don’t wish that at all.'),
      isaura('Go on up. I’ll be right behind you. I have finished sending people.'),
    ],
  },
  'vesper': {
    before: [
      vesper('Forty-one steps. Sunniva always ran them. Come in. That door should have been open long ago.'),
      you('You tore the book.'),
      vesper('It read itself to me, at night. I got as far as the last word, and I tore it to pieces.'),
      isaura('And you watched me send them out to find it.'),
      vesper('I hid the pieces, and told nobody why. I thought a secret would be safer than the truth.'),
      vesper('It was eight children less safe.'),
      tell('Nobody says anything. Isaura’s sleeve is smoking.'),
      you('There’s a word missing at the end.'),
      vesper('I have it here, in my head. I haven’t said it in eleven years. Without it, the page can’t wake.'),
      you('Then the others can go home. It’s safe.'),
      vesper('A sound plan. I had one of those, once. I shall need to be convinced.'),
    ],
    after: [
      tell('The last strips slide into the book. You read the words out, and one by one the ink comes back.'),
      you('“…when you look up from the page, I will be.” And there it stops. That’s all of it.'),
      tell('On the stairs, eight echoes lift their heads.'),
      isaura('It’s working. Oh, it’s working.'),
      vesper('There is a thing I never told them. Not one of them. I’ll not be late with it again.'),
      vesper('I am so proud of you.'),
      quill('Vesper, that was the… that was the last…'),
      tell('At the bottom of the page there’s a new word. It is still wet.'),
      page('You.'),
    ],
  },

  // ---- 9: you ----
  'last-1': {
    before: [
      page('Thank you. That was beautifully read.'),
      tell('It says so with Vesper’s mouth. Vesper isn’t using it any more.'),
      page('“When you look up from the page, I will be you.” I did say. Nobody listens to the end.'),
      tell('The echoes come up the stairs. They have given all their words back, and still they come.'),
      echo('…no… ninth… echo…'),
      you('They’re not guarding it. They’re trying to keep me out.'),
      you('I’m not leaving without you. Any of you.'),
    ],
    after: [
      echo('…stubborn…'),
      echo('…just like Miss…'),
      isaura('I heard that, Wren.'),
      tell('They step aside. Then, one by one, they line up behind you.'),
    ],
  },
  'last-2': {
    before: [
      tell('Mana pours out of the open book, and howls round the tower.'),
      page('This one is so tired. Eleven years of holding its tongue. I’ll want a younger one next.'),
      pip('Let go of them! I’m warning you! I’ve got a notebook!'),
      page('I know, Pip. You wrote me down so neatly.'),
      you('Vesper, if you can hear me: this will hurt less if you block.'),
    ],
    after: [
      tell('It lets go of Vesper, who slides to the floor like a coat off a hook.'),
      vesper('Eleven years. And I said it to be kind.'),
      you('Was it true?'),
      vesper('Yes.'),
      quill('It can’t be unsaid, a finished sentence is finished, unless somebody…'),
      pip('Unless somebody what? Quill, please! Just this once!'),
      quill('Unless somebody goes on writing, so hold it still for me, I only need two more…'),
      corvane('“Lend me your voice”, it says. A loan! Make it yours, Ninth, and you can call it in. With interest.'),
      tell('Quill takes the pen from behind his ear. The page turns round, and looks at you.'),
    ],
  },
  'last': {
    before: [
      tell('It has no face. It tries Pip’s. It tries Isaura’s. Then it finds yours, and stops looking.'),
      page('I’m still here.'),
      tell('It’s your voice. It’s your very first morning.'),
      page('I know your book. I was there between the pages, each time you won one.'),
      page('There were eight before you. They were only practice.'),
      ondine('We are all here. Even Bramm is here. Bramm is early.'),
      pip('I’m right behind you! Well, quite far behind you! But I’m not hiding!'),
      page('Be kind, Ninth. Read me to the end.'),
      you('I’ve read the end. It needs work.'),
    ],
    after: [
      quill('There. Two more letters. “I will be yours.” Full stop.'),
      page('That isn’t what I… that isn’t how it…'),
      you('You’re mine now. Give back every voice you borrowed. Then you can be my bookmark.'),
      ondine('Oh! That’s me! I had such a clever line saved up for this, and I’ve forgotten every word of it!'),
      tell('“A hundred!” shouts somebody down in the yard. “Miss Nine? Why is everybody crying?”'),
      isaura('Wren. Tobin. Hester. Ives. Dunstan. Lark. Odo. Sunniva. Your coats are where you left them.'),
      tell('“Mine isn’t,” says Odo. “Pip, are you wearing it?”'),
      vesper('I am proud of you. All of you. There. It’s only a word again.'),
      pip('Can we open the old arena now? With ranks? Somebody has to be last, and I’ve been practising!'),
      isaura('Good morning, everyone. This will hurt less if you block.'),
    ],
  },
}
