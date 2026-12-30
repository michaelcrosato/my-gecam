// Ways to sit on chairs, sofas and stools, all of them out of CMU: how he gets into it from an ordinary seat or from standing, the stretch that goes round while he stays so, and how he gets up again.
import { alive, cmu, mend, three } from './tools.mjs';
const back = () => cmu('house_sit_back'), ankle = () => cmu('house_sit_ankle'), think = () => cmu('house_thinker');
/** In this one both feet flip over in the data while he sits. */ const sofa = () => ['rightFoot', 'rightToes', 'leftFoot', 'leftToes'].reduce((t, j) => mend(t, j, 0.4, 4.44), cmu('house_sit_sofa'));
export default {
  hk_sit_cross: () => back().cut(4.45, 6.3), hk_sit_crossed: () => [alive(back(), 6.0, 8.7, 9), { loop: true }], hk_sit_ankle: () => ankle().cut(1.2, 3.5), hk_sit_ankled: () => [alive(ankle(), 3.45, 4.45, 7), { loop: true }],
  hk_sit_thinker: () => think().cut(1.2, 3.4), hk_sit_thinking: () => [alive(think(), 3.3, 5.0, 8), { loop: true }], hk_rests_on: () => [alive(cmu('house_sit_armchair'), 2.95, 4.1, 8), { loop: true }],
  ...three('stool', () => cmu('house_stool'), [0.1, 2.75], [2.7, 3.85, 7], [3.95, 5.5]), ...three('perch', () => cmu('house_stool_perch'), [0.15, 2.5], [2.45, 4.35, 9], [4.4, 5.7]),
  ...three('deep', sofa, [0, 2], [1.95, 3.05, 8], [3.1, 4.7]), ...three('low', () => cmu('house_sit_low'), [0.1, 1.75], [1.7, 3, 8], [3.05, 4.4]),
  ...three('chin', () => cmu('house_sit_chin'), [0.2, 3.8], [3.75, 6.6, 9], [6.7, 9.3]), ...three('folded', () => cmu('house_sit_folded'), [0.2, 3.4], [3.3, 8.3, 12], [8.4, 9.7]),
};
