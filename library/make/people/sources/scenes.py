"""Short names for the scenes of VR-Together Pilot 3: SEC3_RACHEL_SEC3_RACHEL_01_BaseAnimation.bvh -> s3_rachel_1.bvh. scenes.py <folder>"""
import os, re, sys
for f in sorted(os.listdir(sys.argv[1])):
    m = re.match(r'^SEC(\d)_([A-Z]+)(?:_(.*))?\.bvh$', f)
    if not m: continue
    s, who, r = m.groups(); r = re.sub(r'BaseAnimation$', '', r or '1'); r = re.sub(r'^(SEC\d_.*?)\1$', r'\1', r); r = re.sub(r'^SEC\d_', '', r); r = re.sub(r'^0', '', r.replace('REP1_', '').replace('REP_', '').lower().replace('_cycle', '').strip('_')); os.rename(os.path.join(sys.argv[1], f), os.path.join(sys.argv[1], f's{s}_{who.lower()}_{r}.bvh'))
