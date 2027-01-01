/** What opens in this house and can hide something: what one calls it, and what he mumbles in his sleep when he has put something there. */
export const KINDS = [
  { id: 'fridge_white', name: 'the fridge', hint: 'Confiscated. It is in the icebox, Matron. Behind the butter.' },
  { id: 'fridge_80s', name: 'the fridge', hint: 'I put it in the icebox, Matron. Next to the cheese.' },
  { id: 'freezer_chest', name: 'the freezer in the garage', hint: 'In the deep freeze, Matron. In the garage, with the peas.' },
  { id: 'electric_stove', name: 'the oven', hint: 'In the oven, Matron. No boy has ever looked inside an oven.' },
  { id: 'wardrobe_old', name: 'a wardrobe upstairs', hint: 'In a wardrobe, Matron. Upstairs, behind the coats.' },
  { id: 'chest_of_drawers', name: 'the chest of drawers', hint: 'In the chest of drawers, Matron. In among the socks.' },
  { id: 'trunk_old', name: 'the old trunk', hint: 'In the old trunk, Matron. Until the end of term.' },
  { id: 'dresser_dark', name: 'the sideboard', hint: 'In the sideboard, Matron. With the good spoons.' },
  { id: 'file_cabinet_grey', name: 'the filing cabinet', hint: 'In the filing cabinet, Matron. Under J. For Jenkins.' },
  { id: 'bin_pedal', name: 'the kitchen bin', hint: 'In the kitchen bin, Matron. Somebody had thrown it away.' },
];

/** What a room gets besides, the first that finds a wall: so that there is something to open in every room one comes through. */
export const MORE: Record<string, readonly string[]> = { living: ['trunk_old'], den: ['file_cabinet_grey', 'trunk_old'], dining: ['dresser_dark', 'file_cabinet_grey'], child: ['trunk_old', 'file_cabinet_grey'] };

/** The three things, the largest first: it has the fewest places it fits into. `size`: metres wide, high and deep as it lies there. */
export const THINGS = [
  { id: 'petrol', model: 'jerrycan', scale: 0.9, size: [0.36, 0.42, 0.27], lying: [0.42, 0.17, 0.27], name: 'PETROL', take: 'Take the petrol', put: 'Pour in the petrol', got: 'You have the petrol', was: 'The petrol was in' },
  { id: 'cable', model: 'cable_coil', scale: 0.62, size: [0.36, 0.05, 0.35], lying: null, name: 'CABLE', take: 'Take the cable', put: 'Plug in the cable', got: 'You have the cable', was: 'The cable was in' },
  { id: 'key', model: 'key_ring', scale: 1.5, size: [0.18, 0.05, 0.14], lying: null, name: 'KEY', take: 'Take the key', put: 'Put the key in', got: 'You have the key', was: 'The key was in' },
] as const;

/** Rooms as the plan of the house and the noises in writing call them. */
export const ROOMS: Record<string, string> = {
  hallway: 'Hall', living: 'Living room', dining: 'Dining room', kitchen: 'Kitchen', den: 'Den', bathroom: 'Bath', garage: 'Garage', landing: 'Landing', bedroom: 'Bedroom', bedroom2: 'Guest room', child: 'Nursery', study: 'Study', bathroom2: 'Bath', laundry: 'Laundry',
};

export const WORDS = {
  round: ['Lights out, gentlemen. Lights out.', 'Twelve beds. Eleven boys. Somebody is missing.', 'I can hear you breathing, Jenkins.', 'Forty-one years. And not one of them could fold a shirt.', 'There is a draught in the east wing, Matron.', 'Who has been at the biscuits?'],
  noise: ['Who is running in my corridor?', 'I heard that, Jenkins.', 'Somebody is out of bed.', 'Is that you, Jenkins?'],
  light: ['Who has a light on in there?', 'Put that lamp out!', 'No reading after ten!'],
  nothing: ['Mice. Nothing but mice.', 'Hm. The wind.', 'I must have dreamt it.'],
  bumped: ['Who left a laundry basket in the corridor?', 'Mind the footstool. Always that footstool.', 'Somebody has moved the umbrella stand.'],
  /** When he has somebody by the ear: one hears why. */
  caught: {
    light: ['Reading in bed, Jenkins? Give me that lamp.', 'A light on, at this hour. To bed with you.'],
    feet: ['Running in the corridor, Jenkins. Off to bed.', 'I could hear you two floors down. Bed.'],
    way: ['There you are, standing about in the dark. Bed.', 'Out of bed again? We shall see about that.'],
  },
  bed: ['Eyes shut. Mouth shut. Good boy.', 'Sleep tight. And no talking.', 'There. All tucked in. Now sleep.'],
  candle: 'No candles in the dormitory!',
  phone: ['Dormitory.', 'No, madam. They are all fast asleep.'],
  radio_off: 'No wireless after ten!',
  kevin: ["Aah! Oh. It's you. Shut the door! Shut the door!", "He does this every New Year's Eve. Did nobody tell you?", "I'm fine in here. I have potato chips. Go away."],
  radio: [[60, 'Four minutes to go, and the storm is taking down power lines all over the county.'], [120, 'Three minutes, folks. If you have light where you are, be grateful.'], [180, 'Two minutes! Find somebody to kiss!'], [240, 'One minute to midnight! The very last one of the eighties!'], [289, 'Ten! Nine! Eight! Seven! Six! Five! Four! Three! Two! One!']] as [number, string][],
};

/** Why one was caught, said on the pillow, where there is time to read it. */
export const WHY = {
  light: 'He saw your torch. {light} puts it out.',
  feet: 'He heard your feet. {crouch}, and he does not.',
  way: 'You stood in his way. {crouch}, and he takes you for furniture.',
};
export type Why = keyof typeof WHY;
