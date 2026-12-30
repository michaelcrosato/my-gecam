// Three small ones: something is put down as it was taken up, only the other way round in time (CMU 137_26); he waits as long before he writes as the woman does (Rocketbox);
// and an onion: he chops, holds still with the knife on the board while he wipes his eyes (that is set by keys, in the record), and chops on (CMU 79_10).
import { alive, cmu, rocketbox, stretch } from './tools.mjs';
const STILL = 4.42, LONG = 3.3;
export default {
  hk_put_down: () => stretch(cmu('house_take'), 1.95, 0), hk_note_m: () => { const t = rocketbox('m_documents_note'); return [t.cut(1.5, t.seconds), { source: 'rocketbox' }]; },
  hk_onion: () => { const t = cmu('kitchen_chop'); return stretch(t, 0, STILL).over(alive(t, STILL - 0.03, STILL + 0.05, LONG), 5).over(stretch(t, STILL + 0.02, 8.3), 5); },
};
