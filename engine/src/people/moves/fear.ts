import { set } from './kinds.ts';

/** Fear and grief, hiding, sneaking, keeping low. */
export const FEAR = set('fear', {
  scared: { m: 'scared_look', loops: true, about: 'glances about and hugs himself, frightened', also: 'scared afraid fear frightened woman horror nervous anxious', code: "joe.act('scared', { seconds: 6 })", after: 'flee' },
  cry: { m: 'crying', loops: true, about: 'cries, face in the hands', also: 'cry crying weep sob sad tears grief mourning', code: "joe.act('cry', { seconds: 7 })" },
  upset: { m: 'upset', loops: true, about: 'throws up the arms, cannot believe it', also: 'upset frustrated desperate disbelief why angry despair', code: "joe.act('upset', { seconds: 6 })" },
  cower: { m: 'duck_cover', to: 1.7, stays: true, about: 'drops to a squat, arms over the head, and stays there', also: 'cower duck cover hide explosion earthquake protect head shooting afraid' },
  shield: { m: 'cower_dodge', about: 'backs off and shields the head', also: 'protect defend back away attacked block fend off' },
  startle: { about: 'starts at a noise, spins round to it and runs', also: 'startled surprise scared jump noise bang shock frightened', order: true, code: 'joe.fear({ of: walt })', needs: 'partner', after: 'flee' },
  crouch: { m: 'm_crouch_in', f: 'f_crouch_in', from: 0.6, stays: true, speed: 1.5, then: ['m_crouch_idle', 'f_crouch_idle'], about: 'squats down and stays', also: 'crouch squat duck low hide kneel down', after: 'crouch_talk' },
  crouch_talk: { m: 'm_crouch_gestic', stays: true, loops: true, about: 'squats and explains, as to a child or over evidence', also: 'crouch talk explain child evidence body detective campfire', before: 'crouch' },
  kneel: { m: 'kneel_fix', from: 0, to: 1.3, stays: true, about: 'goes down on one knee and stays', also: 'kneel knee down pray propose tie shoe grave' },
  creep: { about: 'creeps along, ducked, without a sound', also: 'sneak sneaking stealth quiet creep crouch walk burglar thief ninja low', order: true, code: 'joe.crouch = true; joe.goTo([0, -3])', after: 'crouch peek' },
});
