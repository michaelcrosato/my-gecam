#!/usr/bin/env python3
"""moves.py out_dir: what one hears of people and of what they do with their hands (`sounds` in engine/src/people/moves), cut out of recordings that are free: single claps, coughs, strokes of a saw.
Writes out_dir/manifest.json for pack.py. Add a line, run it, run pack.py. Needs numpy scipy soundfile soxr requests and ffmpeg.
Where the recordings come from: dev/123 and eval/123 are clips of the FSD50K set (fetched), page/123 is https://freesound.org/s/123/ (that site gives its files only to those who sign in: put them into out_dir/raw as page_123.flac, .wav ...),
vsco/ is the VS Chamber Orchestra: Community Edition (fetched from github.com/sgossner/VSCO-2-CE), everything else is a path in the USC / Sunset Editorial film library (fetched from archive.org)."""
import json, os, re, sys, urllib.parse, numpy as np, requests, soxr
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import master as M
OUT = sys.argv[1]; ONLY = sys.argv[2:]; os.makedirs(OUT + "/raw", exist_ok=True)
FSD = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/"; FILM = "https://archive.org/download/"; VSCO = "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/"
# id: (loudness at 1 m in dB, how it is cut, what it is, tags, takes). A take is from-to in seconds of the clip named last, x1.1 a little faster.
# hit: begins with the blow, for it has to be heard when the hand is there; stroke, phrase: as it swells; loop 7: goes round, so many seconds; hp160: without what is lower.
TABLE = {
 "hand_clap": (82, "hit", "One clap of two hands", "applause clapping hands single", "dev/404551: 0-.21; dev/404554: 0-.26; dev/404555: 0-.4; dev/404553: 0-.34; dev/404539: 0-.3; dev/404545: 0-.4; dev/404540: 0-.3; dev/404544: 0-.41; dev/404543: 0-.4"),
 "finger_snap": (70, "hit", "Fingers snap once", "snapping hand music idea", "eval/390473: .54-.73; eval/369549: 1.49-1.79; 5.83-6.14; 3.35-3.66; 0-.3"),
 "face_slap": (78, "hit", "A flat hand lands in a face", "smack hit cheek skin fight", "page/587153: 2.24-2.49; page/346931: 22.41-22.82; .36-.77; 18.43-18.84; page/414513: .53-.94"),
 "pat_back": (60, "hit", "A hand pats a shoulder, a back, a pocket", "clothes hug touch friendly dust thigh", "page/513428: .52-.84; page/413822: 2.56-2.83; page/513428: 1.16-1.43; page/413822: 9.61-9.85; 13.88-14.2; .65-.85"),
 "hands_rub": (46, "stroke", "Two hands rubbed against each other, single strokes", "cold warm palms rubbing", "dev/411533: 4.51-4.73; 5.49-5.78; 4.86-5.21; 2.71-3.06; 1.1-1.72"),
 "skin_scratch": (42, "stroke", "Fingernails scratch a head or a beard", "itch hair scratching", "page/492346: 5.41-6.19; 10.18-11.07; 15.4-16.5; 4.53-5.41"),
 "knuckles": (56, "hit", "Knuckles crack", "fingers joints cracking hand", "eval/325316: 12.37-12.68; 8.07-8.38; 2.77-3.08; 13.64-13.95; dev/269117: 3.5-3.81"),
 "knuckle_knock": (72, "hit", "One knock on a wooden door with the knuckles", "knocking house visitor entry", "dev/413271: 1.62-1.88; 1.1-1.36; .82-1.1; dev/413270: 1.5-1.74; 1.03-1.26; dev/237937: .49-.69; .26-.49"),
 "pound": (86, "hit", "One blow of a fist on a wooden door", "pounding banging police angry knock", "page/576454: 1.6-2.05; 6.63-7.1; 11.25-11.75; page/446252: 18.03-18.45; 22.12-22.55; 26.38-26.85"),
 "table_thump": (82, "hit", "A fist comes down on a table", "angry bang desk hit", "page/473558: 1.57-1.95; .71-.92; .28-.49; .92-1.14; dev/146977: .13-.55"),
 "hug_cloth": (44, "stroke", "Jackets against each other: a hug, a scuffle, somebody crawls", "cloth rustle clothes embrace crawl", "page/435291: 18.87-19.79; 14.49-15.52; 29.27-30.46; 19.79-20.74; 6.94-7.83; 23.61-24.84"),
 "kiss_smack": (50, "hit", "A small kiss", "smooch love lips", "page/166127: 1.11-1.52; page/558213: 6.99-7.24; page/346667: .28-.57; page/166137: .71-.98"),
 "cough_woman": (76, "hit", "A woman coughs", "sick ill cold coughing", "dev/218306: 4.84-5.29; .91-1.35; 2.48-2.83"),
 "sneeze_man": (88, "phrase", "A man sneezes", "cold sneezing ill", "dev/157297: 3.44-5.1; eval/59324: .24-1.15"),
 "sneeze_woman": (85, "phrase", "A woman sneezes", "cold sneezing ill", "dev/156844: 5.79-6.5; 1.3-2.31; 3.29-4.03"),
 "yawn_man": (60, "phrase", "A man yawns, long and with his voice", "tired sleepy bored", "dev/240139: .35-3.1"),
 "yawn_woman": (58, "phrase", "A woman yawns", "tired sleepy bored", "eval/221519: .76-3"),
 "sigh_man": (54, "phrase", "A man sighs", "relief sad tired breath", "dev/336540: .47-2.33; dev/336539: 1.63-3.16; dev/336540: 2.33-3.12"),
 "sigh_woman": (54, "phrase", "A woman sighs", "relief sad tired breath", "eval/377736: .92-1.54; dev/363587: .27-.86"),
 "sniff": (54, "hit", "Somebody sniffs, nose running", "cry cold nose sniffle", "dev/157163: 8.04-8.44; .95-1.33; 5.92-6.22; .26-.55; 3.85-4.29"),
 "sob_man": (60, "phrase", "A man sobs, breath by breath", "cry crying weep sad grief", "dev/343411: .58-2.15; 3.95-5.65; 5.68-7.15; 2.2-3.95"),
 "laugh_long_man": (76, "phrase", "A man laughs heartily, on and on", "laughing joke funny", "Red_Library_Voices_Men_1/R15-32-Man Laughing Heartily.wav: .6-3.9; 4.02-7.2; 10-12.6; 13.05-15.4"),
 "laugh_long_woman": (76, "phrase", "A woman laughs, catching her breath", "laughing joke funny giggle", "dev/218308: 0-2.1; 2.4-3.95; 4.3-5.8; 6.75-7.65"),
 "chuckle_man": (60, "phrase", "A man chuckles to himself, low", "laugh quiet amused grin", "page/496868: 3.12-3.98; 7.4-8.3; 20.2-21; 11.85-12.6"),
 "chuckle_woman": (62, "phrase", "A woman chuckles", "laugh giggle quiet amused", "eval/382998: .64-1.45; 2.08-3.62; 4.3-5.4; 5.95-7.05; 8.02-9.5"),
 "gasp_man": (60, "hit", "A man gasps in fright", "shock scared startled breath", "dev/344415: .11-.56; dev/344416: .21-.81; dev/344417: .1-.61"),
 "gasp_woman": (62, "hit", "A woman gasps in fright", "shock scared startled breath", "eval/425782: .92-1.25; 3.16-3.6; 5.45-5.75; 7.7-8.02"),
 "snore": (58, "loop 10.3", "Somebody snores, slowly, in and out", "sleep sleeping bed night", "dev/432996: .15-11"),
 "hiccup": (62, "hit", "A hiccup", "drunk belch", "page/428635: 4-4.41; 11.48-11.93; 14.12-14.61; 12.99-13.43; 15.94-16.39"),
 "burp": (66, "phrase", "A burp", "belch beer rude", "dev/221516: .24-1.43; dev/387962: .27-.69; dev/399753: .05-1.28"),
 "cheer_man": (88, "phrase", "One man cheers: woohoo, yeah", "shout joy win happy fan", "page/557125: .1-.72; eval/340363: .07-.77; .77-1.42"),
 "whistle_fingers": (100, "phrase", "A loud whistle on two fingers", "attention whistling crowd dog taxi", "page/411638: 7.75-8.54; 5.96-6.62; 9.31-10.04; 10.94-12; 2.81-3.56"),
 "shh": (58, "phrase", "Shh! with a finger on the lips", "quiet hush silence library", "page/151224: .05-.34; page/491965: 0-.69; dev/240381: .03-1.07"),
 "effort_man": (68, "hit", "A man strains: he lifts, pushes, gets up", "grunt groan effort heavy lift", "dev/427972: .58-1.04; 9.21-9.69; 11.7-12.18; 14.21-14.66; 8.14-8.55; dev/329908: 1.64-2.73; .58-1.64"),
 "effort_woman": (66, "hit", "A woman strains: she lifts, pushes, gets up", "grunt groan effort heavy lift", "page/218908: 1.3-1.78; 3.2-3.66; 4.22-4.5; 4.86-5.5; 7.85-8.2; 8.52-9.05; 12.28-12.8"),
 "grunt_pain_woman": (78, "hit", "A woman is hurt, short", "pain ouch hit grunt", "page/475296: .82-1.6; page/577969: .09-.43; page/577968: .07-.34"),
 "blow": (52, "phrase", "Somebody blows out air: a candle, smoke, hot soup", "breath blowing candle smoke", "dev/406645: 2.85-3.4; dev/406646: 1.24-2.03; dev/273979: 1.52-2.79"),
 "sip_drink": (50, "stroke", "A sip of something hot", "drink coffee tea slurp cup", "dev/320139: .12-.58; dev/336541: 5.9-6.5; dev/320139: .12-.58 x.88"),
 "gulp": (48, "hit", "A swallow", "drink swallow throat", "eval/383734: 2.42-2.74; 5.85-6.15; 7.28-7.5; 7.64-7.86; dev/271456: 6.46-6.65"),
 "chew": (46, "stroke", "Somebody chews", "eat eating food sandwich mouth", "dev/365550: 0-1.25; 3.06-4.28; 4.28-5.89; 1.25-2.72"),
 "bite": (56, "hit", "A bite into something crisp", "eat apple toast crunch", "eval/405629: 5.94-6.66; 4.26-5.07; eval/249322: 9.2-9.84; 5.19-5.54"),
 "spit": (56, "hit", "Somebody spits", "rude mouth ground", "dev/352391: 1.17-1.47; dev/352389: 1.16-1.53; dev/352395: 1.52-1.96"),
 "retch": (74, "phrase", "Somebody is sick", "vomit sick ill nausea throw up", "page/419784: 7.76-8.62; 4.34-5.08; .82-2.16"),
 "roar_man": (88, "phrase", "A man in a costume roars like a monster", "monster growl beast scare", "dev/261336: .1-1.3; .1-1.3 x1.12; .1-1.3 x.9"),
 "howl_man": (84, "phrase", "Somebody howls like a wolf", "werewolf moon night", "dev/399184: .05-3.22; dev/399186: .05-4.59"),
 "ape_man": (78, "phrase", "Somebody plays the monkey: ooh ooh aah", "monkey gorilla imitation", "page/588624: .04-2.04; page/588623: .03-1; page/588625: .68-2.6"),
 "teeth_chatter": (44, "stroke", "Teeth chatter with cold", "cold freezing shiver", "page/182867: 3.48-5.33; 6.46-8.18; 1.48-3.15"),
 "tongue_click": (58, "hit", "A click of the tongue", "mouth pop horse cat call", "page/258269: 0-.25; page/583568: 1.33-1.59; page/573152: 0-.25"),
 "whisper_one": (42, "phrase", "Somebody whispers, no word can be made out", "secret whispering quiet voice", "Red_Library_Voices_Men_1/R21-27-Man Whispers.wav: 1.7-4.4; 4.7-7.9; 8.6-11; 11.1-13.2"),
 "teeth_brush": (54, "loop 7", "Teeth being brushed", "toothbrush bathroom morning", "eval/326454: 1-21"),
 "razor_stroke": (42, "stroke", "A razor scrapes over a cheek, single strokes", "shave shaving bathroom", "page/631968: 43.44-43.85; 20.25-20.58; 56.98-57.26; 14.71-14.95; 38.48-38.69"),
 "comb_stroke": (42, "stroke", "A comb goes through hair, single strokes", "brush hair bathroom", "page/344640: 18.68-18.89; 2.67-2.9; page/406807: 5.85-6.13; 0-.32"),
 "zip_long": (56, "stroke", "The zip of a jacket pulled up", "zipper coat bag close", "eval/159730: .11-.98; eval/272383: 4.73-5.36; 17-17.56; eval/235606: 2.54-3.27"),
 "page_turn": (46, "stroke", "A page of a book is turned", "paper book read leaf", "page/511402: 2.35-2.69; 1.39-1.86; .84-1.21; .07-.54; page/613293: .62-1.11"),
 "newspaper": (54, "stroke", "A newspaper is opened, folded, turned", "paper read rustle morning", "page/232516: 1.52-3.13; 3.13-4.93; 0-1.52"),
 "pen_write": (42, "stroke", "A pen writes on paper", "writing note ticket sign", "eval/349703: 9.38-10.99; 8.22-9.38; 3.83-5.77; 2.48-3.83"),
 "marker_board": (52, "stroke", "A felt pen writes on a white board", "writing teacher whiteboard", "dev/360484: 14.57-16.34; 22.61-24.57; 20.39-22.31; 16.34-18.26; 5.47-7.32"),
 "phone_slam": (78, "hit", "A receiver slammed down on its telephone", "phone hang up angry handset", "page/556492: 1.91-2.82; .27-1.09"),
 "cup_down": (60, "hit", "A cup is put down on a table", "mug coffee saucer", "page/616330: .12-.36; dev/272022: .05-.46; Red_Library_Foley_Props_2/R19-11-Set Cup Down on Table.wav: 3.95-4.18; 7.33-7.53"),
 "glass_down": (62, "hit", "A glass is put down on wood", "drink bar table bottle", "page/11549: .12-.44; eval/353105: .23-.47; page/381937: 45.34-45.67; 40.9-41.16"),
 "glasses_clink": (68, "hit", "Two glasses clink", "toast cheers party wine", "dev/404477: .12-.53; dev/104815: .66-1.08; dev/32918: 2.28-2.62; 11.92-12.3"),
 "bottle_open": (64, "hit", "A bottle is opened, a little fizz", "beer soda cap crown", "page/390337: 1.42-1.98; page/486484: 3-3.78; page/383827: .62-1.13"),
 "can_open": (70, "hit", "A can is opened: crack and fizz", "beer soda tin drink", "page/147343: 0-.55; page/218878: 1.98-2.92; page/179266: 4.14-4.72"),
 "pour_glass": (54, "stroke", "A drink is poured into a glass", "water wine beer pouring liquid", "dev/434144: .9-5.4; dev/423493: .1-4.6"),
 "cutlery": (62, "stroke", "Knife and fork on a plate", "eat dinner fork plate", "eval/272237: 9.33-10.17; 10.84-11.81; 8.7-9.33; 4.59-5.37; 2.94-3.58"),
 "spoon_cup": (58, "stroke", "A spoon stirs a cup and knocks on its rim", "tea coffee stir", "eval/433539: 5.85-6.59; 7.3-8.21; .07-.91; dev/366205: .85-1.62; 5.36-6.33"),
 "chop_board": (68, "hit", "A knife comes down on a chopping board, single cuts", "cook vegetables kitchen cut", "dev/87984: 4.43-4.63; 2.15-2.33; 10.92-11.13; 6.93-7.21; 1.08-1.35; eval/214359: 12.8-13.12; .62-.94"),
 "bread_saw": (56, "stroke", "A bread knife goes through a crust, single strokes", "slice loaf cut kitchen", "eval/272223: 1.75-2.01; 7.91-8.15; 2.22-2.45; 8.35-8.53; 2.9-3.1"),
 "stir_bowl": (54, "stroke", "A spoon goes round in a bowl or a pot, single rounds", "cook stir mix kitchen", "eval/144184: 3.09-3.68; .04-.63; 1.62-2.24; 5.7-6.29"),
 "whisk_bowl": (64, "loop 6", "Eggs beaten with a whisk", "cook beat mix kitchen", "page/214685: 2-38"),
 "dough_knead": (54, "hit", "Dough is pressed and slapped on a table", "knead bread bake kitchen", "page/172489: 12.77-13.04; 4.25-4.49; 7.02-7.33; page/612769: 113.49-114.2; 107.66-108"),
 "dough_roll": (54, "stroke", "A rolling pin rolls over a table, single rolls", "dough bake pastry kitchen", "page/466277: 4.87-5.94; 18.59-19.56; 3.04-4.15; 11.75-12.67"),
 "salt_shake": (44, "stroke", "Salt shaken out of its shaker, single shakes", "spice cook kitchen", "eval/235561: 9-9.19; 7.09-7.33; 2.83-3.08; 9.52-9.78; 9.3-9.52"),
 "scrub": (52, "stroke", "A pan is scrubbed with a sponge", "wash dishes clean kitchen sink", "page/499167: 2.8-4.01; 4.01-5.01; 1.91-2.8"),
 "hands_wash": (58, "loop 7", "Hands washed under running water", "sink tap bathroom soap", "dev/257960: 1-17"),
 "splash_face": (60, "stroke", "Water thrown into a face over a basin", "wash sink splash", "page/421332: 2.6-3.33; page/575370: 22.66-23.02; 15.11-15.49; page/396017: 83.73-84.08"),
 "wipe_cloth": (44, "stroke", "A cloth wipes over a table, single wipes", "clean wipe dust kitchen", "page/154843: 9.06-9.38; 23.96-24.27; 34.44-34.73; 47.88-48.34"),
 "window_squeak": (56, "stroke", "Wet glass squeaks under a cloth or a finger", "clean window wipe", "page/540146: 2.68-2.94; 1.9-2.16; page/443241: 1.47-1.71; 1.71-1.99"),
 "glass_polish": (48, "stroke", "A cloth squeaks round a glass", "polish bar clean dry", "page/540146: 2.28-3.64; .96-2.28; 3.92-4.87"),
 "spray_squirt": (58, "hit", "One squirt out of a spray bottle", "clean window cleaner", "dev/164685: .04-.28; dev/344664: 1.55-1.77; .41-.72"),
 "broom_stroke": (56, "stroke", "A broom sweeps a floor, single strokes", "sweep clean janitor", "page/461436: 7.42-7.99; 6.58-7.13; 3.6-4.14; 9.28-9.83; page/366916: 8.47-8.97; 1.7-2.17"),
 "mop_stroke": (50, "stroke", "A wet mop goes over a floor, single strokes", "clean wet janitor", "page/395603: 20.52-20.95; 26.36-26.91; 73.99-74.53; page/515158: 2.04-2.43"),
 "brush_stroke": (52, "stroke", "A hand brush sweeps, single strokes", "dustpan clean sweep", "page/222555: 8.1-8.39; 5.64-5.95; 1.73-2.01; 9.04-9.3; page/452705: .66-.99"),
 "steam_iron": (50, "stroke", "A steam iron hisses over cloth", "ironing shirt laundry", "dev/425046: 23.93-25.34; 2.87-4.28; 27.93-28.8"),
 "hammer_nail": (94, "hit", "A hammer drives a nail into wood, single blows", "carpenter build workshop", "eval/347841: 8.62-8.89; 15.84-16.1; 9.06-9.38; 11.98-12.24; eval/394891: 1.83-2.1; 3.17-3.43"),
 "saw_wood": (78, "stroke", "A hand saw goes through a board, single strokes", "carpenter sawing workshop", "eval/320734: 17.38-17.68; 8.85-9.22; 9.9-10.18; 17.95-18.23; 8.06-8.35; 1.18-1.44; 5.5-5.78"),
 "sandpaper": (62, "stroke", "Sandpaper rubs over wood, single strokes", "carpenter sanding workshop", "dev/420061: 7.42-7.68; 8.96-9.21; 8.45-8.71; .52-.79; 9.7-9.9"),
 "screw_turn": (54, "stroke", "A screwdriver turns a screw into wood", "screw carpenter workshop", "page/123712: 14.35-14.8; 78.08-78.52; page/496286: 10.07-10.45; 19.43-19.8"),
 "ratchet": (66, "stroke", "A spanner with a ratchet clicks round", "wrench mechanic garage bolt", "dev/147018: 6.04-6.37; 4.47-4.82; 2.26-2.53; eval/181634: 6.96-7.28; 7.28-7.62"),
 "paint_roll": (48, "stroke", "A paint roller goes over a wall, single strokes", "painter decorate wall", "page/495664: 16.57-17.05; 15.69-16.14; 17.5-17.93; page/487809: 1.05-1.56"),
 "dirt_throw": (58, "hit hp160", "A shovelful of earth lands on a heap", "dig grave soil shovel", "page/272376: 0-.95; page/353907: 3.69-4.41; page/272376: 0-.95 x1.12"),
 "rake_stroke": (56, "stroke", "A rake pulls leaves together, single pulls", "garden leaves autumn", "page/461859: 18.32-18.82; 15.63-16.04; 5.63-6.21; page/421790: 13.38-14.29; 5.79-6.71"),
 "body_mat": (72, "hit", "A body lands on something soft: a mat, grass, a bed", "fall mattress gym judo thud", "dev/405705: 0-.73; page/496000: 1.22-1.71; 9.38-9.99; 11.03-11.5; 5.62-6.01"),
 "soil_hands": (50, "stroke", "Hands dig in the earth", "plant garden dig soil", "page/260130: 7.14-8.04; 8.04-8.89; 8.89-9.73; 9.73-10.94"),
 "box_handling": (58, "stroke", "A cardboard box is handled, its flaps opened", "parcel carton package move", "page/459445: .94-1.75; page/459443: 0-1.09; page/459422: .98-1.98; page/459443: 3.79-4.96; 2.94-3.79; page/459422: 0-.98"),
 "box_down": (68, "hit", "A full cardboard box is put down", "parcel carton crate drop", "page/465451: 11.98-12.32; 3.57-3.93; 1-1.39; 5.95-6.58; page/346169: .55-.98"),
 "toolbox_rattle": (72, "stroke", "A box full of tools rattles", "metal tools workshop garage", "dev/265311: 12.97-14; 21.66-22.71; 10.92-11.69; 1.94-3.04; 14-15.11"),
 "crate_drag": (70, "stroke", "A heavy crate is dragged over a floor", "furniture pull push scrape", "Red_Library_Foley_Props_2/R18-33-Drag Wood Box on Wood Floor.wav: 3.46-5.49; 1.54-3.46; 17.3-19.55; 19.55-21.78"),
 "sack_drag": (58, "stroke", "A body or a sack is dragged over the ground", "drag corpse pull", "Red_Library_Foley_Props_2/R18-34-Drag Body Across Floor.wav: 0-1.99; 15.2-17.22; 9.86-12.23; 12.62-14.89"),
 "trolley_roll": (66, "loop 4.6", "A loaded trolley rolls along", "hand truck cart wheels", "page/508398: .1-6.2"),
 "cart_rattle": (70, "loop 7", "A shopping cart rattles along", "supermarket trolley wheels", "page/529077: 0-26"),
 "rope_handling": (48, "stroke", "A rope or a cable is pulled and coiled", "cord cable stage", "page/556727: 6.87-7.96; 1.62-2.86; 4.87-6.1; 15.14-16.14; 28.42-29.46"),
 "reel_cast": (60, "stroke", "A fishing line runs out, the reel spins", "fish fishing rod angler", "Red_Library_Machines_2/R18-19-Fishing Reel Spins.wav: .56-1.39; 3.56-4.25; 2.52-3.04"),
 "ladder_step": (60, "hit", "A shoe on a rung of a ladder", "climb rung steps", "page/181461: 5.62-5.93; 28.68-28.99; 7.96-8.27; 23.92-24.32; 30.33-30.74"),
 "fence_rattle": (78, "hit", "A fence shakes and rattles", "chain link climb metal gate", "page/500557: 4.4-5.18; 23.07-23.75; 29.69-30.36; page/553200: .18-1.09"),
 "ball_bounce": (76, "hit", "A basketball comes down on the floor, single bounces", "gym sport dribble court", "page/580220: 14.51-14.71; 13.55-13.87; 6.83-7.24; eval/381410: 8.85-9.02; 2.27-2.43; 4.21-4.35"),
 "ball_catch": (66, "hit", "A ball smacks into two hands or a glove", "catch baseball sport mitt", "page/445527: 6.56-6.79; 5.37-5.65; 4.25-4.5; 3.08-3.38; 1.88-2.19"),
 "ball_kick": (80, "hit", "A football is kicked, single kicks", "soccer shot foot sport", "page/496733: 2.13-2.52; 3.67-3.98; 3.21-3.62; page/418552: .83-1.24; page/496736: 2.56-2.85"),
 "glove_bag": (82, "hit", "A boxing glove hits a heavy bag", "boxing punch gym training", "page/178831: 85.85-86.06; 12.62-12.85; 6.96-7.2; page/179030: 145.34-145.53; 122.7-122.92; page/540131: .91-1.36"),
 "barbell_clank": (74, "hit", "Weight plates of a barbell clank", "weights gym iron metal lift", "page/418550: 5.81-6.49; 1.38-2.19; 11.88-12.47; 9.56-10.22"),
 "golf_hit": (78, "hit", "A golf club strikes the ball", "club tee sport putt", "page/622414: 1.73-2.06; .47-.75; 1.73-2.06 x1.1; .47-.75 x.92"),
 "tennis_hit": (84, "hit", "A tennis racket strikes the ball", "sport serve court", "page/245428: 45.12-45.4; 39.92-40.2; 24.44-24.73; 38.03-38.3; 26.89-27.2; 8.91-9.22"),
 "bowl_roll": (72, "stroke", "A heavy ball rolls away over wood", "bowling lane alley sport", "page/425833: .12-3.7; 34.37-37.98"),
 "dart_hit": (62, "hit", "A dart sticks in the board", "darts pub bar throw", "page/540132: 2.25-2.67; page/62455: 5.67-5.91; page/379333: 5.73-6.05; page/540132: .35-.71; page/62455: .52-.74; 6.83-7.13"),
 "swish": (56, "stroke", "A stick cuts through the air", "whoosh sword bat swing", "dev/75540: .06-.4; dev/75541: .02-.23; dev/75542: .03-.33; dev/75544: .06-.4"),
 "sword_clash": (86, "hit", "Two blades meet", "sword fight metal duel fencing", "Red_Library_Weapons_Swords/R26-32-Single Sword Hits.wav: .85-1.28; 3.38-3.82; 6.22-6.68; 15.25-15.72; 19.8-20.25; 22.45-22.9; 28-28.45; 30.93-31.4"),
 "heels_click": (68, "hit", "Two heels click together", "boots attention soldier salute", "page/136423: 43.76-44.02; 6.29-6.57; 44.26-44.5; 13.79-14.08; 17.54-17.84"),
 "notes_count": (46, "stroke", "Bank notes are counted out", "money cash bills pay", "page/18623: 3.62-4.4; 4.97-5.96; 1.49-2.41; 3.03-3.62; 2.41-3.03"),
 "chest_thump": (66, "hit", "Fists on a chest", "gorilla ape beat thump", "page/235589: 11.43-11.63; 8.36-8.54; 13.26-13.47; 9.91-10.09; 2.35-2.65; 5.03-5.33"),
 "mask_rubber": (50, "stroke", "A rubber mask is pulled over a head", "costume latex stretch squeak", "page/119852: 12.78-13.65; 14.43-15.39; 9.63-10.83; 17.12-18.29"),
 "trigger_click": (50, "hit", "One button of a remote control", "television tv click press", "page/334137: .24-.28; 4.5-4.54; 1.46-1.5; dev/202909: 4.04-4.11; 9.57-9.63"),
 "umbrella_open": (62, "hit", "An umbrella springs open, or is shut", "rain canopy", "page/486426: .28-.69; .69-1.57; page/541112: 15.29-15.96; 6.81-7.36"),
 "shoe_scuff": (58, "stroke", "A sole scrapes over the ground", "drag foot stumble slide", "page/272382: 1.84-2.32; Red_Library_Footsteps_2/R10-38-Shoes Scraping on Hard Surface.wav: 11.91-12.11; 15.61-15.8; 18.75-18.95; 11.38-11.61"),
 "drum_snare": (100, "hit", "A snare drum, single strokes", "drums drummer band kit", "dev/264787: 0-.6; dev/264783: 0-.6; eval/83907: 0-.6"),
 "drum_kick": (98, "hit", "A bass drum, single strokes", "drums drummer band kit", "dev/91608: 0-.6"),
 "drum_hat": (86, "hit", "A closed hi-hat, single strokes", "drums cymbal band kit", "eval/425440: 0-.22; eval/425441: 0-.3; eval/425437: 0-.3"),
 "drum_crash": (100, "hit", "A crash cymbal is struck", "drums band kit", "eval/317079: 0-3.46; eval/317078: 0-3.04"),
 "drum_tom": (98, "hit", "Two toms, single strokes", "drums drummer band kit", "page/371859: 4.09-4.91; 21.71-22.52; page/371856: 20.2-21; 17.4-18.21"),
 "kiai": (86, "phrase", "A shout with a blow, as in karate", "martial arts yell fight", "page/482227: 6.57-7.78; 3.53-4.74; 1.76-2.98; 4.86-6.07"),
 "shoe_squeak": (66, "hit", "Rubber soles squeak on a gym floor", "sneakers basketball court", "eval/71224: 4.81-4.97; 4.03-4.21; 4.36-4.54; 3.81-4.03; 5.15-5.41"),
 "pool_balls": (72, "hit", "Billiard balls click against each other", "pool snooker bar table", "page/62331: 13.9-14.23; 14.23-14.84; page/204187: .52-.82; .82-1.28"),
 "crowbar_pry": (76, "hit", "A crowbar pries wood apart, nails give", "break in burglar crate", "page/443243: 7.05-7.55; 5.42-5.89; 1.64-2.11; page/624530: 1.07-1.55; 8.59-8.96"),
 "cheer_woman": (90, "phrase", "One woman cheers for joy", "shout yell win happy fan", "dev/220295: .07-.56; page/220297: .02-.54; page/220299: .04-.62"),
 "piano_note": (78, "hit", "Single notes of an upright piano, from deep to high: C#2 A2 F3 C#4 A4 F5 C#6", "keys music bar pianist", "vsco/Keys/Upright Piano/Player_dyn2_rr1_008.wav: 0-2.2; vsco/Keys/Upright Piano/Player_dyn2_rr1_012.wav: 0-2.1; vsco/Keys/Upright Piano/Player_dyn2_rr1_016.wav: 0-2; vsco/Keys/Upright Piano/Player_dyn2_rr1_020.wav: 0-1.9; vsco/Keys/Upright Piano/Player_dyn2_rr1_024.wav: 0-1.7; vsco/Keys/Upright Piano/Player_dyn2_rr1_028.wav: 0-1.5; vsco/Keys/Upright Piano/Player_dyn2_rr1_032.wav: 0-1.3"),
 "guitar_note": (66, "hit", "Single notes of an acoustic guitar: the scale of C, then open strings", "pluck string music folk", "page/624419: 0-.42; .43-.93; .94-1.43; 1.46-1.9; 1.94-2.4; 2.44-2.88; 2.93-3.38; 3.42-4.9; page/535366: 3.28-4.7; 7.8-9.2; 12.38-13.8; 17.08-18.5"),
 "guitar_chord": (74, "hit", "Chords strummed on an acoustic guitar: E, A minor, D, G, C", "strum music band folk rhythm", "eval/140697: 3.36-4.7; 9-9.95; 14.63-15.65; 20.47-21.45; 26.44-27.7"),
 "mosquito": (44, "loop 5", "One mosquito, thin and high, close to an ear", "insect summer night buzz whine", "dev/188708: .5-10.5"),
 "bicycle_bell": (84, "hit", "The bell of a bicycle, one ring", "bike ring street cyclist", "eval/405572: 5.35-7.1; 9.05-10.9; 17.85-19.7"),
 "freewheel": (56, "loop 4", "The free wheel of a bicycle ticks while it coasts", "bike hub ratchet coasting cyclist", "dev/433861: 2.6-11.3"),
 # the sea and boats
 "water_lap": (58, "loop 18", "Water slaps against a hull, a quay or a jetty", "sea boat harbour lapping waves lake dock", "eval/364694: 0-21.5"),
 "hull_rush": (72, "loop 2.1", "Water rushes along the side of a boat under way", "sea boat hull bow wave wake sailing", "dev/224011: .5-2.94"),
 "swim_stroke": (62, "stroke", "One stroke through the water: somebody swims, a paddle", "swimming water sea pool oar paddle splash", "dev/316579: 0-1.45; dev/316580: 0-.98; dev/316586: 0-1.35; dev/316584: .48-1.2"),
 "body_splash": (84, "phrase", "Somebody falls or jumps into deep water", "splash jump dive sea pool overboard", "dev/320330: 2.2-5.2; 6-9"),
 "ship_horn": (126, "phrase", "Horn of a ship, one blast", "boat ferry harbour signal fog", "dev/377496: .7-2.45; 3.72-5.55; 7.45-8.85"),
 "fog_horn": (128, "phrase", "Fog horn on the coast, one long low tone", "ship lighthouse signal sea fog harbour", "dev/371290: .2-4.1; 5.35-9.1; 10.6-14.1; 15.3-17.9"),
 "boat_creak": (54, "loop 22", "A boat works in the waves: planks and ropes creak", "ship sea wood rope mooring cabin", "dev/411087: 0-29.7"),
 "rigging": (60, "loop 8", "Lines slap against masts in the wind", "harbour marina sailing boats halyard flagpole mast", "dev/179906: 0-9.8"),
}
WHO = {"eval/364694": "alegemaate", "dev/224011": "soundatADM", "dev/316579": "EpicWizard", "dev/316580": "EpicWizard", "dev/316586": "EpicWizard", "dev/316584": "EpicWizard", "dev/320330": "NIkhill Kumar", "dev/377496": "13FPanska_Mokrolusky_Tomas", "dev/371290": "mlppeace", "dev/411087": "jimsim", "dev/179906": "timsc",
 "dev/104815": "TheWah", "dev/146977": "JWMalahy", "dev/147018": "xxqmanxx", "dev/156844": "JGrayArt", "dev/157163": "SteveOShore", "dev/157297": "husky70", "dev/164685": "Adam_N", "dev/188708": "Zywx",
 "dev/202909": "Phil25", "dev/218306": "SpliceSound", "dev/218308": "SpliceSound", "dev/220295": "GabrielaUPF", "dev/221516": "AlaskaRobotics", "dev/237937": "jankooiker", "dev/240139": "DrFortyseven", "dev/240381": "dividedby.one",
 "dev/257960": "FillSoko", "dev/261336": "Stereo Surgeon", "dev/264783": "johnthewizar", "dev/264787": "johnthewizar", "dev/265311": "GreekIrish", "dev/269117": "VisualPony", "dev/271456": "bdunis4", "dev/272022": "aldenroth2",
 "dev/273979": "superEGsonic", "dev/320139": "OwlStorm", "dev/32918": "ToddBradley", "dev/329908": "jlaclare", "dev/336539": "giddster", "dev/336540": "giddster", "dev/336541": "giddster", "dev/343411": "aslamshoev",
 "dev/344415": "jawbutch", "dev/344416": "jawbutch", "dev/344417": "jawbutch", "dev/344664": "daymonjlong", "dev/352389": "noahpardo", "dev/352391": "noahpardo", "dev/352395": "noahpardo", "dev/360484": "giddster",
 "dev/363587": "SkyRaeVoicing", "dev/365550": "Caitlin_100", "dev/366205": "Holly6674", "dev/387962": "giddster", "dev/399184": "genel", "dev/399186": "genel", "dev/399753": "tehteho", "dev/404477": "Trainscough5407",
 "dev/404539": "InspectorJ", "dev/404540": "InspectorJ", "dev/404543": "InspectorJ", "dev/404544": "InspectorJ", "dev/404545": "InspectorJ", "dev/404551": "InspectorJ", "dev/404553": "InspectorJ", "dev/404554": "InspectorJ",
 "dev/404555": "InspectorJ", "dev/405705": "apinasaundi", "dev/406645": "tlcolbe", "dev/406646": "tlcolbe", "dev/411533": "happy_boozer", "dev/413270": "Timmeh515", "dev/413271": "Timmeh515", "dev/420061": "14FPanskaPavlik_Filip",
 "dev/423493": "swordofkings128", "dev/425046": "BEDEEN", "dev/427972": "lipalearning", "dev/432996": "mattyharm", "dev/433861": "jodybruchon", "dev/434144": "mfearnley", "dev/75540": "ra_gun", "dev/75541": "ra_gun",
 "dev/75542": "ra_gun", "dev/75544": "ra_gun", "dev/87984": "nmscher", "dev/91608": "Suicidity", "eval/140697": "afleetingspeck", "eval/144184": "lolamadeus", "eval/159730": "lolamadeus", "eval/181634": "CapsLok",
 "eval/214359": "edhutschek", "eval/221519": "Danieka", "eval/235561": "simosco", "eval/235606": "vmgraw", "eval/249322": "blukotek", "eval/272223": "spanrucker", "eval/272237": "spanrucker", "eval/272383": "danhelbling",
 "eval/317078": "shpira", "eval/317079": "shpira", "eval/320734": "PapercutterJohn", "eval/325316": "kemcdonald11", "eval/326454": "miekyj", "eval/340363": "daehedon", "eval/347841": "fennelliott", "eval/349703": "Mikes-MultiMedia",
 "eval/353105": "milpower", "eval/369549": "JohnsonBrandEditing", "eval/377736": "BlueSiren", "eval/381410": "fattirewhitey", "eval/382998": "BlueSiren", "eval/383734": "deleted_user_7146007", "eval/390473": "Rodzuz", "eval/394891": "Ryujin95",
 "eval/405572": "lechufly", "eval/405629": "pallen33", "eval/425437": "trivialAccapella", "eval/425440": "trivialAccapella", "eval/425441": "trivialAccapella", "eval/425782": "thatkellytrna", "eval/433539": "cupido-1", "eval/59324": "transitking",
 "eval/71224": "adegenerate", "eval/83907": "KEVOY", "page/11549": "samplecat", "page/119852": "kbnevel", "page/123712": "alienistcog", "page/136423": "mefrancis13", "page/147343": "fuzzpapi", "page/151224": "OwlStorm",
 "page/154843": "pawsound", "page/166127": "deleted_user_2104797", "page/166137": "deleted_user_2104797", "page/172489": "qubodup", "page/178831": "felix.blume", "page/179030": "felix.blume", "page/179266": "nnehls", "page/181461": "erik90",
 "page/182867": "FableVision_Studios", "page/18623": "Walter_Odington", "page/204187": "reg7783", "page/214685": "piedo", "page/218878": "Soundkrampf", "page/218908": "martian", "page/220297": "GabrielaUPF", "page/220299": "GabrielaUPF",
 "page/222555": "raremess", "page/232516": "ArnyDnD", "page/235589": "tcrocker68", "page/245428": "rasskot", "page/258269": "jcallison", "page/260130": "SpliceSound", "page/272376": "danhelbling", "page/272382": "danhelbling",
 "page/334137": "planetcomedy", "page/344640": "Chubbers1995", "page/346169": "VSokorelos", "page/346667": "deleted_user_2104797", "page/346931": "dav0r", "page/353907": "dr19", "page/366916": "Marissrar", "page/371856": "cryanrautha",
 "page/371859": "cryanrautha", "page/379333": "13FPanska_Marval_Lukas", "page/381937": "mason512", "page/383827": "deleted_user_7146007", "page/390337": "megashroom", "page/395603": "BeeProductive", "page/396017": "EricsSoundschmiede", "page/406807": "ruthdt98",
 "page/411638": "taure", "page/413822": "buzzatsea", "page/414513": "haratman", "page/418550": "14FPanskaBubik_Lukas", "page/418552": "14FPanskaBubik_Lukas", "page/419784": "14GPanskaMuzatko_Matej", "page/421332": "buzzatsea", "page/421790": "markbolden",
 "page/425833": "Garuda1982", "page/428635": "lipalearning", "page/435291": "zazz.sound.design", "page/443241": "damsur", "page/443243": "damsur", "page/445527": "180007", "page/446252": "lukiacostello", "page/452705": "parkersenk",
 "page/459422": "Coral_Island_Studios", "page/459443": "Coral_Island_Studios", "page/459445": "Coral_Island_Studios", "page/461436": "15HPanskaSuchopar_Jakub", "page/461859": "15FPanskaNovakovaEliska", "page/465451": "ittou", "page/466277": "jangojango123", "page/473558": "WWIIpro6",
 "page/475296": "hetsumani", "page/482227": "vero.marengere", "page/486426": "Jagielka", "page/486484": "SpaceJoe", "page/487809": "BenDrain", "page/491965": "cmilo1269", "page/492346": "190099", "page/495664": "aunrea",
 "page/496000": "RowanT.Films", "page/496286": "16GPanskaToman_Kristian", "page/496733": "16GPanskaKomarkova_Marina", "page/496736": "16GPanskaKomarkova_Marina", "page/496868": "CalGre", "page/499167": "Drakulla", "page/500557": "agaudiodesigns", "page/508398": "Zel12",
 "page/511402": "KikeVilaplana", "page/513428": "annstory4520", "page/515158": "blwuens", "page/529077": "danielad", "page/535366": "Tetoszka", "page/540131": "aidansamuel", "page/540132": "aidansamuel", "page/540146": "aidansamuel",
 "page/541112": "Chelly01", "page/553200": "NachtmahrTV", "page/556492": "cookies+policy", "page/556727": "DrDufus", "page/557125": "melisandepope", "page/558213": "Geeber", "page/573152": "fleurescence", "page/575370": "TRP",
 "page/576454": "TRP", "page/577968": "birdOfTheNorth", "page/577969": "birdOfTheNorth", "page/580220": "FartMuffin", "page/583568": "thereverbjunkie", "page/587153": "fernandohzilio", "page/588623": "wilika2", "page/588624": "wilika2",
 "page/588625": "wilika2", "page/612769": "jb_stems", "page/613293": "birdOfTheNorth", "page/616330": "Novablox", "page/622414": "fluctuating_frequency", "page/62331": "bsumusictech", "page/624419": "GzSound", "page/624530": "John_Dagaz",
 "page/62455": "bsumusictech", "page/631968": "PDaefaul", "vsco/Keys/Upright Piano/Player_dyn2_rr1_008.wav": "Simon Dalzell, Versilian Studios (VS Chamber Orchestra: Community Edition)", "vsco/Keys/Upright Piano/Player_dyn2_rr1_012.wav": "Simon Dalzell, Versilian Studios (VS Chamber Orchestra: Community Edition)", "vsco/Keys/Upright Piano/Player_dyn2_rr1_016.wav": "Simon Dalzell, Versilian Studios (VS Chamber Orchestra: Community Edition)", "vsco/Keys/Upright Piano/Player_dyn2_rr1_020.wav": "Simon Dalzell, Versilian Studios (VS Chamber Orchestra: Community Edition)", "vsco/Keys/Upright Piano/Player_dyn2_rr1_024.wav": "Simon Dalzell, Versilian Studios (VS Chamber Orchestra: Community Edition)", "vsco/Keys/Upright Piano/Player_dyn2_rr1_028.wav": "Simon Dalzell, Versilian Studios (VS Chamber Orchestra: Community Edition)",
 "vsco/Keys/Upright Piano/Player_dyn2_rr1_032.wav": "Simon Dalzell, Versilian Studios (VS Chamber Orchestra: Community Edition)"}
BY = {"dev/411087": "CC-BY-3.0", "dev/220295": "CC-BY-3.0", "dev/404539": "CC-BY-4.0", "dev/404540": "CC-BY-4.0", "dev/404543": "CC-BY-4.0", "dev/404544": "CC-BY-4.0", "dev/404545": "CC-BY-4.0", "dev/404551": "CC-BY-4.0", "dev/404553": "CC-BY-4.0",
 "dev/404554": "CC-BY-4.0", "dev/404555": "CC-BY-4.0", "page/220297": "CC-BY-3.0", "page/220299": "CC-BY-3.0"} # clips that are not CC0
NOISY = {"page/492346", "dev/269117", "dev/336540", "dev/336539", "eval/382998", "eval/425782", "eval/340363", "page/491965", "page/577968", "dev/273979",
 "dev/336541", "eval/383734", "dev/271456", "eval/405629", "eval/249322", "dev/399184", "dev/399186", "page/631968", "page/406807", "dev/360484",
 "page/616330", "dev/32918", "page/383827", "page/421332", "page/154843", "dev/344664", "page/515158", "page/222555", "page/487809", "page/353907",
 "page/500557", "page/580220", "page/179030", "page/62455", "page/136423", "page/272382", "Red_Library_Footsteps_2/R10-38-Shoes Scraping on Hard Surface.wav", "eval/71224", "page/62331", "page/624530"} # the noise of the room goes: these have quiet moments to take its print from
film = lambda c: not c.startswith(("dev/", "eval/", "page/", "vsco/")); had = {}
def clip(c):
    if c in had: return had[c]
    name = c.replace("/", "_").replace(" ", "_"); raw = next((f"{OUT}/raw/{f}" for f in sorted(os.listdir(OUT + "/raw")) if f == name or f.rsplit(".", 1)[0] == name), None)
    if not raw and c.startswith("page/"): raise SystemExit(f"please fetch https://freesound.org/s/{c[5:]}/ and put it into {OUT}/raw as {name}.flac or .wav")
    if not raw: raw = f"{OUT}/raw/{name}{'.wav' if c[:4] in ('dev/', 'eval') else ''}"; r = requests.get(FILM + urllib.parse.quote(c) if film(c) else VSCO + urllib.parse.quote(c[5:]) if c.startswith("vsco/") else FSD + c + ".wav", headers={"User-Agent": "gecam-library/1.0"}, timeout=120); r.raise_for_status(); open(raw, "wb").write(r.content)
    x = M.hp(M.load(raw), 40); had[c] = M.clean(x, 2.2, .15) if c in NOISY else x; return had[c]
def onset(y):
    """Where the blow is, less 6 ms: back from the loudest place for as long as it is no quieter than 20 dB below it. What was before it, a rustle or the end of the last one, is cut off."""
    e, h = M.env(y, .001, .004); p = int(e.argmax()); i = p; low = e[p] - 20
    while i > 0 and e[max(0, i - 25):i].max() > low: i -= 1
    return max(0, i * h - int(.006 * M.SR))
def takes(spec):
    c = None; out = []
    for part in spec.split("; "):
        m = re.fullmatch(r"(?:(.+): )?([\d.]+)-([\d.]+)(?: x([\d.]+))?", part); c = m[1] or c; out.append((c, float(m[2]), float(m[3]), float(m[4] or 1)))
    return out
def cut(c, a, b, speed, how, low):
    y = M.hp(clip(c)[int(a * M.SR):int(b * M.SR)], low or (75 if how == "phrase" else 0)); y = y[onset(y):] if how == "hit" else y; n = len(y) / M.SR; i, o = {"hit": (.001, min(.09, n * .4)), "stroke": (.012, min(.08, n * .3)), "phrase": (.015, min(.12, n * .3))}[how]; y = M.fades(y, i, o); return soxr.resample(y, M.SR * speed, M.SR) if speed != 1 else y
S = []
for i, (spl, how, about, tags, spec) in TABLE.items():
    if ONLY and i not in ONLY: continue
    how, _, more = how.partition(" "); T = takes(spec); clips = list(dict.fromkeys(t[0] for t in T)); ex = {}
    if len({BY.get(c) for c in clips}) > 1: raise SystemExit(f"{i}: one licence for one sound, please")
    if how == "loop": c, a, b, _ = T[0]; y, L, _ = M.make_loop(clip(c)[int(a * M.SR):int(b * M.SR)], float(more)); ex.update(loopStart=M.ROLL, loopEnd=round(M.ROLL + L, 5))
    else:
        ys = [cut(*t, how, int(more[2:] or 0)) for t in T]; lv = np.array([M.fast(y) for y in ys]); out, sl, pos = [], [], 0
        for y, q in zip(ys, lv): y = y * (np.median(lv) / q) ** .8; out += [y, np.zeros(int(.06 * M.SR))]; sl.append([round(pos / M.SR, 3), round(len(y) / M.SR, 3)]); pos += len(y) + len(out[-1])
        y = np.concatenate(out); ex["slices"] = sl
    loop = how == "loop"; lv = M.rmsA(y) if loop else M.fast(y); y = y * 10 ** ((-23 if loop else -16) / 20) / lv; pk = np.abs(y).max(); y = M.limit(y, 10 ** (-1.5 / 20)) if pk > .84 else y; f = f"{OUT}/{i}.opus"; M.encode(y, f, 64); z = M.decode(f); lv = M.rmsA(z) if loop else M.fast(z)
    who = [*dict.fromkeys(WHO[c] for c in clips if not film(c)), *(["USC Cinema / Sunset Editorial collection, digitised by Craig Smith"] if any(film(c) for c in clips) else [])]
    S.append(dict(id=i, file=f"{i}.opus", description=about, tags=tags.split(), kind="loop" if loop else "set" if how == "hit" else "seq", loop=loop, seconds=round(len(y) / M.SR, 2), spl=spl, pa=float(f"{2e-5 * 10 ** (spl / 20) / lv:.4g}"), licence=next((BY[c] for c in clips if c in BY), "CC0-1.0"), author=", ".join(who),
     source=" ".join(dict.fromkeys(f"https://archive.org/details/{c.split('/')[0]}" if film(c) else "https://github.com/sgossner/VSCO-2-CE" if c.startswith("vsco/") else f"https://freesound.org/s/{c.split('/')[1]}/" for c in clips)), **ex)); print(f"{i:16s} {S[-1]['seconds']:5.2f} s  {len(ex.get('slices', []))} takes")
if ONLY and os.path.exists(OUT + "/manifest.json"): S = [s for s in json.load(open(OUT + "/manifest.json"))["sounds"] if s["id"] not in ONLY] + S
json.dump(dict(sounds=S), open(OUT + "/manifest.json", "w"), indent=1)
