// Ready-made short lines: a game that uses them needs no speech model for them. [voices, mood and loud, lines]. bake_phrases.mjs speaks them.
import { ownLines } from '../../../tools/lib/voices.mjs';
const ADULTS = ['man', 'man_young', 'man_gravel', 'man_southern', 'woman', 'woman_warm', 'woman_young', 'soldier'], COPS = ['man', 'man_gravel'], YOUNG = ['man_young', 'woman_young'], loud = { loud: true }, scared = { mood: 'scared' }, calm = {};
export const PHRASES = [
  // what people say without being told to
  ...ownLines().map((l) => [l.who === 'fears' ? [...ADULTS, 'boy', 'girl'] : ADULTS, { mood: l.mood, loud: l.loud }, [l.text]]),
  [['woman_dispatcher'], calm, ['Copy that.', 'Ten-four.', 'Go ahead.', 'Stand by.', 'All units, stand by.', 'Backup is on the way.', 'Use caution.', 'What is your location?', 'Say again?', 'Suspect is armed.', 'Ambulance is on the way.', 'Units responding.', 'Negative.']],
  [['woman_dispatcher'], scared, ['All units, respond!', 'Officer down!', 'Shots fired!']],
  [['announcer_race'], loud, ['And here they come!', "And they're off!", 'What a move!', 'He takes the lead!', 'They touch!', "He's into the wall!", 'Side by side!', 'Unbelievable!', 'Down the inside!', 'He wins it!', 'What a race!', 'Final lap!', 'Look at that!', 'Oh, that was close!', "It's all over!"]],
  [['announcer_race'], calm, ['Here comes the leader.', "He's closing in.", 'Three laps to go.', 'Two laps to go.', 'One lap to go.', 'A mistake there.', "He's pulling away.", 'Fastest lap of the race.', 'Into the pits.']],
  [['soldier'], loud, ['Contact left!', 'Contact right!', 'Contact front!', 'Go, go, go!', 'Move, move, move!', 'Get down!', 'Cover me!', 'Reloading!', 'Grenade!', 'Medic!', 'Cease fire!', 'Fall back!', 'Man down!', 'Take cover!', 'Incoming!', 'Behind you!']],
  [['soldier'], calm, ['Copy that.', 'All clear.', 'On my way.', 'Hold your position.', 'Enemy down.']],
  [COPS, loud, ['Police! Open the door!', 'Police! Search warrant!', "Police! Don't move!", 'Show me your hands!', 'Drop the gun!', 'Get on the ground!', 'Stop right there!', 'Shots fired!', 'Officer down!', 'Suspect down!', "He's running!", 'Clear!', 'Go, go, go!', 'Get down!']],
  [COPS, calm, ['Copy that.', 'Ten-four.', 'Room clear.', 'One in custody.', 'Step out of the car.', 'Turn around.', "Let's go.", 'Stay behind me.', 'I need backup.', 'Calm down.']],
  [['pilot'], calm, ['Roger.', 'Roger that.', 'Copy that.', 'Cleared for takeoff.', 'Cleared to land.', 'Going around.', 'Request landing.', 'Say again?', 'Negative.', 'On final.']],
  [['pilot'], scared, ['Mayday, mayday, mayday!', "We're losing altitude!", 'Engine failure!', 'Brace for impact!', 'Pull up! Pull up!']],
  [['announcer_tv'], calm, ['Good evening.', 'Breaking news tonight.', "We'll be right back.", 'More on this story at eleven.', 'This just in.', 'Good night.']],
  [['woman_reporter'], calm, ['We are live at the scene.', 'Back to you in the studio.', 'Are we on?', 'Sir, any comment?']], [['woman_reporter'], loud, ['Keep filming!', 'Get back!']],
  [YOUNG, scared, ['What was that?', 'Did you hear that?', 'Run!', 'Oh my God!', "It's right behind us!", 'Wait for me!', "Don't stop!", 'Help me!']], [YOUNG, calm, ["[whisper] Don't move.", "[whisper] It's right there.", '[whisper] Did you hear that?']],
];
