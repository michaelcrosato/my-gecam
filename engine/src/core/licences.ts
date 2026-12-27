/** What each licence asks to be shown with the work. The credits page of every game ends with the ones it needs. */
const MIT = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

/** What a thing of the library is called where players read who made it: the first words of what the index says about it, 'Fast, scared breathing' as well as 'Six-shot .357 revolver'. In a finished game the packer has put them there (`called`). */
export const calledOf = (i: { id: string; kind?: string; about?: string; called?: string }): string => i.called ?? (/^(person|crew|arm|sleeve)$/.test(i.kind ?? '') ? 'People' : /^(?:[\w-]+, )?(?:[^;:,.()]|\.(?=\d))*[^;:,.()\s]/.exec(i.about ?? '')?.[0] || i.id.replace(/_/g, ' '));
/** Has its maker to be named? */
export const named = (i: { licence: string }): boolean => !/^CC0|public domain/i.test(i.licence);
export function notices(used: readonly { licence: string; author: string }[]): string[] {
  const has = (id: RegExp) => used.some((x) => id.test(x.licence)), out: string[] = [];
  if (has(/^CC[- ]BY[- ]4/)) out.push('CC BY 4.0, creativecommons.org/licenses/by/4.0. Cut, converted or changed for this game.');
  if (has(/^CC[- ]BY[- ]3/)) out.push('CC BY 3.0, creativecommons.org/licenses/by/3.0. Cut, converted or changed for this game.');
  if (has(/^OFL/)) out.push('SIL Open Font License 1.1, openfontlicense.org');
  if (has(/^GUST/)) out.push('GUST Font License, www.gust.org.pl/fonts/licenses');
  if (has(/CMU/)) out.push('Some movements were obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.');
  const own = ['three.js, Copyright 2010-2026 three.js authors', 'meshoptimizer, Copyright 2016-2026 Arseny Kapoulkine'];
  if (used.some((x) => x.licence === 'MIT' && /Microsoft/.test(x.author))) own.push('Microsoft Rocketbox Avatar Library, Copyright 2020 Microsoft');
  return [...out, `${own.join('. ')}. MIT License: ${MIT}`];
}
