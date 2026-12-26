import { PerspectiveCamera, Vector3 } from 'three/webgpu';

/** A camera and its picture for a lab that draws nothing: as much of a view as those ask for who want to know how large something is in it. */
export const lens = (at = new Vector3(0, 1.6, 30)) => { const camera = new PerspectiveCamera(50, 4 / 3, 0.05, 1e4); camera.position.copy(at); camera.updateMatrixWorld(); return { index: 0, camera, lighting: { width: 800, height: 540 }, shape: { aspect: 4 / 3, lines: 480 } }; };
