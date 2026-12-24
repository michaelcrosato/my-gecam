import { MENU_CSS, NOTICE_CSS, PROMPT_CSS, TOUCH_CSS } from '../input/index.ts';

/** Puts the style sheet into the page, once. The input module's own comes first; ours goes on top. */
export function sheetOfStyles(): void {
  if (document.getElementById('gecam-ui')) return;
  const s = document.createElement('style'); s.id = 'gecam-ui'; s.textContent = MENU_CSS + PROMPT_CSS + NOTICE_CSS + TOUCH_CSS + CSS;
  document.head.append(s);
}

const CSS = `
#stage{position:fixed;inset:0;background:#000;overflow:hidden;--u:10px;--held:0}
#picture{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.over{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph);z-index:8;pointer-events:none}
`;
