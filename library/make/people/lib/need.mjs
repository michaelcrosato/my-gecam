// Loads npm packages from the folder you run in, so that the engine itself does not depend on them:
//   mkdir ~/people-work && cd ~/people-work && npm i sharp @gltf-transform/core @gltf-transform/extensions meshoptimizer
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import path from 'node:path';
const here = createRequire(path.join(process.cwd(), 'x.js'));
export const need = async (name) => import(pathToFileURL(here.resolve(name)).href);
