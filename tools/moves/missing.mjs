// What people ask for and nobody here can do yet, and why. `./gecam find` says it before it shows what is nearest, `./gecam help moves missing` lists them all.
// Whoever makes one of them takes its row out: tests/moves-missing.test.ts finds rows that are true no longer.
import { ASKED } from '../../engine/src/people/moves/asked.ts';
import { MOVES, stem, words } from '../lib/moves.mjs';

/** The reasons, in words for whoever asked. */
export const WHY = {
  recording: 'no free recording of it has been found yet, and set by hand it would look it',
  thing: 'the thing for it is not in the library yet, and nobody has made the movement',
  clothes: 'everybody is of one piece with his clothes: nothing comes off or on but hats, gloves and what one holds',
  cloth: 'cloth does not move here',
  animal: 'there are no animals',
  water: 'nobody floats here: water has no depth for people',
  several: 'it takes several who act as one, and nobody has made it yet',
  hands: 'nobody has made it yet, but it is only hands and head: a few lines of your own, "Make your own" in ./gecam help moves',
};
/** what: as one would see it. asks: words for doing it, not only for the thing: a foot that goes like a jackhammer is no roadwork. like: a question that means it. */
export const MISSING = [
  { what: 'breaks up the road with a jackhammer', why: 'thing', asks: /(with|uses?|using|operat\w*|holds?) (a |the )?(jack ?hammer|pneumatic drill)|^jack ?hammer(ing|s)?$/, like: 'worker with a jackhammer' },
  { what: 'welds', why: 'thing', asks: /\bweld(s|ing|er)?\b/, like: 'welding a pipe, sparks fly' },
  { what: 'hotwires a car', why: 'hands', asks: /hot[- ]?wir/, like: 'hotwires a car' },
  { what: 'drags a driver out of his car', why: 'several', asks: /car ?jacks? (a|the|him|her)|car ?jack(ing|er)\b|(drag|yank|pull|haul)\w* .*(driver|him|her) out of (the|his|her) (car|truck|taxi)/, like: 'yanks the driver out of the car' },
  { what: 'rides a skateboard', why: 'recording', asks: /(rid|do|jump|roll)\w* .*skate ?board\b|skate ?board(ing| trick)|kick ?flip|\bollie\b/, like: 'does a kickflip on his skateboard' },
  { what: 'skates, on ice or on wheels', why: 'recording', asks: /(ice|roller|figure)[- ]?(skating|blading)|skat(es|ing) (on|across|over) (the )?ice/, like: 'ice skating on the pond' },
  { what: 'skis, surfs, rides a snowboard', why: 'recording', asks: /\bskis? (down|over|across)|\bskiing\b|snow ?boarding|\bsurf(s|ing) (a|the|on|big)\b|rid\w* a wave/, like: 'skis down the hill' },
  { what: 'swims', why: 'water', asks: /\bswims\b|swimming (to|in|across|away|under|laps)|treads? water|\bdrowns\b/, like: 'swims to the boat' },
  { what: 'plays the violin or the cello', why: 'recording', asks: /(plays?|playing|practi[sc]\w*) (?!.*(small|tiny)).*(violin|cello|fiddle)\b/, like: 'plays the violin in the street' },
  { what: 'plays the accordion', why: 'thing', asks: /accordion|squeeze ?box/, like: 'an old man with an accordion' },
  { what: 'plays a trumpet, a saxophone, a flute, a mouth organ', why: 'recording', asks: /(plays?|playing|blows?|blowing) .*(trumpet|\bsax\b|saxophone|flute|trombone|clarinet|harmonica|mouth organ)/, like: 'plays the saxophone on a corner' },
  { what: 'sings on a stage, or many sing together', why: 'recording', asks: /(sing|do)\w* .*\bkaraoke|^karaoke|\bsing(s|ing)? (on|in) (a |the )?(stage|bar|choir|pub|club|band|street)|(everybody|everyone|whole \w+|crowd) (sings?|singing)\b(?! happy)/, like: 'sings karaoke in a bar' },
  { what: 'waltz, tango, foxtrot', why: 'recording', asks: /(danc|do)\w* .*\b(waltz|tango|fox ?trot)\b|^(waltz|tango|fox ?trot)/, like: 'an old couple dances a waltz' },
  { what: 'twerks', why: 'recording', asks: /\btwerk/, like: 'twerking at a party' },
  { what: 'spins on his head', why: 'recording', asks: /spins? on (his|her) head|\bhead ?spin\b/, like: 'breakdancer does a headspin' },
  { what: 'plays pool', why: 'recording', asks: /(plays?|playing|shoots?|shooting|game of) (pool|snooker|billiards?)\b|pool cue/, like: 'shooting pool in a bar' },
  { what: 'plays cards, deals them, plays chess', why: 'thing', asks: /(plays?|playing|deals?|dealing|shuffles?|shuffling|game of) (the |a deck of |out )?(cards|poker|chess)\b/, like: 'deals cards at the table' },
  { what: 'juggles', why: 'recording', asks: /juggl\w* .*\b(balls|clubs|knives|torches|oranges)|^juggl(es|ing)$/, like: 'juggles three balls' },
  { what: 'takes clothes off or puts them on', why: 'clothes', asks: /\bundress|(tak|pull|put|slip|kick)\w* (off|on) (his |her |the |a |their )?(coat|jacket|shirt|sweater|jumper|trousers|pants|dress|socks?|shoes?|boots?)\b|(tak|pull|put|kick)\w* (his|her|the|their) (coat|jacket|shirt|sweater|trousers|pants|dress|socks?|shoes?|boots?) (off|on)\b|help\w* .*(into|with) (his|her) (coat|jacket)/, like: 'takes off her coat and hangs it up' },
  { what: 'washes under a shower, lies in a bath', why: 'clothes', asks: /(takes|taking|has|having|stand\w* (in|under)|washes (in|under)) (a |the )(shower|bath|bath ?tub)\b/, like: 'takes a shower' },
  { what: 'makes a bed, changes the sheets', why: 'cloth', asks: /(chang|mak|strip)\w* (the |a |her |his )?(beds?|(bed ?)?sheets)\b|(fresh|clean) sheets/, like: 'maid changing the sheets' },
  { what: 'folds laundry', why: 'cloth', asks: /fold\w* (the |her |his |some )?(laundry|clothes|shirts?|towels?|washing)/, like: 'folds the laundry' },
  { what: 'milks a cow, rides a horse', why: 'animal', asks: /milk\w* (a |the )?(cow|goat)|(rid|mount)\w* (a |the |his |her )?horse|horse ?riding|on horseback/, like: 'rides a horse into town' },
  { what: 'walks a dog on a leash', why: 'animal', asks: /walk\w* (the |a |his |her )?dog|dog on a (leash|lead)/, like: 'walks his dog in the park' },
  { what: 'peeps through the blinds', why: 'hands', asks: /(peek|peep|look|peer|spy|spie)\w* .*\bblinds\b/, like: 'peeks through the blinds' },
  { what: 'sits on the toilet', why: 'hands', asks: /(sits?|sitting|reading|scrolling) .*on (the )?(toilet|loo|john|can)\b|on (the )?toilet (scroll|read|with)/, like: 'sits on the toilet with a newspaper' },
  { what: 'knits, sews', why: 'hands', asks: /\bknits\b|knitting (a|some|his|her)\b|^knitting$|\bsews\b|sewing (a|on|his|her|the)\b|crochet/, like: 'grandma knits a scarf' },
  { what: 'shoots with a bow', why: 'recording', asks: /\barcher|bow and arrow|(shoot|fir)\w* an? arrow/, like: 'archer shoots an arrow' },
  { what: 'cuts somebody\'s hair', why: 'hands', asks: /(cut|trim)\w* (his|her|somebody's|the \w+'s|a \w+'s) hair|giv\w* .*\bhair ?cut/, like: 'barber cuts his hair' },
  { what: 'puts on lipstick or make-up', why: 'hands', asks: /(put|appl)\w* (on )?(her |his |some |the )?(lip ?stick|make-?up|mascara)/, like: 'puts on lipstick in the mirror' },
  { what: 'straightens a tie for somebody else', why: 'hands', asks: /(straighten|fix|adjust|do|tie)\w* .*\btie for (him|her|somebody)|(his|her) husband's tie/, like: 'straightens his tie for him' },
  { what: 'gives birth', why: 'recording', asks: /giv\w* birth|childbirth/, like: 'gives birth in a taxi' },
  { what: 'climbs a tree or a rope', why: 'recording', asks: /climb\w* (up )?(a |the )?(tree|rope|drain ?pipe)\b/, like: 'climbs a tree' },
  { what: 'picks a lock', why: 'hands', asks: /(pick|jimm)\w* (a |the |his |that )?lock\b|lock ?picking/, like: 'burglar picks the lock' },
  { what: 'ties somebody up', why: 'several', asks: /(tie|tying)\w* (somebody|someone|him|her|the \w+|a \w+) (up\b|to (a|the) (chair|tree|post))/, like: 'ties him to a chair' },
  { what: 'a crowd steps aside to let somebody through', why: 'several', asks: /crowd (parts|makes way|opens up|steps? aside)|(parts|parting) the crowd/, like: 'the crowd parts to let him through' },
  { what: 'searches the pockets of a dead man', why: 'several', asks: /loot\w* (a |the )?(dead|body|corpse)|(search|go)\w* (through )?(a |the )?(dead|body's|corpse's)\w* .*pockets?/, like: 'loots a dead soldier' },
  { what: 'walks on crutches', why: 'recording', asks: /(walk|hobbl|go|limp)\w* .*\bcrutches|^on crutches/, like: 'walks on crutches after an accident' },
];
/** Do these two say the same, but for little words? */
const alike = (a, b) => { const x = new Set(words(a).map(stem)), y = new Set(words(b).map(stem)); let n = 0; for (const w of x) if (y.has(w)) n++; return n / (x.size + y.size - n || 1) >= 0.7; };
/** The row that a question means, or null: people can do that, or nobody has thought of it. Whoever asks in the very words of a movement that is there is never told that there is none. */
export function missing(asked) {
  const q = asked.toLowerCase().replace(/[’`]/g, "'"), row = MISSING.find((m) => m.asks.test(q)); if (!row) return null;
  for (const [name, m] of Object.entries(MOVES)) if (alike(q, name.replaceAll('_', ' ')) || alike(q, m.about) || (ASKED[name] ?? '').split('|').some((p) => alike(q, p))) return null; return row;
}
/** What `find` says of it, before it shows what is nearest. */
export const sorry = (row) => `Nobody here can do that yet: ${row.what}. ${WHY[row.why][0].toUpperCase()}${WHY[row.why].slice(1)}.`;
