import type { Built, Game } from '../../contract.ts';
export const buildings: Record<string, (g: Game, o?: any) => Built> = {};
