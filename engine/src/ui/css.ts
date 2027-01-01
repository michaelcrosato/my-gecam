import { MENU_CSS, NOTICE_CSS, PROMPT_CSS, TOUCH_CSS } from '../input/index.ts';
import { FACE } from './lettering.ts';
import { JOIN_CSS } from './join.ts';
import { MARK_CSS } from './marks.ts';

/** Puts the style sheet into the page, once. The input module's own comes first; ours goes on top. */
export function sheetOfStyles(): void {
  if (document.getElementById('gecam-ui')) return;
  const s = document.createElement('style'); s.id = 'gecam-ui'; s.textContent = MENU_CSS + PROMPT_CSS + NOTICE_CSS + TOUCH_CSS + BASE + HUD + MENUS + ART + PHONE + WHOLE + NARROW + SERVICE + MARK_CSS + JOIN_CSS + OTHERS;
  document.head.append(s);
}

/** A hard shadow pulled out to the lower right, step by step. */
const pulled = (steps: number, by: number): string => Array.from({ length: steps }, (_, i) => `${((i + 1) * by).toFixed(3)}em ${((i + 1) * by * 1.15).toFixed(3)}em 0 #050507`).join();
/** The dev mode: its sliders, the readings at the foot of the picture, and the free camera. */
const SERVICE = `
#stage:not([data-shape=portrait]) .service .kind-slider .menu-value{min-width:4.1em}#stage:not([data-shape=portrait]) .service .menu-track{width:6.72em}
.readings{position:absolute;left:calc(var(--px) + var(--pw)*.05);bottom:max(6px,calc(100% - var(--py) - var(--ph) + var(--u)*1.2));font-size:max(calc(var(--u)*2.9),13px);z-index:45;pointer-events:none;color:var(--ink)}
.free-camera{position:absolute;inset:0;z-index:25;touch-action:none;cursor:grab}.free-camera:active{cursor:grabbing}#stage[data-free] :is(.over,.touch){visibility:hidden!important}
.free-camera p{position:absolute;left:calc(var(--px) + var(--pw)*.05);bottom:calc(100% - var(--py) - var(--ph) + var(--u)*25);margin:0;max-width:calc(var(--pw)*.9);box-sizing:border-box;padding:.5em .8em;background:#08090be6;display:flex;flex-wrap:wrap;gap:.4em 1.1em;font:400 max(calc(var(--u)*2.7),14px)/1.2 var(--sans);color:var(--ink);animation:gc-off 1.2s 8s forwards;pointer-events:none}
#stage[data-shape=portrait] .free-camera p{bottom:max(24px,env(safe-area-inset-bottom))}
.free-camera p span{display:flex;align-items:center;gap:.35em}.free-camera .glyph{height:1.7em}@keyframes gc-off{to{opacity:0}}
.free-camera button{all:unset;position:absolute;right:max(14px,env(safe-area-inset-right));top:max(14px,env(safe-area-inset-top));min-width:92px;min-height:48px;display:grid;place-items:center;background:#22252bd9;box-shadow:inset 0 0 0 1px #eceae355;color:var(--ink);font:400 17px var(--sans)}
.words.dev p{font-size:max(calc(var(--u)*3.4),15px);line-height:1.4;max-width:none;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}
/* "Go on from Moose Bar", for whoever has been here before: a row of its own below the first one. */
.title-menu [data-id=new]{grid-column:1/-1;justify-self:start}.title-menu [data-id=play] .press{white-space:normal;text-wrap:balance}#stage:is([data-shape=portrait],[data-shape=landscape]) .title-menu [data-id=play] .press{flex:1;justify-content:center;text-align:center;line-height:1.1}
#stage:is([data-shape=portrait],[data-shape=landscape]) .foot [data-id=new]{justify-self:stretch;text-align:center;line-height:1.15}#stage:is([data-shape=portrait],[data-shape=landscape]) .foot [data-id=new] .menu-label{flex:0 1 auto;min-width:0}
.pause .deck p.why{color:var(--hot)}
/* Written into the picture: on the page it is only there for those who have it read to them. */
.over[data-inside] :is(.message,.offers,.look){opacity:0!important;pointer-events:none!important}.over[data-inside] :is(.goal,.notice){pointer-events:none}
/* The credits: twelve lines at a time, and they roll on by themselves. */
.credits .body{max-height:15em}#stage[data-shape=portrait] .credits .body{max-height:none}
#stage[data-shape=landscape] .free-camera button{right:50%;transform:translateX(50%)}
/* Six tabs beside the camera's counter, and on a phone. */
.service .tabs button{padding-inline:.38em;white-space:nowrap}.touching .service .tabs button{padding:0 .4em}
.roll h3{margin:1.6em 0 .7em;font-weight:400;font-size:1.05em;color:var(--hot)}.roll h3:first-child{margin-top:0}
/* Answers on a short phone: every one large enough for a finger, two in a row where there are many. */
#stage[data-shape=portrait][data-deck=short] .ask .menu-item{min-height:44px}#stage[data-shape=portrait][data-deck=short] .ask .menu-list:has(.menu-item:nth-child(4)){display:grid;grid-template-columns:1fr 1fr;align-content:start;overflow-y:auto;gap:6px}#stage[data-shape=portrait][data-deck=short] .ask .menu-list:has(.menu-item:nth-child(4)) .menu-item{min-width:0;padding:2px 8px}#stage[data-shape=portrait][data-deck=short] .ask .menu-list:has(.menu-item:nth-child(4)) .menu-label{white-space:normal;line-height:1.1;font-size:.94em}#stage[data-shape=portrait][data-deck=short] .ask .menu-item:last-child:nth-child(odd):nth-child(n+5){grid-column:1/-1}
`;
/** Paper that is not quite flat: a little noise, made by the browser itself. */
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .32 0 0 0 0 .27 0 0 0 0 .18 0 0 0 .55 -.17"/></filter><rect width="240" height="240" filter="url(#n)"/></svg>')}")`;

// --px --py --pw --ph: where the picture is. --u: a hundredth of the height of a picture of 480 lines, the measure for everything on it. --zx: where the middle 2:1 of a very wide one begins.
// A title card is made for 4:3 and stays so: --ah is its height in this window, and on it --u is a hundredth of that.
const BASE = `
/* Japanese breaks where a phrase ends, and no row begins with a small kana or a long vowel. */
#stage:lang(ja){word-break:auto-phrase;line-break:strict}#stage:lang(zh){line-break:strict}
/* Chrome (147 to 159) dies or never returns while it evens out the rows of a text in which pieces hold together, as a button and its word do: from right to left with most of them, from left to right with one in thirty on a small phone. Uneven rows, then. */
#stage :has(.kept){text-wrap-style:auto!important}@supports not (text-wrap-style:auto){#stage :has(.kept){text-wrap:wrap!important}}
#stage:is(:lang(ar),:lang(fa),:lang(ur),:lang(he)) *{text-wrap-style:auto!important}@supports not (text-wrap-style:auto){#stage:is(:lang(ar),:lang(fa),:lang(ur),:lang(he)) *{text-wrap:wrap!important}}/* the first leaves nowrap as it is; the second, for older browsers, cannot */
#stage{--zx:calc(var(--px) + max(0px,(var(--pw) - var(--ph)*2)/2));--ah:min(var(--ph),var(--pw)*.75);--ink:#f1eee4;--dim:#c3bfb3;--coal:#08090b;--hot:#ffb938;--red:#c4152c;--sans:${FACE.broadcast};--u:10px;--held:0;--deck:0px;position:fixed;inset:0;background:#000;overflow:hidden;color:var(--ink);font:400 calc(var(--u)*3.6)/1.2 var(--sans);user-select:none;-webkit-user-select:none;cursor:default;outline:none}
#picture{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}
#stage [hidden]{display:none!important}
.rom{height:1em;width:auto;display:block}
.screens{position:absolute;inset:0;z-index:20;pointer-events:none}.screens>*{pointer-events:auto}
.veil{position:absolute;inset:0;z-index:40;background:#000;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .35s,visibility 0s .35s}
.veil.on{opacity:1;visibility:visible;pointer-events:auto;transition:none}.veil.cut{transition:none}.veil:not(.on)>*{display:none}
.standby{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph);box-sizing:border-box}
.wait{position:absolute;left:calc(var(--px) + var(--u)*8);top:calc(var(--py) + var(--ph) - var(--u)*8);transform:translateY(-100%);width:calc(var(--pw) - var(--u)*16);font-size:max(calc(var(--u)*3.6),15px);color:#d9d6cc}
.standby{padding:calc(var(--u)*7) calc(var(--u)*8);font-size:calc(var(--u)*7.2);color:#d9d6cc}.standby .rom{margin-left:auto;animation:gc-blink 1s steps(1) infinite}
@keyframes gc-blink{60%{opacity:0}}
.glass{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph);z-index:9;pointer-events:none}
.look{position:absolute;left:50%;top:24%;width:max-content;pointer-events:none;background:#08090be6;padding:calc(var(--u)*1.2) calc(var(--u)*2.4) calc(var(--u)*1.2) calc(var(--u)*1.2)}
`;

const HUD = `
.part{position:absolute;overflow:hidden;z-index:11;pointer-events:none}.pane{position:absolute;inset:0}.pane>i{display:none}
.over{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph);z-index:11;pointer-events:none}
.glyph{height:1em}
.prompt{--glyph:max(calc(var(--u)*6.6),34px)}
.prompt-text{font:400 .55em/1.1 var(--sans);letter-spacing:.01em;color:var(--ink);text-shadow:0 0 .08em #000,0 0 .1em #000,0 .05em .2em #000,0 0 .3em #000,0 0 .7em #000a}
.offers{position:absolute;left:0;right:0;bottom:40%;display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*1.4)}
.offer{position:relative;left:auto;bottom:auto;transform:none}
.offer::after{bottom:-.9vh;height:calc(var(--u)*.8);border-radius:0;width:calc(max(var(--hold,0),var(--held,0))*100%)}
.offer.long::before{content:"";position:absolute;left:0;bottom:-.9vh;height:calc(var(--u)*.8);width:100%;background:#0009;box-shadow:inset 0 0 0 1px #f1eee480}
.message{position:absolute;left:7%;top:21%;width:43%;display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--u)*1.6)}
:is(#stage,.pane)[data-side=right]>.over>.message,:is(#stage,.pane)[data-side=right]>.over>.message>.notices{align-items:flex-end}
.goal{display:none;box-sizing:border-box;max-width:100%;background:#08090be6;border-left:calc(var(--u)*.9) solid var(--hot);padding:.42em .7em .4em .6em;font-size:max(calc(var(--u)*4.4),18px);line-height:1.2;text-wrap:balance;width:max-content}
.goal.on{display:block;animation:gc-in .18s ease-out;pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none}.goal.off{display:block;opacity:0;transition:opacity .5s}.goal.waits,.notice.waits{display:none}
@keyframes gc-in{from{opacity:0;transform:translateX(calc(var(--u)*-3))}}
.message[data-tight]:not([data-tight='']) .goal,.message[data-tight=most] .notice:not(:last-child),.notices:empty{display:none}.message[data-tight=all]{visibility:hidden}.message[data-turned=yes]{flex-direction:column-reverse}
.notices{position:static;width:100%;transform:none;gap:calc(var(--u)*1.2);font:400 max(calc(var(--u)*3.7),16px)/1.25 var(--sans)}
.notice{border-radius:0;background:#08090be6;color:var(--ink);padding:.5em .7em;grid-template-columns:1fr;width:fit-content;max-width:100%;box-sizing:border-box;width:max-content}
.notice b{color:var(--hot);font-weight:400;font-size:.86em}
.menu-hint .prompt{--glyph:1.7em;margin:-.35em .06em;vertical-align:middle}.notice .prompt{--glyph:1.6em;margin:-.3em .06em;vertical-align:middle}.notice-text:has(.prompt){line-height:1.72}
.notice-close:empty{display:none}
.touch-pic{display:inline-block;width:1.5em;height:1.5em;vertical-align:-.4em}.touch-pic svg{width:100%;height:100%}.touch-pic:has(.glyph){width:auto}.touch-pic .glyph{width:auto}
.goal .prompt{--glyph:1.42em;margin:-.3em 0;vertical-align:-.35em}.goal:has(.prompt){line-height:1.55}
.kept{white-space:nowrap}
.notice{animation:gc-in .18s ease-out;text-wrap:balance}
`;

const MENUS = `
.menu{--f:max(calc(var(--u)*3.9),17px);z-index:auto;font:400 var(--f)/1.15 var(--sans);letter-spacing:.005em;color:var(--ink);gap:calc(var(--f)*.55);
 padding:calc(var(--py) + var(--u)*8) calc(var(--px) + var(--u)*9) calc(var(--py) + var(--u)*8) max(calc(var(--zx) + var(--u)*9),env(safe-area-inset-left));
 background:linear-gradient(90deg,#060709fa var(--zx),#060709ec calc(var(--zx) + var(--u)*56),#06070900 calc(var(--zx) + var(--u)*122))}
.menu h2{font-size:1.3em;font-weight:400;line-height:1.1}
.menu-list{gap:0;width:calc(var(--u)*72);max-width:100%;margin-left:calc(var(--f)*-1.35)}
.menu-item{border-radius:0;min-height:max(1.9em,44px);padding:0 .8em 0 1.35em;position:relative;gap:1em}
.menu-item.focus{background:var(--ink);color:var(--coal)}
.menu-item.focus::before{content:"";position:absolute;left:.52em;top:50%;transform:translateY(-54%);border:.27em solid #0000;border-left:.44em solid;border-right:0}
.menu-value{min-width:2.9em;gap:.2em}.menu-value .glyph{height:1.7em}
.menu-track{width:8.26em;height:.74em;border-radius:0;background:linear-gradient(90deg,currentColor calc(var(--v)*100%),color-mix(in srgb,currentColor 24%,#0000) 0);-webkit-mask:repeating-linear-gradient(90deg,#000 0 .28em,#0000 0 .42em);mask:repeating-linear-gradient(90deg,#000 0 .28em,#0000 0 .42em)}
.menu-track i{display:none}
.menu-hint{font-size:.8em;font-weight:400;color:var(--dim);min-height:2.4em;max-width:32em}
.menu-help{font-size:.8em;gap:1.5em;color:var(--dim)}.menu-help .glyph{height:1.9em}
.tabs{display:flex;align-items:center;gap:.15em;font-size:.9em;margin-left:-.4em}
.tabs button{all:unset;cursor:pointer;padding:.28em .55em .22em;color:var(--dim);border-bottom:.14em solid #0000}
.tabs button.on{color:var(--ink);border-color:var(--hot)}
.tabs .glyph{height:1.75em}.tabs button:has(.glyph){padding:0 .2em}
.page{justify-content:flex-start;padding-top:calc(var(--py) + var(--u)*8.5);background:linear-gradient(90deg,#060709fa var(--zx),#060709f2 calc(var(--zx) + var(--u)*80),#06070900 calc(var(--zx) + var(--u)*139))}.page .menu-list{width:calc(var(--u)*108)}.page .menu-item{min-height:1.66em}#stage[data-shape=wide] .page:not(.controls):has(.menu-item:nth-child(8)) .menu-item{min-height:1.56em}#stage[data-shape=wide] .page:not(.controls):has(.menu-item:nth-child(9)) .menu-item{min-height:1.39em}#stage[data-shape=wide] .page:not(.controls):has(.menu-item:nth-child(10)) .menu-item{min-height:1.25em}.touching .page .menu-item{min-height:48px}.page .menu-hint{min-height:2.4em}
.menu-label{white-space:nowrap}
.refused{flex:none;font-size:max(.74em,14px);line-height:1.3;color:var(--hot);max-width:36em}
.sheet .menu-list,.sheet .menu-hint,.sheet [data-do=select]{display:none}
.covered .art,.covered .foot{visibility:hidden!important}.covered::before{display:none}
.sheet{--wide:calc(var(--u)*100)}.sheet .body{box-sizing:border-box;max-width:var(--wide);padding-bottom:.25em;overflow-y:auto;scrollbar-width:none;flex:0 1 auto;min-height:0}
/* Where a page goes on below its edge it fades out there, and an arrow under the middle of it says so. */
.sheet.more .body{-webkit-mask-image:linear-gradient(#000 calc(100% - 2.7em),#0000 calc(100% - .3em));mask-image:linear-gradient(#000 calc(100% - 2.7em),#0000 calc(100% - .3em))}
.sheet .menu-help{position:relative}.sheet.more .menu-help::before{content:"";position:absolute;bottom:calc(100% + .3em);inset-inline-start:calc(min(100%,var(--wide))/2);margin-inline-start:-.7em;border:.7em solid #0000;border-top:.8em solid var(--ink);border-bottom:0}
.words p{margin:0 0 .5em;font-size:1.12em;line-height:1.25;max-width:26em;text-wrap:pretty}.words p:last-child{margin-bottom:0}
.keys{display:grid;grid-template-columns:repeat(2,minmax(0,max-content));gap:.35em 2.2em;margin-top:.7em}
.keys.two{grid-template-columns:repeat(2,minmax(0,max-content));align-items:start;gap:.7em 2.3em}.keys.two section{display:grid;gap:.35em}.keys h3,.menu-group{margin:0;font-weight:400;font-size:.92em;color:var(--hot)}.menu-group{margin:.55em 0 .05em 1.45em}.menu-group:first-child{margin-top:0}.menu-group+.menu-item{scroll-margin-top:2.4em}
.key{display:flex;align-items:center;gap:.7em}.key .g{display:flex;gap:.12em;flex:none}.key .glyph{height:1.85em}.key .touch-pic{width:1.85em;height:1.85em}
.how{background:#060709d9}#stage[data-shape=wide] .how{--wide:calc(var(--u)*160)}#stage[data-shape=wide] .how .words p{font-size:1.05em;max-width:none}#stage[data-shape=wide] .how .keys{grid-template-columns:repeat(2,auto);justify-content:start}.how .words:empty{display:none}
/* On a television the rules stand beside the buttons, and all one has to know is seen at once. No column is narrower than its longest word. */
@media (min-aspect-ratio:3/2){#stage[data-shape=wide] .how .body{display:grid;grid-template-columns:minmax(34%,1fr) fit-content(58%);gap:0 1.9em;align-items:start}#stage[data-shape=wide] .how .keys{margin-top:0;column-gap:1.5em}#stage[data-shape=wide] .how .words:empty+.keys:not(.two){grid-template-columns:repeat(3,auto)}
#stage[data-shape=wide] .how .two .key .glyph{height:1.6em}#stage[data-shape=wide] .how .two section{gap:.28em}}
.credits{background:#060709eb}.credits .body p{overflow-wrap:anywhere}
.roll p{margin:0 0 .75em;max-width:30em;line-height:1.25}.roll small{display:block;font-size:.8em;color:var(--dim)}
.pause{justify-content:flex-end}
/* The head of it stands above the rows and never under them: they are as high as it leaves them room for. */
.pause .deck{flex:none;margin:0 0 auto calc(var(--u)*-1);font-size:calc(var(--u)*8.4)}
.pause .menu-list{flex:0 1 auto;min-height:0}.pause .menu-item{flex:0 1 max(1.9em,44px);min-height:auto;padding-block:.085em}.pause:has(.menu-item:nth-child(7)) .deck p{margin-top:.6em}
.pause .deck p{font-size:max(calc(var(--u)*3.9),16px);margin:1.1em 0 0;max-width:20em;line-height:1.25;color:var(--ink)}
.pause .menu-hint{display:none}
.over:has(>.ask) :is(.message,.offers){visibility:hidden}
.menu.ask{justify-content:flex-end;align-items:center;text-align:center;padding:0 6% 8%;gap:calc(var(--u)*2.4);background:linear-gradient(0deg,#060709f0,#060709c0 26%,#06070900 58%);pointer-events:auto}
#stage:not([data-shape=portrait]) .menu.ask.up{justify-content:flex-start;padding:calc(var(--u)*17) 6% 0;background:linear-gradient(180deg,#060709f0,#060709c0 30%,#06070900 62%)}
.ask h2{font-size:1.25em;max-width:22em;text-shadow:0 .05em .2em #000}
.ask .menu-list{width:auto;margin:0;flex-direction:row;flex-wrap:wrap;justify-content:center;gap:.5em;overflow:visible}
.ask .menu-item{background:#1b1d22;box-shadow:inset 0 0 0 1px #eceae32b;padding:0 1.1em;min-width:7em;justify-content:center}.ask .menu-item.focus{background:var(--ink)}.ask .menu-item.focus::before{display:none}
.ask .menu-label{flex:0 1 auto}
.ask .menu-hint,.ask [data-do=back]{display:none}
.over:has(>:is(.leaf,.rows)) :is(.message,.offers){visibility:hidden}.menu.rows{pointer-events:auto}
.leaf{position:fixed;inset:0;pointer-events:auto;touch-action:none;cursor:none}
.leaf p{--glyph:1.7em;position:absolute;left:calc(var(--px)*2 + var(--pw) - var(--zx) - var(--u)*7.3);top:calc(var(--py) + var(--ph) - var(--u)*7.5);transform:translate(-100%,-100%);margin:0;display:flex;align-items:center;gap:.5em;white-space:nowrap;padding:.42em .85em .42em .6em;background:#08090be6;color:var(--ink);font:400 max(calc(var(--u)*3.9),15px)/1.2 var(--sans)}
.leaf .prompt{margin:0}:is(#stage,.pane)[data-says=yes]:not([data-shape=portrait])>.over>.leaf p{top:calc(var(--py) + var(--ph) - var(--u)*22.5);left:calc(var(--px)*2 + var(--pw) - var(--zx) - var(--u)*6);padding:.2em}:is(#stage,.pane)[data-says=yes]:not([data-shape=portrait])>.over>.leaf :is(span:not(.prompt,.prompt *),i){display:none}
.leaf i{font-style:normal;opacity:.62;margin-left:.35em}.leaf .glyph{height:1.7em}
.ask-time{position:absolute;left:50%;bottom:4%;height:calc(var(--u)*.7);width:calc(var(--left,1)*36%);transform:translateX(-50%);background:var(--hot)}
.foot{position:absolute;left:calc(var(--zx) - var(--px));right:calc(var(--zx) - var(--px));bottom:0;padding:0 calc(var(--u)*9) calc(var(--u)*8)}
.menu.title-menu,.menu.end-menu{position:static;padding:0;background:none;gap:0}
.title-menu .menu-hint,.title-menu .menu-help,.end-menu .menu-hint,.end-menu .menu-help{display:none}
.title-menu .menu-list,.end-menu .menu-list{display:grid;grid-template-columns:repeat(4,max-content) minmax(0,1fr);/* what a long line needs goes into the last column, and it breaks where the window ends */justify-content:start;width:auto;margin:0 0 0 -.6em;gap:0 .3em;overflow:visible}
.title-menu .menu-item,.end-menu .menu-item{padding:0 .6em;min-height:1.75em;text-shadow:0 0 .12em #000,0 .05em .3em #000}
.title-menu .menu-item.focus,.end-menu .menu-item.focus{text-shadow:none}.title-menu .menu-item::before,.end-menu .menu-item::before{display:none}
.title-menu [data-id=play]{grid-column:1/-1;justify-self:start;font-size:1.3em;margin-bottom:.28em;padding-left:.425em}.title-menu [data-id=play] .menu-label{display:none}
.title-menu [data-id=play].focus{background:none;color:var(--ink);text-shadow:0 0 .12em #000,0 .05em .3em #000}
.press{display:flex;align-items:center;gap:.42em}.press .glyph{height:1.6em}
.title-menu [data-id=play]:not(.focus) .press{opacity:.55}
.title-menu .menu-item:not([data-id=play]){font-size:.92em}
.end-menu .menu-item{font-size:1.1em;min-height:1.85em}
.end-menu [data-id=from]{grid-column:1/-1;justify-self:start}[data-id=from] .menu-label{white-space:normal;text-wrap:balance}
#stage:is([data-shape=portrait],[data-shape=landscape]) .foot [data-id=from]{justify-self:stretch;text-align:center;line-height:1.15}#stage:is([data-shape=portrait],[data-shape=landscape]) .foot [data-id=from] .menu-label{flex:0 1 auto;min-width:0}
#stage[data-shape=landscape] .foot [data-id=from]{padding:8px 10px;font-size:20px}
.odd{position:absolute;right:calc(var(--zx) - var(--px) + var(--u)*8);bottom:calc(var(--u)*8);max-width:15em;font-size:.8em;text-align:right;color:var(--hot);text-shadow:0 0 .12em #000,0 .05em .3em #000}
`;

const ART = `
.screen{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}
.title::before{content:"";position:absolute;inset:0;background:linear-gradient(0deg,#000d 0,#0007 24%,#0000 48%);transition:opacity .4s}

/* The title takes turns: the card, then the demo alone with one small line in the corner that is free. Paper and boards slide off, film fades. */
.title .art{transition:transform .3s cubic-bezier(0,.6,.3,1),opacity .12s}
.title .foot{transition:opacity .2s}
.title.away::before{opacity:0}
.title.away .art{transform:translateX(-108%) skewX(-7deg);opacity:0;visibility:hidden;transition:transform .36s cubic-bezier(.7,0,1,.7),opacity .1s .26s,visibility 0s .36s}
.title.away .tape,.title.away .evidence{transform:translate(-112%,9%) rotate(-5deg)}
.title .film{transition:opacity .6s}.title.away .film{transform:none;transition:opacity .9s,visibility 0s .9s}
.title.now :is(.art,.foot),.title.now::before{transition-duration:.09s!important;transition-delay:0s!important}
.attract{position:absolute;width:max-content;max-width:40%;--s:1;visibility:hidden;font-size:max(calc(var(--u)*3.5),14px);line-height:1.2;text-shadow:0 0 .14em #000,0 .06em .3em #000,0 0 .9em #0008}
.attract[data-side=right] .press{justify-content:flex-end}
.attract b{display:block;font:400 calc(1.5em*var(--s))/1.12 var(--sans);margin-bottom:.3em;text-wrap:balance}
.attract .press .glyph{height:1.5em}
#stage[data-style=tape] .attract b{font-family:${FACE.hand};font-size:calc(1.95em*var(--s))}#stage[data-style=evidence] .attract b{font-family:${FACE.typewriter};text-transform:uppercase}#stage[data-style=race] .attract b{font-family:${FACE.race};text-transform:uppercase}#stage[data-style=film] .attract{font-family:${FACE.film}}#stage[data-style=film] .attract b{font-family:${FACE.film}}#stage[data-style=network] .attract b{font-family:${FACE.network};text-transform:uppercase;color:#f6d31f;font-size:calc(1.7em*var(--s))}#stage[data-style=station] .attract b{text-transform:uppercase}
#stage[data-shape=wide] .title.away .foot,#stage[data-shape=wide] .title.away .odd{opacity:0;visibility:hidden;transition:opacity .25s,visibility 0s .25s}
#stage[data-shape=wide] .title.away:not(.covered) .attract[data-at=here]{visibility:visible;animation:gc-fade .4s .15s both}
@keyframes gc-fade{from{opacity:0}}
#stage[data-shape=wide] .title.away .attract .press{animation:gc-breathe 2.6s ease-in-out infinite}
@keyframes gc-breathe{50%{opacity:.62}}
#stage[data-shape=wide] .title{overflow:hidden}
#stage:has(.title.away:not(.covered)),#stage.alone{cursor:none}
#stage.alone .touch>.small{opacity:0;pointer-events:none;transition:opacity .35s}
/* A card that the game draws has the whole window; the footage shows through where it leaves it free. It fades, like film. */
#stage .screen .art.drawn{transform:none;background:none;transition:opacity .4s}#stage .title.away .art.drawn{opacity:0;transition:opacity .5s,visibility 0s .5s}.results.own::before{display:none}
.sheet.drawn{isolation:isolate;justify-content:flex-end;background:#060709}:is(.sheet.drawn,.pause.own)>canvas{z-index:-1}:is(.sheet.drawn,.pause.own) .menu-help button{padding:0 .8em 0 .5em;background:#08090be6;color:var(--ink)}
#stage .screens>.menu.pause.own{isolation:isolate;background:none}.pause.own .menu-item:not(.focus){background:#08090bd9}#stage .screens>.menu.pause.own .deck{position:static;align-self:flex-start;max-width:none;margin:0 0 8px;padding:.3em .6em;font-size:1em;background:#08090be6}#stage .screens>.menu.pause.own .deck p{margin:0}
#stage[data-shape=portrait] .pause.own .menu-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#stage[data-shape=portrait] .pause.own .menu-item{min-height:50px;padding-block:6px}#stage[data-shape=portrait] .pause.own .menu-item:first-child:nth-last-child(odd){grid-column:1/-1}#stage[data-shape=portrait] .pause.own .menu-label{white-space:normal;line-height:1.1}
.results::before{content:"";position:absolute;left:0;top:0;width:100%;height:100%;background:#000000a6}#stage:is([data-shape=portrait],[data-shape=landscape]) .results::before{left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}
/* The card has the left of a wide window, and the footage the rest; what comes in bands runs across all of it, and film stands in the middle. Upright it lies in the upper part. */
.art{position:absolute;left:calc(var(--zx) - var(--px));top:calc((var(--ph) - var(--ah))*.36);width:min(100%,var(--ah)*1.33333);height:var(--ah);--u:calc(var(--ah)/100)}
.art:is(.station,.network,.film){left:0;width:100%;--in:calc(var(--zx) - var(--px))}
.art h1,.art p,.art ul,.art dl,.art dd{margin:0;padding:0;font-weight:400}.art ul{list-style:none}
.art h1{--k:1}.row{display:block;white-space:nowrap}.broken .row{white-space:normal;overflow-wrap:anywhere}
/* Score and best stand in two columns; a new best is written the way each programme would shout. */
.art li b{font-weight:400}.art :is(.score,.best) span{display:inline-block;min-width:3.1em}.art li .prompt{--glyph:1.35em;margin:-.2em .06em;vertical-align:-.3em}.art :is(p,li){text-wrap:balance}
.paper{position:absolute;box-sizing:border-box;color:#1a1c22;background:${GRAIN},#ebe5d5;box-shadow:0 calc(var(--u)*.3) calc(var(--u)*.6) #0009,0 calc(var(--u)*1.2) calc(var(--u)*4) #0008}

.tape .paper{left:7%;top:17%;width:78%;padding:0 calc(var(--u)*4) calc(var(--u)*2.4);border-radius:calc(var(--u)*1.1);transform:rotate(-1.3deg)}
.tape header{display:flex;align-items:center;justify-content:space-between;margin:0 calc(var(--u)*-4);padding:calc(var(--u)*1.5) calc(var(--u)*4) calc(var(--u)*1.3);border-radius:calc(var(--u)*1.1) calc(var(--u)*1.1) 0 0;background:linear-gradient(#0000 78%,#d8472c 0 88%,#e9a23a 0),#20356d;color:#ebe5d5;font-size:calc(var(--u)*4.2);line-height:1.5}
.tape header span{font-size:.72em}
.tape h1{font:400 calc(var(--u)*21*var(--k))/.98 ${FACE.hand};color:#1b2550;padding:calc(var(--u)*3.4) 0 calc(var(--u)*.4);letter-spacing:.01em}
.tape p,.tape li{font:400 calc(var(--u)*7.4)/1.22 ${FACE.hand};color:#1b2550}
.results .tape .paper{top:7%;left:5%;width:68%}.results .tape h1{font-size:calc(var(--u)*15*var(--k));padding-bottom:calc(var(--u)*2.2)}.results .tape li{font-size:calc(var(--u)*5.9)}.results .tape footer i{font-size:calc(var(--u)*5)}
.tape p,.tape li,.tape footer{border-bottom:calc(var(--u)*.16) solid #7f93b880;padding-top:calc(var(--u)*.6)}
.tape .new span{display:inline-block;color:#b3202a;transform:rotate(-1.6deg);border-bottom:calc(var(--u)*.55) solid;border-radius:0 0 60% 30%/0 0 calc(var(--u)*1.2) calc(var(--u)*.5);padding:0 .15em}
.tape small{position:absolute;margin-top:calc(var(--u)*1);font-size:max(calc(var(--u)*2.5),10px);color:#20356d}
.tape footer{display:flex;align-items:center;gap:calc(var(--u)*1.4);font-size:max(calc(var(--u)*2.5),9px);color:#20356d;border:0;padding-top:calc(var(--u)*1.2)}
.tape footer i{margin-right:auto}.tape footer b{font-weight:400}.tape footer u{width:calc(var(--u)*2.7);height:calc(var(--u)*2.7);border:calc(var(--u)*.22) solid #20356d;position:relative;margin-left:calc(var(--u)*.6);margin-right:calc(var(--u)*-.7)}
.tape footer u:first-of-type::after{content:"";position:absolute;left:18%;top:-55%;width:48%;height:120%;border:solid #1b2550;border-width:0 calc(var(--u)*.6) calc(var(--u)*.6) 0;border-radius:40% 0 20% 0;transform:rotate(38deg)}
.tape footer i{font:400 calc(var(--u)*6.4)/1 ${FACE.hand};color:#1b2550}

.evidence .paper{left:7%;top:14.5%;width:74%;padding:.02px 0 calc(var(--u)*1.7);transform:rotate(.8deg);outline:calc(var(--u)*.35) solid #b3202a;outline-offset:calc(var(--u)*-1.15)}
.evidence header{background:#b3202a;color:#f3eee0;text-align:center;font-size:calc(var(--u)*8.2);line-height:1.32;text-transform:uppercase;letter-spacing:.24em;text-indent:.24em;margin:calc(var(--u)*.8) calc(var(--u)*.8) 0}
.evidence dl{display:grid;grid-template-columns:1.5fr 1fr 1fr;margin:0 calc(var(--u)*.9);border-bottom:calc(var(--u)*.25) solid #b3202a}
.evidence dl div{padding:calc(var(--u)*.9) calc(var(--u)*2) calc(var(--u)*.7);border-left:calc(var(--u)*.25) solid #b3202a}.evidence dl div:first-child{border:0}
.evidence dt,.evidence footer span{font-size:max(calc(var(--u)*2.2),10px);color:#b3202a;line-height:1.2}
.evidence dd,.evidence p,.evidence li,.evidence footer i{font:400 calc(var(--u)*4.2)/1.3 ${FACE.typewriter};color:#1d1e22}
.evidence h1{font:400 calc(var(--u)*13*var(--k))/1.08 ${FACE.typewriter};padding:calc(var(--u)*2.2) calc(var(--u)*3) calc(var(--u)*.4);text-transform:uppercase;letter-spacing:-.02em}
.evidence p,.evidence ul{padding:0 calc(var(--u)*3) calc(var(--u)*2)}
.evidence footer{display:flex;align-items:baseline;gap:calc(var(--u)*2);margin:0 calc(var(--u)*.9);padding:calc(var(--u)*.7) calc(var(--u)*2) 0;border-top:calc(var(--u)*.25) solid #b3202a}
.results .evidence .paper{top:9%;left:5%;width:68%}
.evidence em{position:absolute;right:4%;bottom:5%;font:400 calc(var(--u)*7.4)/1 var(--sans);text-transform:uppercase;letter-spacing:.04em;color:#24418f;border:calc(var(--u)*.7) solid;padding:.2em .35em .14em;transform:rotate(-11deg);opacity:.78;mix-blend-mode:multiply;-webkit-mask:${GRAIN},linear-gradient(#000d,#000d);mask:${GRAIN},linear-gradient(#000d,#000d)}
.evidence em.lost{color:#b3202a}.evidence .new{color:#b3202a;text-transform:uppercase}

.race .group{position:absolute;left:6.5%;right:2.5%;top:18%}
.results .race .group{top:13%}
.race h1{margin:calc(var(--u)*3) 0 0 calc(var(--u)*-1.4);font:400 calc(var(--u)*16*var(--k))/1.06 ${FACE.race};text-transform:uppercase;letter-spacing:.005em}
.race .row{position:relative;color:#f6f4ec;-webkit-text-stroke:calc(var(--u)*1.7) #c4152c;paint-order:stroke fill;padding:0 .12em}
.race .row::before{content:attr(data-t);position:absolute;left:.12em;top:0;z-index:-1;-webkit-text-stroke:calc(var(--u)*3.4) #0a0a0c;color:#0a0a0c;paint-order:stroke fill}
.race .tag{display:flex;width:max-content;font:400 calc(var(--u)*6)/1.36 ${FACE.gothic};transform:skewX(-12deg)}
.race .tag b{font-weight:400;background:#f2c81e;color:#0a0a0c;padding:.02em .5em .06em}.race .tag span{background:#0a0a0c;color:#f6f4ec;padding:.02em .6em .06em}
.race .new b{font-family:${FACE.gothic};background:#c4152c;color:#f6f4ec;-webkit-text-stroke:0;padding:0 .35em .04em;margin-right:.3em}.race .new span{color:#f6f4ec}
.race p,.race li{transform:skewX(-12deg);transform-origin:0 50%}
.race p,.race ul{margin-top:calc(var(--u)*2.4);font-size:calc(var(--u)*5.8);line-height:1.32;color:#f5d633;-webkit-text-stroke:calc(var(--u)*1.2) #0a0a0c;paint-order:stroke fill}

.film{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding-bottom:14%;color:#f3ecdb;text-shadow:0 0 calc(var(--u)*.4) #000a,0 calc(var(--u)*.3) calc(var(--u)*1.6) #000c;animation:gc-rise 2.4s ease-out}
.film h1{font:400 calc(var(--u)*10*var(--k))/1.16 ${FACE.film};letter-spacing:.05em;width:min(92%,calc(var(--u)*150))}
.film p,.film li{font:400 calc(var(--u)*4.7)/1.35 ${FACE.film};letter-spacing:.03em}
.film .new{font-style:italic}
.film h1::after{content:"";display:block;width:calc(var(--u)*17);height:calc(var(--u)*.35);margin:calc(var(--u)*2.8) auto calc(var(--u)*2.6);background:#f3ecdbcc}
@keyframes gc-rise{from{opacity:0}}
#stage[data-style=film] .foot .menu-list{grid-template-columns:repeat(4,max-content);justify-content:center;margin:0}#stage[data-style=film] .foot :is([data-id=play],[data-id=new]){justify-self:center}#stage[data-style=film][data-shape=wide] .title-menu [data-id=play]{margin-inline:-40em;max-width:calc(var(--pw) - var(--u)*12)}/* a long line does not push the short ones below it apart */#stage[data-style=film] .foot .menu{font-family:${FACE.film}}
#stage[data-style=film] .foot .press{justify-content:center;font-family:${FACE.film}}

.station .group{position:absolute;left:0;right:0;bottom:29%}
.results .station .group{bottom:23%}
/* Every row more in the title's menu, for two players or to go on from where one was, lifts the band: the line below it would lie under "Press Enter". */
#stage[data-shape=wide] .title:is(:has([data-id^=way]),:has([data-id=new])) :is(.station,.network) .group{bottom:35.5%}#stage[data-shape=wide] .title:has([data-id^=way]):has([data-id=new]) :is(.station,.network) .group{bottom:42%}
.station .band{position:relative;padding:calc(var(--u)*2.2) calc(var(--in) + var(--u)*39) calc(var(--u)*2.4) calc(var(--in) + var(--u)*9);background:linear-gradient(#2c4fc0,#13247a 70%,#0d1859);border-bottom:calc(var(--u)*1.7) solid #cf1f44;box-shadow:0 calc(var(--u)*1.1) 0 #000b}
.station h1{font-size:calc(var(--u)*10*var(--k));line-height:1.12;text-transform:uppercase;letter-spacing:.02em;word-spacing:.1em;color:#f4f3ee;text-shadow:.012em .014em 0 #050508,.024em .028em 0 #050508,.036em .042em 0 #050508,.048em .056em 0 #050508,.06em .07em 0 #050508}
.station p,.station ul{margin:calc(var(--u)*3) calc(var(--in) + var(--u)*9) 0;font-size:calc(var(--u)*5);line-height:1.25;color:#f0cb30;text-shadow:.02em .025em 0 #050508,.04em .05em 0 #050508,.06em .075em 0 #050508,.08em .1em 0 #050508}
.network .group{position:absolute;left:0;right:0;bottom:28.5%}.results .network .group{bottom:22%}
.network .net{display:flex;width:max-content;margin:0 0 calc(var(--u)*-.2) calc(var(--in) + var(--u)*9);font:400 calc(var(--u)*6.4)/1.3 ${FACE.network};letter-spacing:.03em;text-transform:uppercase;box-shadow:calc(var(--u)*1.2) calc(var(--u)*1.2) 0 #050507}
.network .net b,.network .net i{font-weight:400;font-style:normal;padding:.04em .5em 0}.network .net b{background:#f1efe6;color:#17348a}.network .net i{background:#c8201e;color:#f1efe6}
.network .band{position:relative;margin-right:calc(var(--in) + var(--u)*7);padding:calc(var(--u)*2.2) calc(var(--u)*3) calc(var(--u)*1.6) calc(var(--in) + var(--u)*9);background:repeating-linear-gradient(0deg,#ffffff12 0 calc(var(--u)*.5),#0000 0 calc(var(--u)*1.5)) 100% 0/46% 100% no-repeat,linear-gradient(#2f57c8,#0e1b55);border-top:calc(var(--u)*1.2) solid #f6d31f;border-bottom:calc(var(--u)*1.2) solid #c8201e;box-shadow:calc(var(--u)*1.4) calc(var(--u)*1.6) 0 #050507}
.network h1{font:400 calc(var(--u)*20*var(--k))/1 ${FACE.network};text-transform:uppercase;letter-spacing:.012em;word-spacing:.05em;color:#f6d31f;text-shadow:${pulled(6, 0.0115)}}
.results .network h1{font-size:calc(var(--u)*15*var(--k))}
.network p,.network li{font:400 calc(var(--u)*6.6)/1.24 ${FACE.network};letter-spacing:.02em;word-spacing:.08em;text-transform:uppercase;color:#f1efe6;text-shadow:${pulled(4, 0.021)}}
.network p{margin:calc(var(--u)*3.4) calc(var(--in) + var(--u)*9) 0}
.network ul{margin:calc(var(--u)*3.4) calc(var(--u)*7) 0 0}
.network li{padding:.05em .5em .02em calc(var(--in) + var(--u)*9);margin-bottom:calc(var(--u)*.7);width:max-content;max-width:100%;box-sizing:border-box;background:#0f1d5ae0}.network li:first-child{background:#f6d31f;color:#0a0a0c;text-shadow:none}.network .new{background:#c8201e}
.station .new{width:max-content;color:#f4f3ee;background:#cf1f44;padding:.02em .45em;margin:.12em 0 0 -.45em}
.station .sign{position:absolute;right:calc(var(--in) + var(--u)*7);top:50%;width:calc(var(--u)*30);height:calc(var(--u)*30);transform:translateY(-48%)}
`;

const PHONE = `
.touch-button,.touch-offer,.touch{font-family:var(--sans);font-weight:400}
.touch.resting{opacity:1}.touch.resting>:not(.touch-body){display:none}
.touch-offer{border-radius:0;color:var(--coal)}.touch-run{top:-31%}
.rocker{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:space-between;box-sizing:border-box;padding:calc(var(--r)*.32) 0;border-radius:var(--r);background:#1e2025d9;box-shadow:0 0 0 2px #eceae359,0 3px 8px #0007;touch-action:none;--v:0;font-size:calc(var(--r)*.62);line-height:1}
.rocker b{font-weight:400}.rocker span{max-width:92%;overflow:hidden;font-size:min(10.5px,calc(var(--r)*.34));line-height:1.1;text-align:center;white-space:nowrap}.rocker i{width:62%;height:26%;border-radius:calc(var(--r)*.22);background:linear-gradient(#54565e,#33353b);box-shadow:0 2px 6px #000a,inset 0 0 0 1.5px #eceae366;transform:translateY(calc(var(--v)*-70%))}
.touch.resting .rocker{display:none}

/* Fingers: rows are buttons, nothing is marked until it is touched. */
.touching .menu{--f:max(calc(var(--u)*3.6),17px)}
.touching .menu-item.focus{background:none;color:inherit;text-shadow:inherit}.touching .menu-item.focus::before{display:none}
.touching .menu-item{padding:0 1em;min-height:48px}
.touching .menu-list{margin-left:0;gap:8px;scrollbar-width:none}
.touching .menu:not(.title-menu,.end-menu) .menu-item,.touching .menu:not(.title-menu,.end-menu) .menu-item.focus{background:#22252b;box-shadow:inset 0 0 0 1px #eceae32b}
.touching .menu-item:active,.touching .menu .menu-item.focus:active{background:var(--ink)!important;color:var(--coal)}.touching .kind-slider:active{background:#2c3038!important;color:inherit}
.touching .menu-help [data-do=back]{min-height:48px;padding:0 1.6em 0 1em;font-size:1.15em;color:var(--ink);background:#22252b;box-shadow:inset 0 0 0 1px #eceae32b}
.touching .pause .menu-help,.touching .ask .menu-help{display:none}
.touching .kind-slider .menu-track{height:1em}
.touching .tabs{gap:0;margin:0}.touching .tabs button{min-height:46px;display:grid;place-items:center;padding:0 .7em}
.touching .title-menu .menu-list,.touching .end-menu .menu-list{gap:8px}

#stage:is([data-shape=portrait],[data-shape=landscape]) .title::before{display:none}
#stage[data-shape=portrait] .screen{left:0;top:0;width:100%;height:100%;background:none}
#stage[data-shape=portrait] .screen .art{inset:auto;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}
#stage[data-shape=portrait] .title .art{background:linear-gradient(0deg,#0008,#0000 40%)}
#stage[data-shape=portrait] .title .paper{top:19%;width:86%}#stage[data-shape=portrait] .station .sign{top:auto;bottom:calc(var(--u)*-2.5);transform:none}#stage[data-shape=portrait] :is(.station,.network) .group{bottom:12%}#stage[data-shape=portrait] .film{padding-bottom:0}#stage[data-shape=portrait] .race .group{top:23%}
#stage[data-shape=portrait] .foot{top:var(--deck);bottom:0;box-sizing:border-box;padding:0 22px max(5vh,env(safe-area-inset-bottom));display:flex;flex-direction:column;justify-content:center}
#stage[data-shape=portrait] .foot .menu-list{grid-template-columns:repeat(3,1fr);justify-content:stretch;gap:12px}
#stage[data-shape=portrait] .foot .menu-item{justify-content:center;min-height:62px;padding:0 6px;background:#22252b;box-shadow:inset 0 0 0 1px #eceae32b;font-size:17px;text-shadow:none;opacity:1}
#stage[data-shape=portrait] .foot .menu-label{flex:none}
#stage[data-shape=portrait] .foot .menu-item:first-child{grid-column:1/-1;justify-self:stretch;min-height:92px;margin:0;font-size:26px;background:var(--ink);color:var(--coal)}
#stage[data-shape=portrait] .end-menu .menu-list{grid-template-columns:repeat(2,1fr)}#stage[data-shape=portrait] .end-menu .menu-item:last-child:nth-child(even){grid-column:1/-1}
#stage[data-shape=portrait] .screens>.menu{top:var(--deck);padding:20px 22px max(22px,env(safe-area-inset-bottom));background:linear-gradient(#25262b,#191a1e 22%,#141518);justify-content:flex-start;gap:14px}
#stage[data-shape=portrait] .screens>.menu .menu-list{width:100%}
#stage[data-shape=portrait] .screens>.menu .menu-help{margin-top:auto}
#stage[data-shape=portrait] .screens>.menu.page{padding-top:10px}#stage[data-shape=portrait] .page h2{display:none}
/* Upright one hand holds the phone: rows and tabs stand at the foot, the tabs always in the same place, right above the way back. */
#stage[data-shape=portrait] .screens>.menu.page{justify-content:flex-end}#stage[data-shape=portrait] .page .menu-hint{order:1}#stage[data-shape=portrait] .page .menu-list{order:2}#stage[data-shape=portrait] .page .refused{order:3}#stage[data-shape=portrait] .page .tabs{order:4}#stage[data-shape=portrait] .screens>.menu.page .menu-help{order:5;margin-top:0}
#stage[data-shape=portrait] .tabs{margin:0 -12px;flex-wrap:wrap}.touching .tabs button{flex:1 1 auto}
#stage[data-shape=portrait] .p-game .menu-label{white-space:normal;line-height:1.15;padding:.35em 0}#stage:is([data-shape=portrait],[data-shape=landscape]) .p-game .menu-label i{display:block;margin:.15em 0 0}#stage[data-shape=portrait] .p-game .menu-value{flex:0 0 auto;max-width:54%;line-height:1.15;text-wrap:balance}
#stage[data-shape=portrait] .kind-slider{flex-wrap:wrap;gap:0 1em;padding:9px 1em 13px}#stage[data-shape=portrait] .kind-slider .menu-track{order:3;width:100%;height:18px}#stage[data-shape=portrait] .kind-slider .menu-label{line-height:28px}
#stage[data-shape=portrait] .words p{font-size:1.1em}#stage[data-shape=portrait] .keys{grid-template-columns:1fr;gap:10px;margin-top:16px}
#stage[data-shape=portrait] .screens>.menu.pause{justify-content:center}#stage[data-shape=portrait] .pause .deck{position:fixed;margin:0;left:calc(var(--u)*5);top:calc(var(--py) + var(--u)*5);max-width:62%;background:#08090be6;padding:calc(var(--u)*2.4) calc(var(--u)*3.4)}#stage[data-shape=portrait] .pause .deck p{margin:calc(var(--u)*2) 0 0;font-size:15px}
#stage[data-shape=portrait] .pause .menu-item{flex-basis:58px;min-height:auto;padding-block:10px;font-size:1.1em}
#stage[data-shape=portrait][data-deck=short] .page .menu-hint{display:none}
#stage[data-shape=portrait] .over .menu.ask{position:fixed;inset:var(--deck) 0 0;padding:16px 22px 7vh;justify-content:center;background:linear-gradient(#25262b,#191a1e 22%,#141518);gap:16px}
#stage[data-shape=portrait] .leaf p{left:22px;right:22px;top:calc(var(--py) + var(--ph) + 22px);transform:none;justify-content:center;min-height:62px;font-size:19px;background:#22252b;box-shadow:inset 0 0 0 1px #eceae32b}
#stage[data-shape=portrait] .ask h2{font-size:1.15em;flex:none}#stage[data-shape=portrait] .ask .menu-list{flex-flow:column nowrap;width:100%;flex:0 1 auto;min-height:0}#stage[data-shape=portrait] .ask .menu-item{flex:0 1 64px;min-height:40px;font-size:1.05em}#stage[data-deck=short] .ask h2{font-size:1em}#stage[data-deck=short] .over .menu.ask{gap:10px;padding:10px 18px 5vh}#stage[data-deck=short] .ask .menu-list{gap:5px}#stage[data-deck=short] .ask .menu-item{min-height:36px}

#stage[data-shape=landscape][data-bars=wide] .goal,#stage[data-shape=landscape][data-bars=wide] .notices{font-size:15px}#stage[data-shape=landscape][data-bars=wide] .notice{padding:.45em .6em}#stage[data-shape=landscape][data-bars=wide] .notice-close{display:none}
#stage[data-shape=landscape] .screen{left:0;top:0;width:100%;height:100%;background:none}
#stage[data-shape=landscape] .screen .art{inset:auto;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}
#stage[data-shape=landscape]{--foot:clamp(148px,calc(var(--px) + 14px),230px)}
#stage[data-shape=landscape] .screen .art:not(.station,.network){width:calc(100% - var(--px) - var(--foot) - 28px)}
#stage[data-shape=landscape] .over .menu.ask{background:linear-gradient(0deg,#060709f2 55%,#0607099e)}
#stage[data-shape=landscape] .foot{left:auto;right:max(14px,env(safe-area-inset-right));top:0;bottom:0;width:var(--foot);padding:0;display:flex;flex-direction:column;justify-content:center}
#stage[data-shape=landscape] .foot .menu-list{grid-template-columns:1fr;justify-content:stretch;gap:8px}
#stage[data-shape=landscape] .foot .menu-item{justify-content:center;min-height:50px;padding:0 6px;background:#22252bf0;box-shadow:inset 0 0 0 1px #eceae32b,0 2px 10px #0008;font-size:17px;text-shadow:none;opacity:1}
#stage[data-shape=landscape] .foot .menu-label{flex:none}
#stage[data-shape=landscape] .foot .menu-item:first-child{justify-self:stretch;min-height:92px;margin:0;font-size:22px;background:var(--ink);color:var(--coal)}
#stage[data-shape=landscape] .title .paper{top:16%;left:4%;width:93%}#stage[data-shape=landscape] .results .paper{left:4%;width:93%;top:9%}#stage[data-shape=landscape] :is(.station,.network) .group{bottom:16%}#stage[data-shape=landscape] .network :is(.band,p,ul){margin-right:calc(var(--foot) - var(--px) + 22px)}#stage[data-shape=landscape] .race .group{top:22%;left:3%}#stage[data-shape=landscape] .film{padding-bottom:0}
#stage[data-shape=landscape] .tabs{width:min(58vw,30em);gap:0}
#stage[data-shape=landscape] .screens>.menu{padding:calc(var(--u)*5) max(calc(var(--px)*.35),env(safe-area-inset-left),20px);gap:8px;background:linear-gradient(90deg,#060709fa 0,#060709ec 46%,#06070900 80%)}
#stage[data-shape=landscape] .screens>.menu .menu-list{width:min(58vw,30em)}
#stage[data-shape=landscape] .screens>.menu.sheet{background:#060709f0}
#stage[data-shape=landscape] .page h2,#stage[data-shape=landscape] .page .menu-hint{display:none}
#stage[data-shape=landscape] .pause .deck{margin-left:0}#stage[data-shape=landscape] .pause .deck p{margin-top:.5em;max-width:min(66vw,34em)}
/* Held sideways seven rows are too many for one column: two beside each other, and the first one across both. */
#stage[data-shape=landscape] .screens>.menu.pause{background:linear-gradient(90deg,#060709fa 0,#060709ec 62%,#06070900 94%)}
#stage[data-shape=landscape] .screens>.menu.pause .menu-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:minmax(min-content,50px);width:min(66vw,34em);gap:8px}#stage[data-shape=landscape] .pause .menu-item{min-height:auto;padding-block:9px}#stage[data-shape=landscape] .pause .menu-item:first-child{grid-column:1/-1}#stage[data-shape=landscape] .pause .menu-item:first-child:nth-last-child(2n+8){grid-column:auto}#stage[data-shape=landscape] .pause .menu-label{white-space:normal;line-height:1.1}
/* On a short deck a slider keeps to one line, or four of them would not fit. */
#stage[data-shape=portrait][data-deck=short] .kind-slider{flex-wrap:nowrap;padding:0 1em}#stage[data-shape=portrait][data-deck=short] .kind-slider .menu-track{order:0;flex:0 1 32vw;width:auto;height:1em}
/* Held sideways a phone has room for four rows, and most pages have more: two beside each other. */
#stage[data-shape=landscape] .screens>.menu.page{background:#060709f2}#stage[data-shape=landscape] .screens>.menu.page .menu-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:start;width:100%}#stage[data-shape=landscape] .page .menu-label{white-space:normal;line-height:1.15}#stage[data-shape=landscape] .page .menu-track{width:min(8.26em,17vw)}
`;

/** Where the picture fills the glass, everything lies on it: controls that let it through and yet stand out from snow and from night, and menus over a shade of it instead of on a panel. */
const WHOLE = `
#stage[data-fill=whole] .touch-body{display:none}
#stage[data-fill=whole] .touch{--rim:0 0 0 1.5px #f1eee4b8,0 0 0 3px #08090b80;color:#f6f3ea}
#stage[data-fill=whole] :is(.touch-stick:not(.flat),.touch-stick.flat::before,.touch-button,.rocker){background:#08090b6b;box-shadow:var(--rim)}
#stage[data-fill=whole] .touch-stick{opacity:1}#stage[data-fill=whole] :is(.touch-knob,.rocker i){background:#f1eee466;box-shadow:0 0 0 1px #08090b80}
#stage[data-fill=whole] .touch-button.down{background:#f1eee4e6;color:#17181b;box-shadow:0 0 0 1.5px #f1eee4,0 0 0 3px #08090b80}
#stage[data-fill=whole] .touch-button.on:not(.down){box-shadow:0 0 0 2.5px var(--hot),0 0 0 4px #08090b80}
#stage[data-fill=whole] :is(.touch-button:not(.down),.rocker,.touch-run) :is(svg,span,b){filter:drop-shadow(0 0 1.2px #000d)}
#stage[data-fill=whole] .touch-run{top:3%;width:21%;opacity:.8}#stage[data-fill=whole] .touch-offers{transform:translateY(calc(var(--raised,0px)*-1))}

#stage[data-fill=whole][data-shape=portrait]{--ah:min(var(--pw),var(--ph)*.6)}
#stage[data-fill=whole][data-shape=portrait] .screen .art{left:0;top:max(env(safe-area-inset-top),calc((var(--ph) - var(--ah))*.13));width:100%;height:var(--ah);background:none}
#stage[data-fill=whole][data-shape=portrait] :is(.title,.results) .paper{left:5%;top:13%;width:90%}
#stage[data-fill=whole][data-shape=portrait] .foot{top:auto;padding-bottom:max(7vh,calc(env(safe-area-inset-bottom) + 20px))}
#stage[data-fill=whole][data-shape=portrait] .foot .menu-item:not(:first-child){background:#16181ce0}
#stage[data-fill=whole][data-shape=portrait] .screens>.menu{top:0;padding:calc(env(safe-area-inset-top) + 20px) 22px max(22px,env(safe-area-inset-bottom));background:linear-gradient(#060709d9,#060709eb 30%)}
/* Who sets the brightness has to see what it does: above the rows the footage is there. */
#stage[data-fill=whole][data-shape=portrait] .screens>.menu.page{background:linear-gradient(0deg,#060709f2,#060709d9 22%,#060709b8 46%,#0607094d 76%,#0607094d)}#stage[data-fill=whole][data-shape=portrait] .page .menu-hint{color:var(--ink);text-shadow:0 0 .14em #000,0 .06em .3em #000,0 0 .9em #000c}
#stage[data-fill=whole][data-shape=portrait] .screens>.menu.pause{justify-content:flex-end;padding-bottom:max(7vh,calc(env(safe-area-inset-bottom) + 20px));background:linear-gradient(#060709fa,#060709f0 19%,#06070959 36%,#06070959 42%,#060709e0 60%)}
#stage[data-fill=whole][data-shape=portrait] .pause .deck{position:static;margin:0 0 auto;max-width:none;background:none;padding:0}#stage[data-fill=whole][data-shape=portrait] .pause .deck p{font-size:17px;margin-top:.8em}
#stage[data-fill=whole][data-shape=portrait] .over .menu.ask{inset:0;justify-content:flex-end;padding:0 22px max(7vh,calc(env(safe-area-inset-bottom) + 20px));background:linear-gradient(0deg,#060709f2,#060709d9 38%,#06070900 72%)}
#stage[data-fill=whole][data-shape=portrait] .leaf p{top:auto;bottom:max(5vh,calc(env(safe-area-inset-bottom) + 16px));background:#16181ce0}

#stage[data-fill=whole][data-shape=landscape]{--foot:clamp(148px,24vw,230px);--near:max(env(safe-area-inset-left),14px)}
#stage[data-fill=whole][data-shape=landscape] .screen .art{left:var(--near);top:0;width:min(calc(var(--ah)*1.33333),calc(100% - var(--near) - var(--foot) - max(14px,env(safe-area-inset-right)) - 14px))}
#stage[data-fill=whole][data-shape=landscape] .screen .art:is(.station,.network,.film){left:0;width:100%;--in:max(0px,calc(env(safe-area-inset-left) - var(--u)*4));--out:calc(var(--foot) + max(14px,env(safe-area-inset-right)) + 14px)}
#stage[data-fill=whole][data-shape=landscape] .station .band{padding-right:calc(var(--out) + var(--u)*34)}#stage[data-fill=whole][data-shape=landscape] .station .sign{right:calc(var(--out) + var(--u)*2)}#stage[data-fill=whole][data-shape=landscape] .network :is(.band,p,ul){margin-right:var(--out)}
#stage[data-fill=whole][data-shape=landscape] .screen .art.film{width:calc(100% - var(--foot) - max(14px,env(safe-area-inset-right)))}
#stage[data-fill=whole][data-shape=landscape] :is(.title,.results) .paper{left:3%;width:94%}
#stage[data-fill=whole][data-shape=landscape] .sheet{--wide:100vw}#stage[data-fill=whole][data-shape=landscape] .words p{max-width:none}#stage[data-fill=whole][data-shape=landscape] .keys:not(.two){grid-template-columns:repeat(3,auto);justify-content:start}
`;

/** A controller or a keyboard at a narrow window, a phone held upright for one: rows are as wide as the window, tabs take two lines if they have to, and a slider gives way to its name and its number. */
const NARROW = `
@media (max-width:600px){
#stage[data-shape=wide] .screens>.menu{--side:max(20px,env(safe-area-inset-left),env(safe-area-inset-right));padding-left:var(--side);padding-right:var(--side)}
#stage[data-shape=wide] .screens>.menu .menu-list{width:100%;margin-left:0}
#stage[data-shape=wide] .tabs{flex-wrap:wrap;margin:0 -4px;font-size:.8em}#stage[data-shape=wide] .tabs button{padding-inline:.35em}
#stage[data-shape=wide] .menu-track{flex:0 1 8.26em;width:auto;min-width:3.2em}
#stage[data-shape=wide] .page .menu-label{white-space:normal;line-height:1.1}#stage[data-shape=wide]:not([data-words=told]) .page .kind-slider .menu-label{white-space:nowrap;flex:1 0 auto}#stage[data-shape=wide] .page .menu-value{text-align:end}
#stage[data-shape=wide] .foot{padding-left:20px;padding-right:20px}#stage[data-shape=wide] .foot .menu-list{display:flex;flex-flow:row wrap}#stage[data-shape=wide] .foot :is([data-id=play],[data-id=new],[data-id=from],[data-id^=way]){flex:0 0 100%}
#stage[data-shape=wide] .attract{max-width:76%}
#stage[data-fill=whole][data-shape=wide]{--ah:min(var(--pw),var(--ph)*.6)}#stage[data-shape=wide] :is(.title,.results) .paper{left:5%;width:88%}
}
`;

/**
 * Other languages. `plain`: a title card with a letter its hand does not have, all of it in the device's own font. `[dir=rtl]`: from right to left, what stands beside the words changes sides with
 * them; the picture, the controls under the thumbs and the boards in the picture stay where they are. `data-words=told`: what one reads is no longer what the game was laid out with, longer
 * as a rule and with accents above the capitals.
 */
const OTHERS = `
.art.plain li b{font-weight:inherit}
.tape.plain :is(h1,p,li,footer i),#stage[data-style=tape] .attract.plain b{font-family:"Marker Felt","Segoe Print",cursive}
.evidence.plain :is(h1,p,li,dd,footer i),#stage[data-style=evidence] .attract.plain b{font-family:"Courier New",Courier,monospace;font-weight:700}
.race.plain h1,#stage[data-style=race] .attract.plain b{font-family:"Arial Black",Arial,sans-serif;font-weight:900;font-style:italic}.race.plain :is(p,li){font-weight:700}
:is(.film,#stage[data-style=film] .attract).plain :is(h1,p,li,b){font-family:Palatino,"Palatino Linotype","Book Antiqua",Georgia,serif}
.station.plain :is(h1,p,li),#stage[data-style=station] .attract.plain b{font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700}
:is(.network,#stage[data-style=network] .attract).plain :is(h1,p,li,b,i){font-family:"Helvetica Neue Condensed","Arial Narrow",Arial,sans-serif;font-weight:700}
#stage:is(:lang(ar),:lang(fa),:lang(ur),:lang(hi),:lang(mr),:lang(ne),:lang(bn),:lang(ta),:lang(te),:lang(th),:lang(my),:lang(km),:lang(lo)) *{letter-spacing:0!important}
#stage[data-shape=portrait] .title-menu .menu-list:is(:has([data-id=language]),:has([data-id^=own-]),:has([data-id=how]):has([data-id=home])){grid-template-columns:repeat(2,minmax(0,1fr))}#stage[data-shape=portrait] .title-menu .menu-list:has([data-id=language]) [data-id=home]{grid-column:1/-1}
#stage[data-shape=portrait] :is(.title-menu,.end-menu) [data-id^=own-] .menu-label{flex:0 1 auto;min-width:0;white-space:normal;line-height:1.15;text-align:center;text-wrap:balance}
#stage[data-shape=landscape] .title-menu .menu-list:has([data-id=language],[data-id=home],[data-id^=own-]) .menu-item{min-height:44px}#stage[data-shape=landscape] .title-menu .menu-list:has([data-id=language],[data-id=home],[data-id^=own-]) .menu-item:first-child{min-height:68px}
#stage[data-words=told][data-shape=portrait] .title-menu .menu-list:not(:has([data-id=language])){grid-template-columns:repeat(3,minmax(0,1fr))}
#stage[data-words=told]:is([data-shape=portrait],[data-shape=landscape]) .foot .menu-label{flex:0 1 auto;min-width:0;white-space:normal;overflow-wrap:anywhere;text-align:center;line-height:1.15}
#stage[data-words=told] .menu-label{white-space:normal;overflow-wrap:anywhere;hyphens:auto}.press .with{display:inline-flex;align-items:center}
#stage[data-words=told] .tape h1{padding-top:calc(var(--u)*4.2 + .1em)}/* room for É and À under the small word */#stage[data-words=told]:is(:lang(ar),:lang(fa),:lang(ur),:lang(hi),:lang(mr),:lang(ne),:lang(bn)) .tape h1{padding-top:calc(var(--u)*4 + .26em);line-height:1.12}/* these build upwards, into the small word above */#stage:is(:lang(ar),:lang(fa),:lang(ur)) .tape h1{padding-bottom:.24em}/* and the tails of these go far down */#stage:is(:lang(hi),:lang(mr),:lang(ne),:lang(bn)) .evidence header{padding-bottom:.14em}#stage:is(:lang(hi),:lang(mr),:lang(ne),:lang(bn)) .evidence h1{word-spacing:-.28em}#stage:is(:lang(hi),:lang(mr),:lang(ne),:lang(bn)) .evidence :is(p,li){word-spacing:-.25em}/* the space is that of a typewriter, the letters are not */#stage:is(:lang(ar),:lang(fa),:lang(ur)) .evidence header{line-height:1.14;padding-bottom:.34em}#stage:is(:lang(ar),:lang(fa),:lang(ur)) .evidence h1{padding-top:calc(var(--u)*2.2 + .14em);line-height:1.18}
/* Our own face has no letters for this language, only figures and signs, and those are bold: everything from the device then, in one weight. */
#stage[data-face=device]{--sans:"Helvetica Neue",Helvetica,Arial,sans-serif}

.goal[dir=rtl]{border-left:0;border-right:calc(var(--u)*.9) solid var(--hot);padding:.42em .6em .4em .7em}
.leaf p[dir=rtl] i{margin:0 .35em 0 0}
/* Keys lie as they do on the keyboard: left is left. */
:is(.goal,.notice)[dir=rtl] .prompt,.menu[dir=rtl] :is(.key .g,.words .prompt,.deck .prompt),.controls[dir=rtl] .menu-value{direction:ltr}.controls[dir=rtl] .menu-value{justify-content:flex-start}
.menu[dir=rtl]:not(.title-menu,.end-menu,.ask){padding-left:calc(var(--px) + var(--u)*9);padding-right:max(calc(var(--zx) + var(--u)*9),env(safe-area-inset-right));background:linear-gradient(270deg,#060709fa var(--zx),#060709ec calc(var(--zx) + var(--u)*56),#06070900 calc(var(--zx) + var(--u)*122))}
.menu.page[dir=rtl]{background:linear-gradient(270deg,#060709fa var(--zx),#060709f2 calc(var(--zx) + var(--u)*80),#06070900 calc(var(--zx) + var(--u)*139))}.menu.how[dir=rtl]{background:#060709d9}.menu.credits[dir=rtl]{background:#060709eb}
#stage[data-shape=landscape] .screens>.menu[dir=rtl]:not(.sheet){background:linear-gradient(270deg,#060709fa 0,#060709ec 46%,#06070900 80%)}
#stage:not(.touching) .menu[dir=rtl]:not(.title-menu,.end-menu,.ask) :is(.menu-list){margin-left:0;margin-right:calc(var(--f)*-1.35)}#stage:not(.touching) .menu[dir=rtl]:not(.title-menu,.end-menu,.ask) .menu-item{padding:0 1.35em 0 .8em}
.menu[dir=rtl] .menu-item.focus::before{left:auto;right:.52em;transform:translateY(-54%) scaleX(-1)}.menu[dir=rtl] .menu-group{margin:.55em 1.45em .05em 0}
.menu[dir=rtl] .tabs{margin-left:0;margin-right:-.4em}
.menu[dir=rtl] .deck{margin-left:0;margin-right:calc(var(--u)*-1)}
#stage[data-shape=wide] :is(.title-menu,.end-menu)[dir=rtl] .menu-list{margin:0 -.6em 0 0}
#stage[data-shape=wide] .screen[dir=rtl] .odd{right:auto;left:calc(var(--zx) - var(--px) + var(--u)*8);text-align:left}
#stage[data-shape=wide] .screen[dir=rtl] .art:not(.station,.network,.film){left:auto;right:calc(var(--zx) - var(--px))}
#stage[data-shape=wide] .screen[dir=rtl] .paper{left:auto;right:7%}#stage[data-shape=wide] .results[dir=rtl] .paper{right:5%}
.title[dir=rtl].away .art{transform:translateX(108%) skewX(7deg)}.title[dir=rtl].away :is(.tape,.evidence){transform:translate(112%,9%) rotate(5deg)}.title[dir=rtl].away .film{transform:none}
[dir=rtl] .tape footer i{margin:0 0 0 auto}[dir=rtl] .tape footer u{margin-left:calc(var(--u)*-.7);margin-right:calc(var(--u)*.6)}
[dir=rtl] .evidence dl div{border-left:0;border-right:calc(var(--u)*.25) solid #b3202a}[dir=rtl] .evidence dl div:first-child{border:0}[dir=rtl] .evidence em{right:auto;left:4%}
[dir=rtl] .race .group{left:2.5%;right:6.5%}[dir=rtl] .race h1{margin:calc(var(--u)*3) calc(var(--u)*-1.4) 0 0}[dir=rtl] .race .row::before{left:auto;right:.12em}[dir=rtl] .race :is(p,li){transform-origin:100% 50%}[dir=rtl] .race .new b{margin:0 0 0 .3em}
#stage[data-shape=wide] [dir=rtl] .station .band{padding-left:calc(var(--in) + var(--u)*39);padding-right:calc(var(--in) + var(--u)*9)}#stage[data-shape=wide] [dir=rtl] .station .sign{right:auto;left:calc(var(--in) + var(--u)*7)}[dir=rtl] .station .new{margin:.12em -.45em 0 0}
/* A phone on its side has the buttons at the right, where these rows begin: they stand below the title then, and not under the buttons. */
#stage[data-shape=landscape] [dir=rtl] .station :is(p,ul){margin-right:calc(var(--foot) - var(--px) + 22px + var(--u)*34)}#stage[data-fill=whole][data-shape=landscape] [dir=rtl] .station :is(p,ul){margin-right:calc(var(--out) + var(--u)*34)}
#stage[data-shape=wide] [dir=rtl] .network .net{margin:0 calc(var(--in) + var(--u)*9) calc(var(--u)*-.2) 0}#stage[data-shape=wide] [dir=rtl] .network .band{margin:0 0 0 calc(var(--in) + var(--u)*7);padding-left:calc(var(--u)*3);padding-right:calc(var(--in) + var(--u)*9)}#stage[data-shape=wide] [dir=rtl] .network ul{margin:calc(var(--u)*3.4) 0 0 calc(var(--u)*7)}#stage[data-shape=wide] [dir=rtl] .network li{padding:.05em calc(var(--in) + var(--u)*9) .02em .5em}
`;
