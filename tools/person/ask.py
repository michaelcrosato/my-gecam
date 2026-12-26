"""What the image model is asked for: four requests a person. `who` is what adults.said() makes of a description: it says in each of them that this is a grown-up, and
of which age. Needs nothing but Python."""

ABOVE = 'from behind and above'
SNAP = '''Amateur snapshot photos, 1991, disposable camera, muted colours, flat overcast daylight that comes from everywhere: no sun, no flash, no hard shadows, no bright and no dark side.'''
END = '''Nothing may look rendered, smooth, painted, retouched, posed or like a game or an advertisement. No brand marks, no logos, no lettering that is not in the guide, no little tabs or labels sewn to pockets, seams or shoes; the back pockets of jeans are plain, without a line stitched across them; the sides of shoes are plain, without stripes, waves or crossed lines, and so are the soles and the heels: no little sign and no writing at the back.'''
SAVE = '''Use your image generation tool once, {how}. Then save the resulting picture, unchanged and at its full original resolution, as photo.png in the current folder. Do nothing else; answer with its pixel size only.'''


FOLDS = '''half a size too large, and they hang with weight. Broad soft folds, two to five centimetres wide and deep enough to be seen from ten metres away, run across the chest and the back, from the armpits down and across the belly; the sleeves are bunched at the elbows and above the wrists, the top sags over the belt, the trousers are pulled sideways at the hips and stacked above the shoes. Seams pucker, the collar does not lie flat, the hem is not straight. The outline of the clothes is uneven, nowhere smooth, tight or round like a balloon'''
CLOTHES = {'suit': f'worn all day and sat in for hours, {FOLDS}.', 'uniform': f'worn through a long shift and washed many times, {FOLDS}. Cloth patches on sleeves, chest and cap are blank pieces of cloth in the colour of the uniform, without a sign, a shape, a flag or two colours. Metal badges and shoulder marks are plain invented shapes, on a cap or beret a plain wreath or disc and nothing else, even if the guide shows more: no crown, no anchor, no eagle, no wings, no star, no badge of a real police, army, navy, airline or company, no names. Only words that stand in the guide stay.'}
WORN = f'slept in, washed out, with faded and slightly stained places, {FOLDS}.'


def sides(who, dressed, wear='civil'):
    same = 'The same clothes with the same pattern at the same places' if dressed else 'The clothes are those of the description, not those of the guide; their hems, collar, belt and cuffs may lie elsewhere, but the body in them has the size, build and pose of the guide'
    return f'''{SAVE.format(how='with the attached picture as the reference to edit')}

The attached picture is a crude computer model of one person seen from four sides (front, the person's left side, back, right side). It is a guide for pose, framing, build{' and clothing' if dressed else ''}. Turn each of the four views into a REAL PHOTOGRAPH of a real, ordinary, invented person (nobody famous, no likeness of any existing person): {who}

Exactly the same person in all four, photographed from exactly these four sides at the same moment, standing in exactly the same place, pose, size and framing as in the guide: top of the head, chin, shoulders, elbows, hands, every finger, waist, knees and soles at the same pixels, so that each photo could be laid over its guide. {same}, the same creases, the same light in all four.

{SNAP} Plain pale grey wall and pale grey floor.

A tired, ordinary, clean face, not handsome, with pores and uneven skin, but without anything that catches the eye: no moles, spots, pimples, scratches, freckles or dirt; eyes open, looking straight ahead, mouth closed; real hair of single strands. Hands open and relaxed as in the guide, all fingers visible and apart.

What matters most is the cloth, for it decides whether anybody believes the picture. The clothes are real ones, {CLOTHES.get(wear, WORN)}

{END}

Landscape format with the proportions of the guide, the four views side by side at the same places as in the guide, no borders, no text, the highest resolution and quality the tool offers.
'''


def corners(who):
    return f'''{SAVE.format(how='with the first attached picture as the picture to edit and the second as reference')}

The second attached picture shows four real snapshots of one invented person: {who} The first attached picture is a computer reconstruction made from those snapshots, seen from the four diagonal directions. Most of it is right, but some zones are smeared, blurred, grey or have a wrong pattern, because no snapshot showed them: the sides of the trunk under the arms, the insides of the arms and legs, the palms, the inner sides of the shoes, the ears and the sides of hair and headgear.

Turn each of the four views of the first picture into the REAL PHOTOGRAPH that a camera would have taken from there at the same moment: the same person, face, hair, clothes, creases and pattern as in the snapshots. Keep everything that is sharp exactly as it is and exactly where it is: outline, pose, every finger, every line of a pattern, every pocket, seam and crease at the same pixels, so that the photo could be laid over the reconstruction. Replace every smeared or blurred zone by what real cloth, skin, hair and leather look like there, with the pattern and the creases running on across it without a break.

{SNAP} The same plain pale grey wall and pale grey floor as in the snapshots.

{END}

Landscape format with the proportions of the first picture, the four views side by side at the same places as there, no borders, no text, the highest resolution and quality the tool offers.
'''


def head(who):
    return f'''{SAVE.format(how='with the first attached picture as the picture to edit and the second as reference')}

The second attached picture shows four real snapshots of one invented person: {who} The first attached picture is a computer reconstruction of the head made from those snapshots, blurred because it is enlarged, seen from six sides: top row front, half left, left; bottom row half right, right, and {ABOVE}, where the camera looks down on the crown.

Turn each of the six fields into the REAL CLOSE-UP PHOTOGRAPH that a camera would have taken from there at the same moment: exactly the same person, one and the same face in all six fields, same hair, headgear and collar. Keep everything at the same pixels as in the reconstruction, so that each photo could be laid over it: outline of the head, face, nose, ear and neck, eyes, eyebrows, nostrils, line of the lips, edge of hair, beard and headgear, collar, buttons, lines of a pattern.

What the close-ups show: a tired, ordinary person, not handsome, slightly asymmetric; real skin with pores, faint lines, uneven colour, a little redness, but without anything that catches the eye: no moles, spots, pimples, scratches, freckles or dirt, even if the reconstruction shows some; eyes open, looking straight ahead (in the front field at the camera), mouth closed, relaxed; real hair of single strands with thin places and stray hairs at its edge; in the last field the crown with its whorl or parting, or the top of the headgear, and the shoulders below; a real ear; cloth and headgear with their real weave, fuzz and wear.

{SNAP} No catchlights from lamps. Plain pale grey wall behind, evenly lit.

{END}

Landscape format 3:2, a grid of 3 by 2 equal square fields with the same content at the same places as in the first picture, no borders, no lines between the fields, no text, the highest resolution and quality the tool offers.
'''


def hand(who):
    return f'''{SAVE.format(how='with the first attached picture as the picture to edit and the second as reference')}

The second attached picture shows four real snapshots of one invented person: {who} The first attached picture is a rough computer reconstruction of this person's left hand with the end of the sleeve or forearm, hanging down, seen from six sides: top row thumb side, half back of the hand, back of the hand; bottom row half palm, palm, little finger side.

Turn each of the six fields into the REAL CLOSE-UP PHOTOGRAPH that a camera would have taken from there: one and the same real left hand in all six fields, in exactly the same pose. Keep everything at the same pixels as in the reconstruction, so that each photo could be laid over it: outline, every finger, its length, bend and tip, the thumb, the wrist, the edge of the sleeve and its pattern.

An ordinary hand of this person's age and work: real skin with fine lines, knuckle creases, veins, short natural fingernails, slightly red knuckles and fingertips, a lighter palm with its lines, no wounds, spots or dirt, no rings; the same skin colour as in the snapshots. All five fingers complete. If the snapshots show gloves, the same gloves with their seams and wear.

{SNAP} The palm is as bright as the back of the hand. Plain pale grey wall behind it, evenly lit.

{END}

Landscape format 3:2, a grid of 3 by 2 equal square fields with the same content at the same places as in the first picture, no borders, no lines between the fields, no text, the highest resolution and quality the tool offers.
'''
