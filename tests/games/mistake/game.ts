import { game } from 'gecam';
/** Wrong on purpose: the error must name the mistake, the fix and this file. */
export default game({
  title: 'MISTAKE', controls: 'walk',
  build(g) { g.props.add('facade_tokio_shops', { at: [0, 0] }); return {}; },
  autopilot() {},
});
