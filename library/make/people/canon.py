# Shared by the Blender-side scripts: the canonical "gecam humanoid".
#   glTF axes: +Y up, character faces +Z, character's left is +X. Metres.
#   Every canonical bone has IDENTITY world rotation in the T-pose (arms along X, palms down, legs along -Y).
#   A canonical world rotation is N = W * O^-1, W = the Biped bone's world rotation, O = its rotation in the T-pose.
import numpy as np

BL2GL = np.array([[1,0,0],[0,0,1],[0,-1,0]],float)   # Blender (x,y,z) -> glTF (x,z,-y)

# Biped name -> (canonical name, canonical parent). VRM 1.0 humanoid names.
AXIAL = [
 ('Bip01 Pelvis','hips',None),('Bip01 Spine','spine','hips'),('Bip01 Spine1','chest','spine'),('Bip01 Spine2','upperChest','chest'),
 ('Bip01 Neck','neck','upperChest'),('Bip01 Head','head','neck'),('Bip01 LEye','leftEye','head'),('Bip01 REye','rightEye','head'),('Bip01 MJaw','jaw','head')]
FING = {'1':'Index','2':'Middle','3':'Ring','4':'Little'}
def _side(S,s):
    r=[(f'Bip01 {S} Clavicle',f'{s}Shoulder','upperChest'),(f'Bip01 {S} UpperArm',f'{s}UpperArm',f'{s}Shoulder'),
       (f'Bip01 {S} Forearm',f'{s}LowerArm',f'{s}UpperArm'),(f'Bip01 {S} Hand',f'{s}Hand',f'{s}LowerArm'),
       (f'Bip01 {S} Finger0',f'{s}ThumbMetacarpal',f'{s}Hand'),(f'Bip01 {S} Finger01',f'{s}ThumbProximal',f'{s}ThumbMetacarpal'),(f'Bip01 {S} Finger02',f'{s}ThumbDistal',f'{s}ThumbProximal')]
    for k,n in FING.items():
        r+=[(f'Bip01 {S} Finger{k}',f'{s}{n}Proximal',f'{s}Hand'),(f'Bip01 {S} Finger{k}1',f'{s}{n}Intermediate',f'{s}{n}Proximal'),(f'Bip01 {S} Finger{k}2',f'{s}{n}Distal',f'{s}{n}Intermediate')]
    r+=[(f'Bip01 {S} Thigh',f'{s}UpperLeg','hips'),(f'Bip01 {S} Calf',f'{s}LowerLeg',f'{s}UpperLeg'),(f'Bip01 {S} Foot',f'{s}Foot',f'{s}LowerLeg'),(f'Bip01 {S} Toe0',f'{s}Toes',f'{s}Foot')]
    return r
# facial bones: driven by translation only. canonical name, parent
FACE = [('Bip01 MBottomLip','lipBottom','jaw'),('Bip01 MTongue','tongue','jaw'),('Bip01 LMouthBottom','leftLipBottom','jaw'),('Bip01 RMouthBottom','rightLipBottom','jaw'),
 ('Bip01 MUpperLip','lipTop','head'),('Bip01 LUpperlip','leftLipTop','head'),('Bip01 RUpperlip','rightLipTop','head'),
 ('Bip01 LMouthCorner','leftMouthCorner','head'),('Bip01 RMouthCorner','rightMouthCorner','head'),
 ('Bip01 LCaninus','leftNasolabial','head'),('Bip01 RCaninus','rightNasolabial','head'),
 ('Bip01 LMasseter','leftMasseter','head'),('Bip01 RMasseter','rightMasseter','head'),
 ('Bip01 LCheek','leftCheek','head'),('Bip01 RCheek','rightCheek','head'),
 ('Bip01 LEyeBlinkTop','leftLidTop','head'),('Bip01 REyeBlinkTop','rightLidTop','head'),
 ('Bip01 LEyeBlinkBottom','leftLidBottom','head'),('Bip01 REyeBlinkBottom','rightLidBottom','head'),
 ('Bip01 LInnerEyebrow','leftBrowInner','head'),('Bip01 RInnerEyebrow','rightBrowInner','head'),
 ('Bip01 LOuterEyebrow','leftBrowOuter','head'),('Bip01 ROuterEyebrow','rightBrowOuter','head'),
 ('Bip01 MMiddleEyebrow','browMiddle','head'),('Bip01 MNose','nose','head')]
BODY = AXIAL+_side('L','left')+_side('R','right')
ALL = BODY+FACE
B2C = {b:c for b,c,p in ALL}; C2B = {c:b for b,c,p in ALL}; PARENT = {c:p for b,c,p in ALL}

def cols(x,y):
    x=np.array(x,float); y=np.array(y,float); return np.stack([x,y,np.cross(x,y)],1)
def limb_T(c):
    """T-pose world rotation of a Biped limb bone (columns = local X along bone, Y, Z), or None for bones that use their bind."""
    s = 1 if c.startswith('left') else -1
    if c.endswith('UpperArm') or c.endswith('LowerArm'): return cols((s,0,0),(0,0,-1))
    if c.endswith('Hand') or any(k in c for k in ('Index','Middle','Ring','Little')): return cols((s,0,0),(0,-1,0))
    if c.endswith('UpperLeg') or c.endswith('LowerLeg') or c.endswith('Foot'): return cols((0,-1,0),(0,0,1))
    if c.endswith('Toes'): return cols((0,0,1),(0,1,0))
    return None
def canon_O(bind):
    """bind: canonical name -> 3x3 world rotation at bind (glTF axes). Returns O per bone."""
    O={}
    for b,c,p in ALL:
        if c not in bind: continue
        T=limb_T(c)
        if T is not None: O[c]=T
        elif 'Thumb' in c:
            s='left' if c.startswith('left') else 'right'
            O[c]=limb_T(s+'Hand')@bind[s+'Hand'].T@bind[c]      # thumb rests as in the bind, relative to the hand
        else: O[c]=bind[c]                                       # axial and face bones: natural standing bind = identity
    return O
def orth(M):
    M=np.asarray(M,float)[:3,:3]; return M/np.linalg.norm(M,axis=0)
def ang(R): return float(np.degrees(np.arccos(np.clip((np.trace(R)-1)/2,-1,1))))
def q_from_m(R):
    # batch (...,3,3) -> xyzw
    R=np.asarray(R,float); m00,m11,m22=R[...,0,0],R[...,1,1],R[...,2,2]
    q=np.stack([np.sqrt(np.maximum(0,1+m00-m11-m22)),np.sqrt(np.maximum(0,1-m00+m11-m22)),np.sqrt(np.maximum(0,1-m00-m11+m22)),np.sqrt(np.maximum(0,1+m00+m11+m22))],-1)/2
    x,y,z,w=q[...,0],q[...,1],q[...,2],q[...,3]
    big=np.argmax(q,-1)
    s=[R[...,2,1]-R[...,1,2],R[...,0,2]-R[...,2,0],R[...,1,0]-R[...,0,1]]
    a=[R[...,0,1]+R[...,1,0],R[...,0,2]+R[...,2,0],R[...,1,2]+R[...,2,1]]
    out=np.zeros(q.shape)
    d=4*np.take_along_axis(q,big[...,None],-1)[...,0]
    c0=np.stack([x,a[0]/d,a[1]/d,s[0]/d],-1); c1=np.stack([a[0]/d,y,a[2]/d,s[1]/d],-1); c2=np.stack([a[1]/d,a[2]/d,z,s[2]/d],-1); c3=np.stack([s[0]/d,s[1]/d,s[2]/d,w],-1)
    for i,c in enumerate((c0,c1,c2,c3)): out=np.where((big==i)[...,None],c,out)
    return out/np.linalg.norm(out,axis=-1,keepdims=True)
