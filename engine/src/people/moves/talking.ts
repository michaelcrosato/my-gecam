import { set } from './kinds.ts';

/** Talk, gestures and signs to others. */
export const TALKING = set('talking', {
  talk: { about: 'talks: lips, voice and hands go with the words and the mood', also: 'speak say conversation chat dialogue tell voice line sentence', order: true, code: "yield joe.say('It was here yesterday. I am sure of it.'); yield joe.say('Somebody took it!', { mood: 'angry' })", after: 'nod shrug' },
  listen: { about: 'listens to whoever speaks and nods along', also: 'listen hear attentive conversation interested', needs: 'partner', order: true, code: "joe.lookAt(june); yield june.say('And then the lights went out, all of them, in the whole street.')" },
  look_at: { about: 'looks at something: first the eyes, then the head, then the shoulders, the feet last', also: 'look gaze watch stare turn head notice see eyes', order: true, code: 'joe.lookAt([-4, 1, -1]); yield 2; joe.lookAt([4, 2, -1]); yield 2; joe.lookAt(null)' },
  point_at: { about: 'points at something with a stretched arm', also: 'point finger direction show there indicate gesture', order: true, code: 'yield joe.pointAt([-4, 1, -4], { seconds: 2 })', after: 'talk' },
  interview: { about: 'holds the microphone out to somebody while he answers and takes it back for every question', also: 'reporter interview microphone news television tv journalist press camera crew', needs: 'partner', order: true, code: "june.hold('microphone'); june.interview(joe); yield june.say('What did you see?'); yield joe.say('A light, over the barn.'); june.interview(null)" },
  wave: { shows: 25, m: 'm_wave_01', f: 'f_wave_01', upper: true, about: 'waves', also: 'hello hi greet greeting goodbye bye say hello hand across the street friendly' },
  wave_long: { shows: 25, m: 'm_wave_02', f: 'f_wave_01', upper: true, about: 'waves for some time', also: 'hello greet goodbye farewell hand friendly across the street' },
  wave_help: { shows: 60, m: 'wave_help', upper: true, about: 'waves both arms over the head: here! help!', also: 'help sos signal rescue attention stranded over here both arms helicopter' },
  cheer: { shows: 9, m: 'm_cheer_04', f: 'f_cheer_03', loops: true, about: 'cheers', also: 'cheer celebrate yay victory win happy fan applause hooray', after: 'clap' },
  cheer_wild: { shows: 9, m: 'm_cheer_02', f: 'f_cheer_01', loops: true, about: 'jumps and cheers like a fan', also: 'celebrate victory win excited goal fan jump concert ecstatic' },
  clap: { stands: true, m: 'm_claphands_01', f: 'f_claphands_01', upper: true, loops: true, about: 'claps', also: 'applause applaud clapping audience bravo hands' },
  laugh: { m: 'm_gestic_laugh_loud', f: 'f_gestic_laugh_loud', upper: true, about: 'laughs out loud', also: 'laughing joke funny haha giggle amused happy' },
  shrug: { shows: 5, m: 'm_gestic_shrug_01', f: 'f_gestic_shrug_01', upper: true, about: 'shrugs', also: "i don't know no idea dunno whatever clueless shoulders" },
  nod: { m: 'm_gestic_listen_accept_01', f: 'f_gestic_listen_accept_01', upper: true, about: 'nods', also: 'yes agree ok okay affirmative head accept' },
  shake_head: { m: 'm_gestic_listen_deny_01', upper: true, about: 'shakes the head', also: 'no nope disagree refuse deny negative head' },
  point: { m: 'm_gestic_presentation_left_01', upper: true, from: 0.6, to: 5, about: 'points something out at one side, as a guide does', also: 'point show present guide explain side board weather map' },
  present: { shows: 25, stands: true, m: 'm_moderate_01', f: 'f_moderate_01', upper: true, loops: true, about: 'speaks to an audience or camera, without words', also: 'speech giving a speech host presenter anchor moderator teacher preacher audience stage politician salesman' },
  argue: { stands: true, m: 'argue', upper: true, about: 'argues with big gestures', also: 'argue arguing angry shouting shout yell dispute gesticulate man', after: 'shake_head threaten' },
});
