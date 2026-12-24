import type { Phase, Screens, Session } from '../core/session.ts';
/** Title, pause, settings and results. */
export class GameScreens implements Screens {
  constructor(_s: Session, stage: HTMLElement, canvas: HTMLCanvasElement) { stage.style.cssText = 'position:fixed;inset:0;background:#000'; canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain'; }
  show(_phase: Phase, _s: Session): void {}
  frame(_dt: number): void {}
  loading(_share: number): void {}
}
