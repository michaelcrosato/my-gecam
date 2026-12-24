import { MENU_CSS, NOTICE_CSS, PROMPT_CSS, TOUCH_CSS } from '../input/index.ts';
import { FACE } from './lettering.ts';

/** Puts the style sheet into the page, once. The input module's own comes first; ours goes on top. */
export function sheetOfStyles(): void {
  if (document.getElementById('gecam-ui')) return;
  const s = document.createElement('style'); s.id = 'gecam-ui'; s.textContent = MENU_CSS + PROMPT_CSS + NOTICE_CSS + TOUCH_CSS + BASE + HUD + MENUS + ART + PHONE;
  document.head.append(s);
}

/** Paper that is not quite flat: a little noise, made by the browser itself. */
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .32 0 0 0 0 .27 0 0 0 0 .18 0 0 0 .55 -.17"/></filter><rect width="240" height="240" filter="url(#n)"/></svg>')}")`;

// --px --py --pw --ph: where the picture is. --u: a hundredth of its height, the measure for everything on it.
const BASE = `
#stage{--ink:#f1eee4;--dim:#c3bfb3;--coal:#08090b;--hot:#ffb938;--red:#c4152c;--sans:${FACE.broadcast};--u:10px;--held:0;--deck:0px;position:fixed;inset:0;background:#000;overflow:hidden;color:var(--ink);font:400 calc(var(--u)*3.6)/1.2 var(--sans);user-select:none;-webkit-user-select:none;cursor:default;outline:none}
#picture{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}
#stage [hidden]{display:none!important}
.rom{height:1em;width:auto;display:block}
.screens{position:absolute;inset:0;z-index:20;pointer-events:none}.screens>*{pointer-events:auto}
.veil{position:absolute;inset:0;z-index:40;background:#000;opacity:0;visibility:hidden;transition:opacity .35s,visibility 0s .35s}
.veil.on,.veil.blue{opacity:1;visibility:visible;transition:none}
.tube,.standby{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph);box-sizing:border-box}
.tube{background:#1a27a6;padding:calc(var(--u)*9) calc(var(--u)*9);font-size:calc(var(--u)*7.6)}
.tube p{font-size:max(calc(var(--u)*3.6),15px);max-width:34em;margin:1em 0}
.bar{display:block;position:absolute;left:calc(var(--u)*9);bottom:calc(var(--u)*10);width:calc(var(--u)*76);height:calc(var(--u)*4);background:#ffffff40;-webkit-mask:repeating-linear-gradient(90deg,#000 0 calc(var(--u)*2.4),#0000 0 calc(var(--u)*3.2));mask:repeating-linear-gradient(90deg,#000 0 calc(var(--u)*2.4),#0000 0 calc(var(--u)*3.2))}
.bar b{display:block;height:100%;width:calc(var(--share,0)*100%);background:var(--ink)}
.standby{padding:calc(var(--u)*7) calc(var(--u)*8);font-size:calc(var(--u)*7.2);color:#d9d6cc}.standby .rom{margin-left:auto;animation:gc-blink 1s steps(1) infinite}
@keyframes gc-blink{60%{opacity:0}}
.look{position:absolute;z-index:9;left:50%;top:calc(var(--py) + var(--ph)*.6);transform:translateX(-50%);pointer-events:none}
`;

const HUD = `
.over{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph);z-index:8;pointer-events:none}
.glyph{height:1em}
.prompt{--glyph:max(calc(var(--u)*6.6),34px)}
.prompt-text{font:400 .55em/1.1 var(--sans);letter-spacing:.01em;color:var(--ink);text-shadow:0 0 .1em #000,0 .05em .16em #000,0 0 .5em #0009}
.offers{position:absolute;left:0;right:0;bottom:37%;display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*1.4)}
.offer{position:relative;left:auto;bottom:auto;transform:none}
.offer::after{bottom:-.9vh;height:calc(var(--u)*.8);border-radius:0;width:calc(max(var(--hold,0),var(--held,0))*100%)}
.message{position:absolute;left:7%;top:27%;width:43%;display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--u)*1.6)}
#stage[data-side=right] .message{left:auto;right:6%;align-items:flex-end}
.goal{opacity:0;transition:opacity .4s;font-size:calc(var(--u)*4.4);line-height:1.22;min-height:0}
.goal.on{opacity:1;transition:none}
.goal span{display:inline;background:var(--coal);box-decoration-break:clone;-webkit-box-decoration-break:clone;padding:.16em .5em .14em;box-shadow:-.2em 0 0 var(--hot)}
.goal span *{display:inline-block;padding:0;box-shadow:none}
.notices{position:static;width:100%;transform:none;gap:calc(var(--u)*1.2);font:400 max(calc(var(--u)*3.7),16px)/1.25 var(--sans)}
.notice{border-radius:0;background:#08090be6;color:var(--ink);padding:.5em .7em;grid-template-columns:1fr;width:fit-content;max-width:100%;box-sizing:border-box}
.notice b{color:var(--hot);font-weight:400;font-size:.86em}
.notice .prompt{--glyph:1.75em;margin:-.3em .06em;vertical-align:middle}
.notice-close:empty{display:none}
.touch-pic{display:inline-block;width:1.5em;height:1.5em;vertical-align:-.4em}.touch-pic svg{width:100%;height:100%}
.goal .prompt{--glyph:1.5em;vertical-align:-.35em}
`;

const MENUS = `
.menu{--f:max(calc(var(--u)*3.9),17px);z-index:auto;font:400 var(--f)/1.15 var(--sans);letter-spacing:.005em;color:var(--ink);gap:calc(var(--f)*.55);
 padding:calc(var(--py) + var(--u)*8) calc(var(--px) + var(--u)*9);
 background:linear-gradient(90deg,#060709f2 var(--px),#060709de calc(var(--px) + var(--pw)*.45),#06070900 calc(var(--px) + var(--pw)*.9))}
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
.page .menu-hint{min-height:1.3em}
.sheet .body{max-width:calc(var(--u)*100);overflow-y:auto;scrollbar-width:none;flex:0 1 auto;min-height:0}
.words p{margin:0 0 .5em;font-size:1.12em;line-height:1.25;max-width:26em}
.keys{display:grid;grid-template-columns:repeat(2,minmax(0,max-content));gap:.35em 2.2em;margin-top:.7em}
.key{display:flex;align-items:center;gap:.7em}.key .glyph{height:1.85em}
.how{background:#060709d9}.credits{background:#060709eb}
.roll p{margin:0 0 .75em;max-width:30em;line-height:1.25}.roll small{display:block;font-size:.8em;color:var(--dim)}
.pause{justify-content:flex-end}
.pause .deck{position:absolute;left:calc(var(--px) + var(--u)*8);top:calc(var(--py) + var(--u)*8);font-size:calc(var(--u)*8.4)}
.pause .deck p{font-size:max(calc(var(--u)*3.9),16px);margin:1.1em 0 0;max-width:20em;line-height:1.25;color:var(--ink)}
.pause .menu-hint{display:none}
.menu.ask{justify-content:flex-end;align-items:center;text-align:center;padding:0 6% 8%;gap:calc(var(--u)*2.4);background:linear-gradient(0deg,#060709f0,#060709c0 26%,#06070900 58%);pointer-events:auto}
.ask h2{font-size:1.25em;max-width:22em;text-shadow:0 .05em .2em #000}
.ask .menu-list{width:auto;margin:0;flex-direction:row;flex-wrap:wrap;justify-content:center;gap:.5em;overflow:visible}
.ask .menu-item{background:#1b1d22;padding:0 1.1em;min-width:7em;justify-content:center}.ask .menu-item.focus{background:var(--ink)}.ask .menu-item.focus::before{display:none}
.ask .menu-label{flex:0 1 auto}
.ask .menu-hint,.ask [data-do=back]{display:none}
.ask-time{position:absolute;left:50%;bottom:4%;height:calc(var(--u)*.7);width:calc(var(--left,1)*36%);transform:translateX(-50%);background:var(--hot)}
.foot{position:absolute;left:0;right:0;bottom:0;padding:0 calc(var(--u)*9) calc(var(--u)*8)}
.menu.title-menu,.menu.end-menu{position:static;padding:0;background:none;gap:0}
.title-menu .menu-hint,.title-menu .menu-help,.end-menu .menu-hint,.end-menu .menu-help{display:none}
.title-menu .menu-list,.end-menu .menu-list{width:auto;margin:0 0 0 -.7em;flex-direction:row;flex-wrap:wrap;gap:0 .3em;overflow:visible}
.title-menu .menu-item,.end-menu .menu-item{padding:0 .7em;min-height:1.75em;text-shadow:0 0 .12em #000,0 .05em .3em #000}
.title-menu .menu-item.focus,.end-menu .menu-item.focus{text-shadow:none}.title-menu .menu-item::before,.end-menu .menu-item::before{display:none}
.title-menu [data-id=play]{flex:1 0 100%;font-size:1.3em;margin-bottom:.28em}.title-menu [data-id=play] .menu-label{display:none}
.title-menu [data-id=play].focus{background:none;color:var(--ink);text-shadow:0 0 .12em #000,0 .05em .3em #000}
.press{display:flex;align-items:center;gap:.42em}.press .glyph{height:1.6em}
.title-menu [data-id=play]:not(.focus) .press{opacity:.55}
.title-menu .menu-item:not([data-id=play]){font-size:.92em;transition:opacity .6s}
.title.idle .menu-item:not([data-id=play]){opacity:0}
.end-menu .menu-item{font-size:1.1em;min-height:1.85em}
.odd{position:absolute;right:calc(var(--u)*8);top:calc(var(--u)*8);max-width:16em;font-size:.75em;text-align:right;color:var(--hot)}
`;

const ART = `
.screen{position:absolute;left:var(--px);top:var(--py);width:var(--pw);height:var(--ph)}
.title{background:linear-gradient(0deg,#000d 0,#0007 24%,#0000 48%)}
.results{background:#000000a6}
.art{position:absolute;inset:0}
.art h1,.art p,.art ul,.art dl,.art dd{margin:0;padding:0;font-weight:400}.art ul{list-style:none}
.art h1{--k:1}.row{display:block;white-space:nowrap}
.paper{position:absolute;box-sizing:border-box;color:#1a1c22;background:${GRAIN},#ebe5d5;box-shadow:0 calc(var(--u)*.3) calc(var(--u)*.6) #0009,0 calc(var(--u)*1.2) calc(var(--u)*4) #0008}

.tape .paper{left:7%;top:17%;width:78%;padding:0 calc(var(--u)*4) calc(var(--u)*2.4);border-radius:calc(var(--u)*1.1);transform:rotate(-1.3deg)}
.tape header{display:flex;align-items:center;justify-content:space-between;margin:0 calc(var(--u)*-4);padding:calc(var(--u)*1.5) calc(var(--u)*4) calc(var(--u)*1.3);border-radius:calc(var(--u)*1.1) calc(var(--u)*1.1) 0 0;background:linear-gradient(#0000 78%,#d8472c 0 88%,#e9a23a 0),#20356d;color:#ebe5d5;font-size:calc(var(--u)*4.2);line-height:1.5}
.tape header span{font-size:.72em}
.tape h1{font:400 calc(var(--u)*21*var(--k))/.98 ${FACE.hand};color:#1b2550;padding:calc(var(--u)*2.6) 0 calc(var(--u)*.6);letter-spacing:.01em}
.tape p,.tape li{font:400 calc(var(--u)*7.4)/1.22 ${FACE.hand};color:#1b2550}
.tape p,.tape li,.tape footer{border-bottom:calc(var(--u)*.16) solid #7f93b880;padding-top:calc(var(--u)*.6)}
.tape footer{display:flex;align-items:baseline;gap:1em;font-size:calc(var(--u)*2.6);color:#20356d;border:0;padding-top:calc(var(--u)*1.6)}
.tape footer i{font:400 calc(var(--u)*6.4)/1 ${FACE.hand};color:#1b2550}

.evidence .paper{left:7%;top:13%;width:74%;padding:0 0 calc(var(--u)*2);transform:rotate(.8deg);outline:calc(var(--u)*.35) solid #b3202a;outline-offset:calc(var(--u)*-.9)}
.evidence header{background:#b3202a;color:#f3eee0;text-align:center;font-size:calc(var(--u)*8.2);line-height:1.32;text-transform:uppercase;letter-spacing:.24em;text-indent:.24em;margin:calc(var(--u)*.9) calc(var(--u)*.9) 0}
.evidence dl{display:grid;grid-template-columns:1.5fr 1fr 1fr;margin:0 calc(var(--u)*.9);border-bottom:calc(var(--u)*.25) solid #b3202a}
.evidence dl div{padding:calc(var(--u)*.9) calc(var(--u)*2) calc(var(--u)*.7);border-left:calc(var(--u)*.25) solid #b3202a}.evidence dl div:first-child{border:0}
.evidence dt,.evidence footer span{font-size:calc(var(--u)*2.2);color:#b3202a;line-height:1.2}
.evidence dd,.evidence p,.evidence li,.evidence footer i{font:400 calc(var(--u)*4.2)/1.3 ${FACE.typewriter};color:#1d1e22}
.evidence h1{font:400 calc(var(--u)*13*var(--k))/1.08 ${FACE.typewriter};padding:calc(var(--u)*2.2) calc(var(--u)*3) calc(var(--u)*.4);text-transform:uppercase;letter-spacing:-.02em}
.evidence p,.evidence ul{padding:0 calc(var(--u)*3) calc(var(--u)*2)}
.evidence footer{display:flex;align-items:baseline;gap:calc(var(--u)*2);margin:0 calc(var(--u)*.9);padding:calc(var(--u)*.7) calc(var(--u)*2) 0;border-top:calc(var(--u)*.25) solid #b3202a}
.evidence em{position:absolute;right:5%;bottom:20%;font:400 calc(var(--u)*7.4)/1 var(--sans);text-transform:uppercase;letter-spacing:.04em;color:#24418f;border:calc(var(--u)*.7) solid;padding:.2em .35em .14em;transform:rotate(-11deg);opacity:.78;mix-blend-mode:multiply;-webkit-mask:${GRAIN},linear-gradient(#000d,#000d);mask:${GRAIN},linear-gradient(#000d,#000d)}
.evidence em.lost{color:#b3202a}

.race h1{position:absolute;left:5%;right:3%;top:31%;font:400 calc(var(--u)*16.5*var(--k))/1.02 ${FACE.race};text-transform:uppercase;letter-spacing:-.01em}
.race .row{position:relative;color:#f6f4ec;-webkit-text-stroke:calc(var(--u)*1.7) #c4152c;paint-order:stroke fill;padding:0 .12em}
.race .row::before{content:attr(data-t);position:absolute;left:.12em;top:0;z-index:-1;-webkit-text-stroke:calc(var(--u)*3.4) #0a0a0c;color:#0a0a0c;paint-order:stroke fill}
.race .tag{position:absolute;left:6.5%;top:18.5%;display:flex;font:400 calc(var(--u)*6)/1.36 ${FACE.gothic};transform:skewX(-12deg)}
.race .tag b{font-weight:400;background:#f2c81e;color:#0a0a0c;padding:.02em .5em .06em}.race .tag span{background:#0a0a0c;color:#f6f4ec;padding:.02em .6em .06em}
.race p,.race ul{position:absolute;left:6.5%;top:calc(31% + var(--u)*21);font-size:calc(var(--u)*5.6);line-height:1.3;transform:skewX(-12deg);transform-origin:0 0;color:#f5d633;-webkit-text-stroke:calc(var(--u)*1.2) #0a0a0c;paint-order:stroke fill}
.race h1:has(.row+.row)~p,.race h1:has(.row+.row)~ul{top:calc(31% + var(--u)*37)}

.film{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding-bottom:14%;color:#f3ecdb;text-shadow:0 0 calc(var(--u)*.4) #000a,0 calc(var(--u)*.3) calc(var(--u)*1.6) #000c;animation:gc-rise 2.4s ease-out}
.film h1{font:400 calc(var(--u)*10*var(--k))/1.16 ${FACE.film};letter-spacing:.05em;width:92%}
.film p,.film li{font:400 calc(var(--u)*4.7)/1.35 ${FACE.film};letter-spacing:.03em}
.film h1::after{content:"";display:block;width:calc(var(--u)*17);height:calc(var(--u)*.35);margin:calc(var(--u)*2.8) auto calc(var(--u)*2.6);background:#f3ecdbcc}
@keyframes gc-rise{from{opacity:0}}

.station .band{position:absolute;left:0;right:0;top:41%;padding:calc(var(--u)*2.2) calc(var(--u)*34) calc(var(--u)*2.4) calc(var(--u)*9);background:linear-gradient(#2c4fc0,#13247a 70%,#0d1859);border-bottom:calc(var(--u)*1.7) solid #cf1f44;box-shadow:0 calc(var(--u)*1.1) 0 #000b}
.station h1{font-size:calc(var(--u)*9.6*var(--k));line-height:1.12;text-transform:uppercase;letter-spacing:.02em;word-spacing:.1em;color:#f4f3ee;text-shadow:.012em .014em 0 #050508,.024em .028em 0 #050508,.036em .042em 0 #050508,.048em .056em 0 #050508,.06em .07em 0 #050508}
.station p,.station ul{position:absolute;left:calc(var(--u)*9);right:calc(var(--u)*36);top:calc(41% + var(--u)*20);font-size:calc(var(--u)*5);line-height:1.25;color:#f0cb30;text-shadow:.02em .025em 0 #050508,.04em .05em 0 #050508,.06em .075em 0 #050508,.08em .1em 0 #050508}
.station h1:has(.row+.row){font-size:calc(var(--u)*8.8*var(--k))}
.station .band:has(.row+.row)~p,.station .band:has(.row+.row)~ul{top:calc(41% + var(--u)*30)}
.station .sign{position:absolute;right:calc(var(--u)*7);top:calc(41% - var(--u)*6);width:calc(var(--u)*30);height:calc(var(--u)*30)}
`;

const PHONE = `
.touch-button,.touch-offer,.touch{font-family:var(--sans);font-weight:400}
.touch.resting{opacity:1}.touch.resting>:not(.touch-body){display:none}
.touch-offer{border-radius:0;color:var(--coal);position:relative}.touch-offer::after{content:"";position:absolute;left:0;bottom:0;height:5px;width:calc(var(--held)*100%);background:var(--coal)}
.rocker{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:space-between;box-sizing:border-box;padding:calc(var(--r)*.32) 0;border-radius:var(--r);background:#1e2025d9;box-shadow:0 0 0 2px #eceae359,0 3px 8px #0007;touch-action:none;--v:0;font-size:calc(var(--r)*.62);line-height:1}
.rocker b{font-weight:400}.rocker i{width:62%;height:26%;border-radius:calc(var(--r)*.22);background:linear-gradient(#54565e,#33353b);box-shadow:0 2px 6px #000a,inset 0 0 0 1.5px #eceae366;transform:translateY(calc(var(--v)*-70%))}
.touch.resting .rocker{display:none}
`;
