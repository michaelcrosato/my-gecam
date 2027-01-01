import type { THREE, Person, RoadVehicle } from 'gecam';

// Who comes to the barrier, every time the same four, with the same papers. One of the three strangers may be the one who lies. Then he has the papers of
// the real person, who is out at sea. Tibbs, whom everybody knows, has seen a car down at the Cove: that leaves two of the three.
//
// How the riddle is made, after eleven people who did not know it had been asked: everybody's papers are a little off, and everybody has a good reason.
// Nobody stammers. The liar makes exactly one slip: he says another date than his papers, or a wrong answer about his trade, or there is seaweed in his
// trunk. What was in the coat she hears only if he is on the boat, in time or too late; whoever holds him has to wait for it until the ferry has left.
// Everybody has two ways to talk, by turns: else one only waits for the word that has changed since last time.

export type Key = 'tibbs' | 'hallett' | 'amory' | 'pell';
/** What gives the liar away tonight. */
export type Slip = 'date' | 'trade' | 'trunk';

/** What lies in a trunk (library things, and those that harbour.ts makes: staff, bag, wet rope, wood, rubber boots, and weed on the thing before it), what
 *  she says when she looks in, and what he calls back. */
interface Trunk { things: string[]; seen: string; excuse: string }

/** One of his two ways to talk. */
export interface Way {
  /** When she has read his papers; when he was born, and the date of a liar. */ given: string; birthday: string; wrongDay: string;
  /** Her question about the trade: as an answer on the screen, and as she says it; what he says if he is honest, if he lies, and what one could have known. */
  ask: string; says: string; right: string; wrong: string; tell: string;
  load: Trunk;
}

/** Whose papers they are if the driver lies. */
interface Real {
  id: string; voice: string;
  lines: { first: string; name: string; seats: string; going: string; here: string; weak: string; aboard: string; endCaught: string; endGone: string };
  /** What she says when the name is heard: the car stands in the bay, or it is on the ferry. */ inBay: string; letGo: string;
  /** What Lou gets out of the one who was held: where the skiff is, for each of the three places. */ told: [string, string, string];
  sayCaught: string; sayGone: string; /** The last word, from the ferry, if the liar is on it. */ captain: string;
  reach: string; hand: string;
  /** For the results, where a line holds 45 letters. `tell`: what one could have noticed. */ alive: string; dead: string; stopped: string; tell: Record<Exclude<Slip, 'trade'>, string>;
}

interface Who {
  id: string; voice: string; name: string; /** How far the iris goes down for his face, in stops. */ iris: number;
  car: 'pickup_us' | 'sedan_us_old' | 'wagon_us' | 'sedan_us'; color: string; plate: string;
  papers: string;
  /** `go`, `bay`: when she has decided. */ lines: { hello: string; story: string; go: string; bay: string };
  ways: [Way, Way]; /** The trunk of a liar who has been down at the water. */ sea?: Trunk;
  /** What was found in the coat. */ clue: string; real?: Real;
  /** For the results, if an honest one was held. */ missed: string;
}

export interface Traveller {
  key: Key; who: Who; lies: boolean; way: Way;
  /** As it is tonight. */ birthday: string; answer: string; load: Trunk;
  state: 'away' | 'coming' | 'front' | 'go' | 'bay'; /** What has been asked. */ asked: Set<string>;
  car: RoadVehicle; p: Person; trunk: THREE.Object3D;
}

/** All licences have the same rows, so that the form does not say where to look. */
const license = (name: string, born: string, height: string, weight: number, hair: string, trade: string, car: string, expires: string) =>
  `${name}\nBorn: ${born}\nHeight: ${height}\nWeight: ${weight}\nHair: ${hair}\nTrade: ${trade}\nCar: ${car}\nExpires: ${expires}`;

export const PEOPLE: Record<Key, Who> = {
  // ---- comes every Saturday, and is who he says he is. His first way if it may have been the blue or the light green car, the second if the light green or the tan one
  tibbs: {
    id: 'man_feed_cap', voice: 'man_southern', name: 'Harlan Tibbs', iris: -0.5, car: 'pickup_us', color: '#6e2a20', plate: '208 T 4',
    papers: license('HARLAN TIBBS', 'March 11, 1926', '6 ft 1', 165, 'gray, mustache', 'lobsterman', 'red pickup', 'October 31, 1988'),
    lines: { hello: 'Evening, Doyle. They\'ve got you filming now?', story: 'Empty pots over, lobsters back. Same as every Saturday.', go: 'See you Monday, Doyle.', bay: 'Me? Oh, come on, Doyle.' },
    ways: [
      {
        given: 'It ran out in October. Don\'t tell my wife.', birthday: 'March the eleventh, nineteen twenty-six. You were at my sixtieth.', wrongDay: '',
        ask: 'Anybody on the coast road?', says: 'See anybody on the coast road, Harlan?', right: 'There was a sedan down at the Cove. Too dark for the color.', wrong: '', tell: '',
        load: { things: [], seen: 'Pots. Rope. More pots.', excuse: 'Count them if you like!' },
      },
      {
        given: 'It ran out in October. So did the money.', birthday: 'March the eleventh, nineteen twenty-six. Where does the time go?', wrongDay: '',
        ask: 'Anybody on the coast road?', says: 'See anybody on the coast road, Harlan?', right: 'There was a pale car down at the Cove. Too far off to see more.', wrong: '', tell: '',
        load: { things: [], seen: 'Pots. Rope. More pots.', excuse: 'Count them if you like!' },
      },
    ],
    clue: '', missed: 'Tibbs missed the boat, and told everybody.',
  },

  // ---- the doctor: about thirty-five, slim. His papers say 190 pounds
  hallett: {
    id: 'man_black_suit', voice: 'man', name: 'Paul Hallett', iris: -1.1, car: 'sedan_us', color: '#1d2c42', plate: '4471 K',
    papers: license('PAUL HALLETT', 'June 2, 1951', '5 ft 11', 190, 'brown', 'physician', 'dark blue sedan', 'March 1, 1989'),
    lines: { hello: 'Good evening. Is that thing running?', story: 'I\'m the new doctor. The old one broke his hip.', go: 'Good night, then. Stay dry.', bay: 'There\'s a man with a broken hip over there!' },
    ways: [
      {
        given: 'I weigh less now. I cook for myself.', birthday: 'June the second, nineteen fifty-one. Old enough, I promise.', wrongDay: 'June the twelfth, nineteen fifty-one. Old enough, I promise.',
        ask: 'It hurts, down on the left', says: 'A doctor. It hurts down here, on the left. Is that my appendix?', right: 'On the left? No. That\'s your supper.', wrong: 'On the left? Could be. I wouldn\'t wait on that.', tell: 'The appendix is on the right, doctor.',
        load: { things: ['suitcase_leather', 'beer_crate', 'bag'], seen: 'A suitcase. A doctor\'s bag. And an empty beer crate.', excuse: 'It came with the car! I don\'t even drink!' },
      },
      {
        given: 'A hundred and ninety. That was before I took up running.', birthday: 'June the second, nineteen fifty-one. Half past four in the morning.', wrongDay: 'June the twelfth, nineteen fifty-one. Half past four in the morning.',
        ask: 'It hurts, down on the right', says: 'A doctor. It hurts down here, on the right. Is that my appendix?', right: 'On the right? Could be. I wouldn\'t wait on that.', wrong: 'On the right? No. That\'s your supper.', tell: 'The appendix is on the right, doctor.',
        load: { things: ['suitcase_leather', 'rope', 'bag'], seen: 'A suitcase. A doctor\'s bag. And a wet rope.', excuse: 'I pulled a hearse out of the mud! Don\'t ask!' },
      },
    ],
    sea: { things: ['bucket_metal', 'weed', 'suitcase_leather', 'bag'], seen: 'A suitcase. A doctor\'s bag. And a bucket, with seaweed in it.', excuse: 'For my nephew! He collects crabs!' },
    clue: 'I looked at that coat again. There\'s a thermometer in the lining. In a steel case.',
    real: {
      id: 'man_beige_sweater', voice: 'man_british',
      lines: {
        first: 'Hello? There was a radio under the seat. Does this go to anybody?',
        name: 'Hallett. Paul Hallett. I\'m a doctor. He took my car and my coat, and there\'s water in this boat.',
        seats: 'It\'s up to the seats now. There\'s nothing here to bail with.', going: 'She\'s going! She\'s going down!', here: 'Over here! I\'m over here!', weak: 'My hands won\'t close any more.',
        aboard: 'I can\'t feel my legs. That\'s all right. That\'s normal.', endCaught: 'Good. Then I\'ll have my coat back.', endGone: 'Then somebody over there has a new doctor.',
      },
      inBay: 'Hallett? He\'s here. I\'ve got him here.', letGo: 'I let him through. I read that name, and I let him through.',
      told: ['Doyle! He says to the right, past the bell!', 'Doyle! He says straight out, past the bell!', 'Doyle! He says to the left, past the bell!'],
      sayCaught: 'He\'s standing on my quay, with your papers.', sayGone: 'He\'s on the ferry. With your name.',
      captain: 'Port Alder, this is the Gannet Queen. That blue sedan on my deck. There\'s nobody in it.',
      reach: 'Stop beside him, then let go of the wheel', hand: 'Take his hand',
      alive: 'Dr. Paul Hallett is alive.', dead: 'Dr. Paul Hallett was found on Tuesday.', stopped: 'The other Paul Hallett never left the harbor.',
      tell: { date: 'The papers said the 2nd, he said the 12th.', trunk: 'There was seaweed in his trunk.' },
    },
    missed: 'The island had no doctor for a week.',
  },

  // ---- the teacher: blond. Her papers say brown
  amory: {
    id: 'woman_red_blazer', voice: 'woman_warm', name: 'Ruth Amory', iris: -0.15, car: 'wagon_us', color: '#a8987a', plate: '913 C 7',
    papers: license('RUTH AMORY', 'January 19, 1936', '5 ft 7', 150, 'brown', 'teacher', 'tan wagon', 'February 2, 1989'),
    lines: { hello: 'Hello. Am I late? The sign said nine forty.', story: 'I\'m the new teacher. Eleven children and one stove.', go: 'Good night. Get yourself something hot.', bay: 'And who lights that stove on Monday?' },
    ways: [
      {
        given: 'It was brown then. This is out of a bottle.', birthday: 'January the nineteenth, nineteen thirty-six. I know, I don\'t look it.', wrongDay: 'January the ninth, nineteen thirty-six. I know, I don\'t look it.',
        ask: 'What is twelve times thirteen?', says: 'A teacher. Quick, then. What\'s twelve times thirteen?', right: 'A hundred and fifty-six. You\'d be surprised who can\'t.', wrong: 'A hundred and forty-six. You\'d be surprised who can\'t.', tell: 'Twelve times thirteen is 156.',
        load: { things: ['books', 'wood'], seen: 'Books. And firewood.', excuse: 'For the stove! I\'ve lived on an island before!' },
      },
      {
        given: 'Brown, yes. My sister did this to me.', birthday: 'January the nineteenth, nineteen thirty-six. Do you need the hour, too?', wrongDay: 'January the ninth, nineteen thirty-six. Do you need the hour, too?',
        ask: 'What is fifteen times fifteen?', says: 'A teacher. Quick, then. What\'s fifteen times fifteen?', right: 'Two hundred and twenty-five. Shall I write it down for you?', wrong: 'Two hundred and fifteen. Shall I write it down for you?', tell: 'Fifteen times fifteen is 225.',
        load: { things: ['books', 'birthday_cake'], seen: 'Books. And a birthday cake.', excuse: 'One of them turns seven tomorrow! They wrote to me!' },
      },
    ],
    sea: { things: ['books', 'rope', 'weed'], seen: 'Books. And a rope, with seaweed on it.', excuse: 'It was lying in the road! You don\'t leave a good rope!' },
    clue: 'I looked at that coat again. There\'s chalk in the lining. Two sticks of chalk.',
    real: {
      id: 'woman_long_cardigan', voice: 'old_woman',
      lines: {
        first: 'Hello? There was a radio under the seat. Is anybody there, please?',
        name: 'Ruth Amory. I\'m the teacher. I stopped for a woman on the road, and now she has my car.',
        seats: 'It\'s up to the seats now. I\'m standing on them.', going: 'Oh! Oh, she\'s going down!', here: 'Here! I\'m here, please!', weak: 'I can\'t feel the water any more.',
        aboard: 'Thank you. I can\'t feel my hands. Thank you.', endCaught: 'Did she leave my books alone?', endGone: 'Eleven children. I hope she\'s kind to them.',
      },
      inBay: 'Ruth Amory? She\'s here. I\'ve got her here.', letGo: 'I let her through. I read that name, and I let her through.',
      told: ['Doyle! She says to the right, past the bell!', 'Doyle! She says straight out, past the bell!', 'Doyle! She says to the left, past the bell!'],
      sayCaught: 'She\'s standing on my quay, with your papers.', sayGone: 'She\'s on the ferry. With your name.',
      captain: 'Port Alder, this is the Gannet Queen. That tan wagon on my deck. There\'s nobody in it.',
      reach: 'Stop beside her, then let go of the wheel', hand: 'Take her hand',
      alive: 'Ruth Amory is alive.', dead: 'Ruth Amory was found on Tuesday.', stopped: 'The other Ruth Amory never left the harbor.',
      tell: { date: 'The papers said the 19th, she said the 9th.', trunk: 'There was seaweed in her trunk.' },
    },
    missed: 'Eleven children had no teacher on Monday.',
  },

  // ---- the surveyor: about forty-five, little hair, no beard. His papers say a full one
  pell: {
    id: 'man_balding', voice: 'man_deep', name: 'Arthur Pell', iris: -0.6, car: 'sedan_us_old', color: '#8b9a7c', plate: '77 B 20',
    papers: license('ARTHUR PELL', 'September 30, 1939', '5 ft 10', 170, 'brown, full beard', 'surveyor', 'light green sedan', 'December 24, 1988'),
    lines: { hello: 'Evening. Can we make it quick? She\'s about to go.', story: 'I\'m the surveyor. They want a water pipe out there, and I run the line for it.', go: 'There. That wasn\'t so bad.', bay: 'Then you tell them why there\'s no water.' },
    ways: [
      {
        given: 'I shaved it off this morning. My wife\'s idea.', birthday: 'September the thirtieth, nineteen thirty-nine. Are you sending a card?', wrongDay: 'September the thirteenth, nineteen thirty-nine. Are you sending a card?',
        ask: 'How many degrees has a right angle?', says: 'A surveyor. A right angle, how many degrees is that?', right: 'Ninety. I was hoping for a hard one.', wrong: 'Sixty. I was hoping for a hard one.', tell: 'A right angle has ninety degrees.',
        load: { things: ['birthday_cake', 'staff', 'toolbox_closed'], seen: 'A toolbox. A measuring staff. And a birthday cake.', excuse: 'For the skipper! Don\'t tell him!' },
      },
      {
        given: 'The beard itched. It had to go.', birthday: 'September the thirtieth, nineteen thirty-nine. Not a good year to start.', wrongDay: 'September the thirteenth, nineteen thirty-nine. Not a good year to start.',
        ask: 'What do the angles of a triangle add up to?', says: 'A surveyor. The angles in a triangle, what do they add up to?', right: 'A hundred and eighty degrees. Even in the rain.', wrong: 'Three hundred and sixty degrees. Even in the rain.', tell: 'A triangle adds up to a hundred and eighty.',
        load: { things: ['wood', 'staff', 'toolbox_closed'], seen: 'A toolbox. A measuring staff. And firewood.', excuse: 'Have you ever slept out there in November?' },
      },
    ],
    sea: { things: ['toolbox_closed', 'staff', 'boots', 'weed'], seen: 'A toolbox. A measuring staff. And rubber boots, with seaweed on them.', excuse: 'I stepped in a ditch!' },
    clue: 'I looked at that coat again. There\'s a folding ruler in the lining. And a plumb bob.',
    real: {
      id: 'man_miner', voice: 'old_man_slow',
      lines: {
        first: 'Hello? There was a radio under the seat. Can anybody hear this?',
        name: 'Pell. Arthur Pell. I picked a man up on the coast road. He\'s got my car, and this boat has a hole in it.',
        seats: 'It\'s up to the seats now. Two inches a minute.', going: 'That\'s it! She\'s going down!', here: 'Here! This way! Here!', weak: 'Not long now. I\'d say a minute.',
        aboard: 'Give me a moment. I was counting. I had one minute left.', endCaught: 'Then he can tell you how deep that water is.', endGone: 'With my name. I hope he pays my bills.',
      },
      inBay: 'Pell? He\'s here. I\'ve got him here.', letGo: 'I let him through. I read that name, and I let him through.',
      told: ['Doyle! He says to the right, past the bell!', 'Doyle! He says straight out, past the bell!', 'Doyle! He says to the left, past the bell!'],
      sayCaught: 'He\'s standing on my quay, with your papers.', sayGone: 'He\'s on the ferry. With your name.',
      captain: 'Port Alder, this is the Gannet Queen. That green sedan on my deck. There\'s nobody in it.',
      reach: 'Stop beside him, then let go of the wheel', hand: 'Take his hand',
      alive: 'Arthur Pell is alive, beard and all.', dead: 'Arthur Pell was found on Tuesday.', stopped: 'The other Arthur Pell never left the harbor.',
      tell: { date: 'The papers said the 30th, he said the 13th.', trunk: 'There was seaweed in his trunk.' },
    },
    missed: 'The island had no water for another month.',
  },
};
