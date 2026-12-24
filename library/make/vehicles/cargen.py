# cargen.py - parametric 1980s/90s road vehicles. One script, many bodies.
#   blender -b --factory-startup --python cargen.py -- --spec sedan_us --out x.glb [--set '{"paint":[.3,.02,.02]}']
# Stations ("st") are metres measured back from the front bumper, heights are metres above the road: read them off a side view.
import sys,os,json,copy,re; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from cg_core import *
TEX=os.path.join(os.path.dirname(os.path.abspath(__file__)),'tex/')

# ---------------------------------------------------------------- materials (no textures except gauges/plates)
def lin(h): h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]; return [x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4 for x in c]
MAT=dict( # name: colour, metallic, roughness, extra
 paint=([.35,.02,.02],0,.35,dict(coat=1)), paint2=([.8,.8,.78],0,.35,dict(coat=1)), chrome=([.78,.79,.8],1,.12,{}), brightwork=([.55,.56,.57],1,.3,{}), trim=([.018,.018,.02],0,.55,{}), bumper=([.035,.035,.038],0,.6,{}),
 rubber=([.012,.012,.012],0,.75,{}), gap=([.004,.004,.004],0,.9,{}), under=([.012,.012,.012],0,.95,{}), dark=([.006,.006,.007],0,.8,{}), tire=([.02,.02,.021],0,.82,{}), rim=([.42,.43,.44],.9,.35,{}), rimdark=([.03,.03,.032],.3,.6,{}),
 reflector=([.85,.86,.88],1,.12,{}), glass=([.02,.03,.03],0,.03,dict(alpha=.26)), glass_dark=([.01,.012,.013],0,.03,dict(alpha=.62)),
 lens_radio=([.02,.05,.03],0,.3,{}), lens_clear=([.9,.92,.95],0,.08,dict(alpha=.34)), lens_head=([.86,.88,.9],.1,.12,{}), lens_red=([.36,.006,.008],0,.12,{}), lens_amber=([.75,.2,.01],0,.12,{}), lens_white=([.7,.72,.74],0,.15,{}), lens_blue=([.01,.05,.5],0,.12,{}),
 interior=([.045,.045,.05],0,.75,{}), interior2=([.09,.085,.08],0,.9,{}), cloth=([.10,.095,.10],0,.95,{}), headliner=([.30,.29,.27],0,.95,{}), dash=([.022,.022,.024],0,.55,{}), softtouch=([.03,.03,.032],0,.65,{}), wheelrim=([.018,.018,.018],0,.45,{}),
 mirror=([.92,.93,.94],1,.02,{}), plate=([.75,.75,.72],0,.4,{}), needle=([.9,.25,.03],0,.5,{}), gauges=([1,1,1],0,.4,{}), white=([.75,.75,.73],0,.4,{}), sign=([.9,.8,.35],0,.4,{}), bed=([.05,.05,.05],0,.8,{}), alu=([.6,.61,.62],.9,.4,{}), hazard=([.9,.35,.02],0,.5,{}))
LAMP_E=dict(lens_radio=[.1,1,.45],lens_head=[1,.88,.7],lens_red=[1,.03,.02],lens_amber=[1,.42,.04],lens_white=[1,.93,.8],lens_blue=[.05,.15,1])
def material(name,col=None,tex=None):
    c,m,r,x=MAT[name]; c=col or c; b=bpy.data.materials.new(name); b.use_nodes=True; p=b.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*c,1); p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r
    if x.get('coat'): p.inputs['Coat Weight'].default_value=1; p.inputs['Coat Roughness'].default_value=.04
    if 'alpha' in x: p.inputs['Alpha'].default_value=x['alpha']; b.surface_render_method='BLENDED' if hasattr(b,'surface_render_method') else None
    b.use_backface_culling='alpha' not in x
    if tex:
        t=b.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(tex); t.image.pack(); b.node_tree.links.new(t.outputs[0],p.inputs['Base Color'])
        if name=='gauges': b.node_tree.links.new(t.outputs[0],p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=0.0
    return b

# ---------------------------------------------------------------- specs
BASE=dict(kind='car',L=4.9,W=1.80,H=1.41,axF=.95,WB=2.72,cowl=1.60,wst=2.10,roofe=3.35,blb=3.78, z_hood=.72,z_cowl=.93,z_belt=.94,z_deck=.94,z_tail=.90,z_ws=1.36,z_re=1.36,
 wF=.94,wR=.95,wbelt=.955,wroof=.70,rF=.16,rR=.12,bowF=.05,bowR=.03,bump=.10,tuck=.10,sill=.20,edge=.040,edgeF=.028,crown=.03,ledge=.018,
 section=[(0,.93),(.07,.962),(.35,.99),(.56,1.0),(.8,.985),(1,.955)],nose=[(0,-.10),(.3,-.015),(.6,0),(1,-.035)],tail=[(0,-.12),(.3,-.02),(.6,0),(1,-.03)],
 gbow=.10,gbowR=.06,grF=.07,grR=.09,barrel=1.12,roofcrown=.028,groof=.045,tire=dict(R=.317,w=.195,rim=.178),track=1.49,arch=dict(gap=.055,n=2.35,kz=1.0),archr=dict(gap=.055,n=2.35,kz=1.0),lip=.012,
 pillars=dict(B=2.62,C=3.42,q=None),win=dict(v0=.05,v1=.915,a=.045,r=.035),doors=4,door_front=1.72,door_rear=3.50,
 bumper='us',grille='us',lamps='quad',taillamps='us',rim='cover',mirror='chrome',rub=True,paint=[.10,.16,.22],paint2=None,chrome_trim=True,interior=True,rhd=False)
BOX=[(0,.965),(.08,.985),(.30,.998),(.6,1.0),(1,.99)]   # van/bus/truck side: almost straight
SPEC={
 # full-size American saloon, early 80s: long, flat bonnet, upright glass, chrome bumpers
 'sedan_us':dict(L=5.20,W=1.92,H=1.42,axF=1.02,WB=2.92,cowl=1.74,wst=2.16,roofe=3.62,blb=3.95,z_hood=.865,z_cowl=.96,z_belt=.955,z_deck=.965,z_tail=.93,z_ws=1.375,z_re=1.375,wroof=.72,tire=dict(R=.343,w=.215,rim=.19),track=1.58,pillars=dict(B=2.86,C=3.56),door_front=1.88,door_rear=3.62,paint=[.13,.17,.20],interior=dict(wheel='us',gauges='us')),
 # Japanese compact saloon, mid 80s: thin pillars, black plastic, flat lamps
 'sedan_jp':dict(L=4.43,W=1.68,H=1.385,axF=.85,WB=2.52,cowl=1.42,wst=1.96,roofe=3.06,blb=3.56,z_hood=.755,z_cowl=.92,z_belt=.925,z_deck=.965,z_tail=.945,z_ws=1.335,z_re=1.33,wroof=.60,bump=.055,section=[(0,.93),(.07,.965),(.35,.992),(.60,1.0),(.80,.985),(1,.95)],tire=dict(R=.298,w=.185,rim=.178),track=1.43,
   pillars=dict(B=2.40,C=2.96,q=3.18,lean=.13,leanq=.20),door_front=1.52,door_rear=3.06,bumper='jp',grille='jp',lamps='rect',lampw=.30,taillamps='jp',tailw=.42,rim='slot',mirror='trim',chrome_trim='trim',platefmt='jp',platez=.72,rhd=True,rubmat='rubber',paint=[.62,.62,.60],interior=dict(wheel='jp',gauges='jp',hpz=.49),zbump=.44,cells=[(0,.24,'ind'),(.24,.74,'tail'),(.74,1,'rev')],rF=.13),
 # Japanese sports coupe around 1990: low nose, fast glass, colour-coded bumpers, small spoiler
 'coupe_jp':dict(L=4.47,W=1.70,H=1.285,axF=.92,WB=2.48,cowl=1.60,wst=2.27,roofe=2.98,blb=3.80,z_hood=.665,z_cowl=.885,z_belt=.895,z_deck=.925,z_tail=.905,z_ws=1.24,z_re=1.235,hoodk=.55,wroof=.545,bump=.05,rF=.26,rR=.17,bowF=.10,bowR=.05,edge=.055,edgeF=.035,crown=.045,gbow=.17,gbowR=.10,grF=.09,grR=.10,barrel=1.2,roofcrown=.035,
   section=[(0,.925),(.07,.965),(.35,.995),(.55,1.0),(.78,.985),(1,.935)],nose=[(0,-.07),(.3,-.01),(.6,-.01),(1,-.075)],tire=dict(R=.312,w=.205,rim=.19,et=.62),track=1.475,arch=dict(gap=.04,n=2.1,kz=1.02),archr=dict(gap=.04,n=2.1,kz=1.02),pillars=dict(B=2.78,C=3.10,lean=.10),doors=2,door_front=1.62,door_rear=2.78,
   bumper='jp2',bumpmat='paint',grille='body',lamps='slim',lampw=.40,lamph=.085,lampdrop=.050,corner=True,cornerlen=.09,taillamps='jp',tailw=.50,tailh=.125,taildrop=.085,rim='five',mirror='paint',chrome_trim='trim',rub=False,platefmt='jp',platez=.44,rhd=True,sill=.165,noseup=.0,tailup=.06,zbump=.42,bh=.085,paint=[.55,.018,.014],drip=False,spoiler='lip',
   interior=dict(wheel='sport',gauges='sport',hpz=.40,hpy=2.53,bolster=1.0,reary=3.02,cloth='cloth',tilt=22),cells=[(0,.22,'ind'),(.22,.80,'tail'),(.80,1,'rev')]),
 # European hatchback, mid 80s
 'hatch_eu':dict(L=3.90,W=1.64,H=1.40,axF=.78,WB=2.45,cowl=1.26,wst=1.80,roofe=3.40,blb=3.70,z_hood=.775,z_cowl=.925,z_belt=.935,z_deck=.945,z_tail=.94,z_ws=1.345,z_re=1.34,wroof=.60,bump=.06,edgeR=.02,tail=[(0,-.05),(.3,-.0),(.6,0),(1,-.015)],rF=.13,rR=.14,tire=dict(R=.283,w=.175,rim=.165),track=1.41,arch=dict(gap=.045,n=2.1,kz=1.0),archr=dict(gap=.045,n=2.1,kz=1.0),
   pillars=dict(B=2.52,C=3.22,lean=.06),doors=2,door_front=1.36,door_rear=2.52,bumper='jp',grille='jp',lamps='round',lamph=.17,lampdrop=.035,corner=False,taillamps='jp',tailw=.30,tailh=.17,taildrop=.20,tailwrapx=.05,rim='steel',mirror='trim',chrome_trim='trim',platefmt='eu',platez=.60,rubmat='rubber',paint=[.42,.02,.02],interior=dict(wheel='eu',gauges='eu',hpz=.50),zbump=.43,cells=[(0,.36,'ind'),(.36,.80,'tail'),(.80,1,'rev')]),
 # American full-size van
 'van_us':dict(L=5.10,W=2.00,H=2.06,axF=.88,WB=3.20,cowl=.78,wst=1.32,roofe=4.90,blb=4.985,z_hood=1.12,z_cowl=1.22,z_belt=1.225,z_deck=1.225,z_tail=1.225,z_ws=1.95,z_re=1.96,wroof=.79,bump=.10,bumpR=.7,section=BOX,wbelt=1.,edge=.02,edgeF=.05,edgeR=.012,ledge=.004,nose=[(0,-.06),(.3,-.0),(.6,0),(1,-.05)],tail=[(0,-.04),(.2,0),(1,0)],wF=.95,wR=.985,sill=.30,tailup=.06,barrel=2.0,groof=.07,gbow=.13,gbowR=.02,grF=.09,grR=.05,roofcrown=.05,Hs=.9,
   tire=dict(R=.355,w=.225,rim=.19),track=1.68,pillars=dict(B=2.05,C=2.05),vanside=True,door_front=.98,door_rear=2.05,doors=2,blw=.10,bumper='us',grille='us',lamps='rect',lampw=.21,lamph=.15,taillamps='us',tailw=.0,tailbox='van',rim='dish',mirror='trim',mirsize=1.35,rub=True,zrub=.72,zbump=.56,paint=[.60,.59,.55],interior=dict(wheel='us',gauges='us',hpz=.94,hpy=1.72,rear=False,floor=.62,wheelz=.30,tilt=32),platez=.80,lip=.012),
 # American pickup, single cab
 'pickup_us':dict(L=5.02,W=1.99,H=1.78,axF=.96,WB=3.02,cowl=1.60,wst=2.04,roofe=2.90,blb=3.02,z_hood=1.055,z_cowl=1.155,z_belt=1.16,z_deck=1.17,z_tail=1.17,z_ws=1.70,z_re=1.70,wroof=.70,bump=.10,section=[(0,.955),(.08,.98),(.40,1.0),(.55,1.0),(.62,.985),(1,.955)],sill=.36,tailup=.04,noseup=.02,tail=[(0,-.03),(.2,0),(1,0)],rR=.06,bowR=.005,wR=.98,edgeR=.02,gbow=.09,gbowR=.0,grR=.06,Hs=.8,
   tire=dict(R=.372,w=.235,rim=.19),track=1.65,arch=dict(gap=.06,n=2.5,kz=1.0),archr=dict(gap=.06,n=2.5,kz=1.0),pillars=dict(B=2.78,C=2.78),onewin=True,blw=.12,doors=2,door_front=1.72,door_rear=2.82,bumper='us',grille='us',lamps='rect',lampw=.22,lamph=.15,taillamps='us',tailw=.0,tailbox='pickup',rim='dish',mirror='chrome',mirsize=1.25,rub=False,bed=(3.12,4.90,.79,.83),zbump=.60,paint=[.05,.09,.22],paint2=[.72,.71,.66],twotone=True,
   interior=dict(wheel='us',gauges='us',hpz=.88,hpy=2.48,rear=False,floor=.62,wheelz=.30,tilt=30),platez=.62),
}
def variant(base,**k):
    d=copy.deepcopy(SPEC[base])
    for a,b in k.items(): d[a]={**d[a],**b} if isinstance(b,dict) and isinstance(d.get(a),dict) else b
    return d
SPEC['police_us']=variant('sedan_us',paint=[.012,.012,.014],paint2=[.78,.78,.75],police=True,rim='dish',rub=True,chrome_trim='brightwork',kit=['police'])
SPEC['police_jp']=variant('sedan_jp',L=4.62,WB=2.64,blb=3.70,roofe=3.18,paint=[.012,.012,.014],paint2=[.80,.80,.78],kit=['police'],policekit='jp',rim='dish',platefmt='jp',door_rear=3.18,pillars=dict(B=2.46,C=3.08,q=3.30))
SPEC['taxi_jp']=variant('sedan_jp',L=4.66,WB=2.68,blb=3.74,roofe=3.20,paint=[.78,.50,.02],kit=['taxi'],rim='dish',door_rear=3.20,pillars=dict(B=2.48,C=3.10,q=3.32),taxiband=[.02,.16,.07])
# upright European saloon, early 80s
SPEC['sedan_eu']=variant('sedan_jp',L=4.74,W=1.73,H=1.435,axF=.86,WB=2.70,cowl=1.52,wst=1.98,roofe=3.28,blb=3.72,z_hood=.85,z_cowl=.965,z_belt=.965,z_deck=.985,z_tail=.955,z_ws=1.385,z_re=1.385,wroof=.64,tire=dict(R=.317,w=.185,rim=.178),track=1.45,pillars=dict(B=2.58,C=3.16,q=None),door_front=1.64,door_rear=3.24,bumper='jp2',zbump=.50,bump=.085,grille='bar',lampw=.34,lamph=.16,rim='steel',mirror='trim',chrome_trim='brightwork',platefmt='eu',platez=.74,rhd=False,taillamps='jp',tailw=.36,tailh=.20,paint=[.30,.035,.03],rub=True,zrub=.58,interior=dict(wheel='eu',gauges='eu',hpz=.54))
# boxy GT coupe, early 90s: flared arches, four round tail lamps, boot wing
SPEC['gt_jp']=variant('coupe_jp',L=4.54,W=1.77,H=1.33,axF=.91,WB=2.61,cowl=1.58,wst=2.16,roofe=3.10,blb=3.70,z_hood=.715,z_cowl=.90,z_belt=.915,z_deck=.965,z_tail=.945,z_ws=1.285,z_re=1.28,wroof=.585,rF=.17,rR=.12,bowF=.06,bowR=.03,edge=.045,crown=.035,gbow=.12,barrel=1.15,section=[(0,.93),(.07,.968),(.35,.994),(.56,1.0),(.80,.982),(1,.935)],nose=[(0,-.05),(.3,-.005),(.6,0),(1,-.05)],
  pillars=dict(B=2.84,C=3.30,lean=.12),door_front=1.62,door_rear=2.84,lamps='slim',lampw=.36,lamph=.10,grille='jp',cornerlen=.06,bumper='jp',bumpmat='paint',zbump=.42,bh=.075,taillamps='round4',spoiler=None,wing='gt',rim='five',tire=dict(R=.318,w=.225,rim=.203,et=.70),track=1.50,arch=dict(gap=.035,n=2.0),archr=dict(gap=.035,n=2.0),lip=.022,lipmat='paint',paint=[.055,.06,.07],rub=False,interior=dict(wheel='sport',gauges='jp',hpz=.42,hpy=2.52,reary=3.10,bolster=1.0),platez=.44)
# fastback coupe, late 80s, pop-up headlamps on a node that moves
SPEC['fastback_jp']=variant('coupe_jp',L=4.40,W=1.69,H=1.275,axF=.90,WB=2.45,cowl=1.56,wst=2.24,roofe=2.82,blb=4.05,z_hood=.645,z_cowl=.875,z_belt=.89,z_deck=.915,z_tail=.90,z_ws=1.225,z_re=1.225,wroof=.54,pillars=dict(B=2.74,C=3.06,lean=.06),door_front=1.58,door_rear=2.74,lamps='popup',grille='none',corner=True,cornerlen=.10,lamph=.075,lampdrop=.075,taillamps='jp',tailw=.60,tailh=.115,taildrop=.10,cells=[(0,.20,'ind'),(.20,.84,'tail'),(.84,1,'rev')],spoiler=None,rim='slot',paint=[.70,.70,.68],interior=dict(wheel='sport',gauges='jp',hpz=.40,hpy=2.48,reary=2.98,bolster=1.0),blw=.05)
SPEC['taxi_us']=variant('sedan_us',paint=[.80,.42,.015],kit=['taxi'],rim='dish')
# 1990 touring car from the coupe, and an oval-track stock car
SPEC['touring']=variant('coupe_jp',H=1.235,paint=[.78,.78,.76],paint2=[.02,.05,.32],kit=['race'],rim='mesh',tire=dict(R=.318,w=.245,rim=.215,et=.72),track=1.52,arch=dict(gap=.018,n=2.0),archr=dict(gap=.018,n=2.0),sill=.10,tailup=.04,zbump=.37,wing=True,spoiler=None,lip=.02,number='',bare=True,platef=False,rhd=False,interior=dict(wheel='race',gauges='race',rear=False,passenger=False,hpz=.36))
SPEC['stockcar']=variant('sedan_us',L=5.08,W=1.88,H=1.30,axF=1.00,WB=2.79,cowl=1.80,wst=2.42,roofe=3.36,blb=4.10,z_hood=.72,z_cowl=.885,z_belt=.90,z_deck=.94,z_tail=.92,z_ws=1.255,z_re=1.255,wroof=.58,bump=.03,rF=.24,bowF=.12,edge=.05,nose=[(0,-.02),(.3,0),(.6,-.02),(1,-.09)],tail=[(0,-.03),(.3,0),(1,-.03)],pillars=dict(B=3.05,C=3.5,lean=.14),onewin=False,doors=2,door_front=1.95,door_rear=3.05,bumper='none',grille='none',lamps='none',corner=False,taillamps='none',rim='steel',colours=dict(rim=[.75,.45,.03]),chrome_trim=None,rub=False,sill=.13,tailup=.05,tire=dict(R=.352,w=.28,rim=.19,et=.45),track=1.58,arch=dict(gap=.05,n=2.0),archr=dict(gap=.05,n=2.0),drip=False,
  paint=[.02,.05,.35],paint2=[.80,.22,.01],kit=['race','stock'],number='',bare=True,platef=False,platez=None,interior=dict(wheel='race',gauges='race',rear=False,passenger=False,hpz=.42,hpy=2.68),mirror='trim',mirsize=.6)
BIG=dict(section=BOX,wbelt=1.,edge=.012,edgeF=.018,edgeR=.010,ledge=.003,nose=[(0,-.03),(.15,0),(1,0)],tail=[(0,-.03),(.15,0),(1,0)],crown=.0,hoodin=.2,doors=2,chrome_trim=None,mirror='trim',mirsize=1.5,rub=False,lip=.015,drip=False,bonnet=False,handles=False)
# high-floor city bus, 1980s
SPEC['bus_city']=dict(BIG,step=.30,cstep=18,L=11.6,W=2.50,H=3.02,axF=2.55,WB=6.05,cowl=.115,wst=.26,roofe=11.46,blb=11.49,z_hood=1.28,z_cowl=1.29,z_belt=1.30,z_deck=1.30,z_tail=1.30,z_ws=2.86,z_re=2.86,wF=.975,wR=.985,rF=.20,rR=.12,bowF=.05,bowR=.01,wroof=1.10,bump=.08,bumpR=1.,barrel=5.,groof=.12,gbow=.07,gbowR=.01,grF=.16,grR=.10,roofcrown=.06,Hs=1.0,sill=.32,tailup=.05,noseup=.0,
   tire=dict(R=.50,w=.29,rim=.285,et=.30),track=2.10,arch=dict(gap=.06,n=2.6,kz=1.0),archr=dict(gap=.06,n=2.6,kz=1.0),pillars=dict(B=1.70,C=1.70),win=dict(v0=.03,v1=.74,a=.05,r=.05),bus=True,door_front=.60,door_rear=1.66,bumper='jp',bh=.05,zbump=.60,lamps='quad',lampdrop=.36,lamph=.13,grille='none',cornerlen=.02,taillamps='us',tailw=0,tailbox='van',rim='steel',paint=[.70,.69,.65],paint2=[.03,.16,.34],greg=None,kit=['bus'],
   interior=dict(wheel='eu',gauges='eu',hpz=1.08,hpy=1.10,rear=False,passenger=False,floor=.80,xs=.72,tilt=58,reach=.36,wheelz=.27,wheelR=.235,binw=.46),platez=.80,backlight=True,blw=.25)
# pumper with a flat-faced custom cab
SPEC['fire_engine']=dict(BIG,step=.22,cstep=18,backlight=False,L=8.40,W=2.44,H=2.72,axF=1.62,WB=4.55,cowl=.36,wst=.50,roofe=2.72,blb=2.76,z_hood=1.36,z_cowl=1.37,z_belt=1.38,z_deck=1.40,z_tail=1.40,z_ws=2.58,z_re=2.58,wF=.98,wR=.99,rF=.16,rR=.05,bowF=.05,bowR=.0,wroof=1.06,bump=.32,bumpR=.4,barrel=4.,groof=.09,gbow=.07,gbowR=.0,grF=.12,grR=.06,roofcrown=.05,Hs=1.05,sill=.36,tailup=.08,noseup=.04,
   tire=dict(R=.50,w=.29,rim=.285,et=.30),track=2.04,arch=dict(gap=.07,n=2.6,kz=1.0),archr=dict(gap=.07,n=2.6,kz=1.0),pillars=dict(B=1.52,C=2.52,lean=.0),win=dict(v0=.04,v1=.80,a=.05,r=.05),door_front=.62,door_rear=1.52,bumper='us',zbump=.60,lamps='quad',lampdrop=.40,lamph=.13,grille='us',cornerlen=.02,taillamps='us',tailw=0,tailbox='van',rim='steel',paint=[.45,.008,.008],paint2=[.75,.75,.72],kit=['fire'],
   interior=dict(wheel='us',gauges='us',hpz=1.12,hpy=1.38,rear=False,floor=.84,xs=.66,tilt=50,reach=.38,wheelz=.27,wheelR=.225),platez=None,platef=False,blw=.4)
SPEC['ambulance_us']=variant('van_us',paint=[.80,.80,.78],paint2=[.70,.10,.01],kit=['ambulance'],rub=False)
def known_keys():
    here=os.path.dirname(os.path.abspath(__file__)); src=''.join(open(os.path.join(here,f)).read() for f in('cargen.py','cg_kits.py','cg_interior.py')); return set(re.findall(r"\bS(?:\.get\(|\[)'(\w+)'",src))|set(BASE)|{k for d in SPEC.values() for k in d}
def spec(name,over=None):
    import difflib
    if name not in SPEC: raise SystemExit(f"cargen: no spec '{name}'. Nearest: {difflib.get_close_matches(name,SPEC,3,.3)}. All: {', '.join(SPEC)}")
    K=known_keys(); bad=[k for k in (over or {}) if k not in K]
    if bad: raise SystemExit(f"cargen: unknown setting {bad[0]!r}. Nearest: {difflib.get_close_matches(bad[0],K,4,.4)}. Colours are linear RGB lists, e.g. paint=[.3,.02,.02]; lengths are metres.")
    s=copy.deepcopy(BASE)
    for d in (SPEC.get(name,{}),over or {}):
        for k,v in d.items():
            if isinstance(v,dict) and isinstance(s.get(k),dict): s[k].update(v)
            else: s[k]=v
    s['name']=name; return s

# ---------------------------------------------------------------- wheels
def wheel(M,node,t,style,side=1):
    """built round the origin, outside facing side*x. Profiles run so that the visible side is on the left of the direction of travel."""
    R,w,r=t['R'],t['w'],t['rim']; h=w/2; s=side
    def L(mat,P,n=28,sm=True): P=[(a,b*s) for a,b in P]; lathe(M,node,mat,P if s>0 else P[::-1],n=n,smooth_=sm)
    L('tire',[(r+.004,-h*.80),(r*.7+R*.3,-h*1.0),(R-.024,-h*.97),(R-.004,-h*.70),(R,0),(R-.004,h*.70),(R-.024,h*.97),(r*.7+R*.3,h*1.02),(r+.012,h*.94),(r+.004,h*.78)])
    face=h*t.get('et',.50); L('rimdark',[(r-.016,face-.01),(r-.024,-h*.75)],n=20); L('rimdark',[(r-.02,-h*.15),(0,-h*.15)],n=16)          # barrel + back plate (brake)
    def rimlip(m='rim'): L(m,[(r+.008,h*.80),(r+.002,h*.84),(r-.010,face+.004),(r-.024,face-.03)])
    if style in('cover','steel','dish'):
        rimlip()
        if style=='cover': # full wheel cover with radial fins
            L('rim',[(r-.010,face-.008),(r*.93,face+.006),(r*.80,face+.010),(r*.52,face+.000),(.058,face+.008),(.047,face+.020),(0,face+.022)]); k=26
            for i in range(k):
                a=360*i/k; R_=rotm('X',a); q=[(-.0035,r*.54),(.0035,r*.54),(.0055,r*.80),(-.0055,r*.80)]; f=[face+.0025,face+.0025,face+.0125,face+.0125]; M.add(node,'rimdark',[R_@np.array([s*(f[j]),q[j][0],q[j][1]]) for j in range(4)],[(s,0,0)]*4,[(0,1,2),(0,2,3)])
        else:
            L('rim',[(r-.018,face-.022),(r*.90,face-.040),(r*.72,face-.030),(r*.60,face-.016),(.080,face-.022),(.062,face-.040),(0,face-.040)]); k=16 if style=='steel' else 10
            for i in range(k):
                a=2*math.pi*i/k; b=np.linspace(0,2*math.pi,9)[:-1]; c=np.array([math.sin(a),math.cos(a)])*r*.80; e1=np.array([math.cos(a),-math.sin(a)]); e2=np.array([math.sin(a),math.cos(a)]); P=[(s*(face-.0335),*(c+e1*.014*math.cos(x)+e2*.010*math.sin(x))) for x in b]; M.add(node,'rimdark',P,[(s,0,0)]*8,[(0,j,j+1) for j in range(1,7)])
            L('chrome',[(.068,face-.030),(.062,face+.000),(.045,face+.013),(0,face+.018)],n=20)
    elif style in('mesh','five','three','turbine','slot'):
        rimlip(); L('rim',[(.062,face-.05),(.050,face-.014),(.032,face-.004),(.022,face+.004),(0,face+.005)],n=16)
        def spoke(a,w0,w1,skew=0,d=.03,r1=r-.012,z0=-.010,z1=-.004,r0=.035,n1=1):
            R_=rotm('X',a); q=[(-w0/2,r0),(w0/2,r0),(w1/2+skew,r1),(-w1/2+skew,r1)]; o=lambda j,dx: R_@np.array([s*(face+(z0 if j<2 else z1)+dx),q[j][0],q[j][1]]); F=[o(j,0) for j in range(4)]; B=[o(j,-d) for j in range(4)]; n=R_@np.array([s*1.,0,0]); M.add(node,'rim',F,[n]*4,[(0,1,2),(0,2,3)]); cc=sum(F)/4
            for i,j in((1,2),(3,0)): t_=nz(np.cross(F[j]-F[i],B[i]-F[i])[None])[0]; t_=t_*np.sign(t_@((F[i]+F[j])/2-cc)); M.add(node,'rim',[F[i],F[j],B[j],B[i]],[t_*.85+n*.25]*4,[(0,1,2),(0,2,3)])
        if style=='five': [spoke(72*i,.055,.080) for i in range(5)]
        elif style=='three': [spoke(120*i+a,.045,.050) for i in range(3) for a in(-17,17)]
        elif style=='mesh': [spoke(360*i/14,.011,.011,sk,.02) for i in range(14) for sk in(-.042,.042)]
        elif style=='turbine': [spoke(360*i/18,.010,.024,.03,.022) for i in range(18)]
        elif style=='slot': [spoke(45*i,.045,.092) for i in range(8)]

# ---------------------------------------------------------------- the car
class Car:
    def __init__(s,S):
        s.S=S; s.M=Mesh(); s.at={}; s.meta={}; L=S['L']; s.yF=L/2; s.st=lambda a: L/2-a
        s.lower(); s.green(); s.front(); s.rear(); s.sides(); s.wheels(); s.underside()
        import cg_kits; cg_kits.apply(s)
        if S['interior']: import cg_interior; cg_interior.build(s)
    # ---- lower body
    def lower(s):
        S=s.S; st=s.st; W=S['W']/2; L=S['L']; yF=s.yF-S['bump']; yR=-L/2+S['bump']*S.get('bumpR',.8); s.sF,s.sR=yF,yR; wF,wR=S['wF'],S['wR']; ym=st(S['axF']+S['WB']*.55)
        hw=lambda y: W*(1-(1-wF)*np.clip((np.asarray(y,float)-ym)/(yF-ym),0,2)**2.3-(1-wR)*np.clip((ym-np.asarray(y,float))/(ym-yR),0,2)**2.3); s.hw=hw
        top=pchip([(yF-.02,S['z_hood']),(st(S['axF']),S['z_hood']+(S['z_cowl']-S['z_hood'])*S.get('hoodk',.62)),(st(S['cowl']),S['z_cowl']),(st(S['pillars']['B']),S['z_belt']),(st(S['blb']),S['z_deck']),(yR+.02,S['z_tail'])]); s.top=top
        cr=S['crown']; T=lambda x,y: top(y)+cr*(1-np.clip(np.abs(x)/hw(y),0,1.2)**2)-cr*.35; s.T=T
        zb0=pchip([(yR,S['sill']+S.get('tailup',.10)),(st(S['axF']+S['WB'])-.42,S['sill']+.03),(st(S['axF']+S['WB'])+.40,S['sill']),(st(S['axF'])-.40,S['sill']),(st(S['axF'])+.42,S['sill']+.02),(yF,S['sill']+S.get('noseup',.04))])
        sec=pchip(S['section']); no=pchip(S['nose']); ta=pchip(S['tail']); e,eF=S['edge'],S['edgeF']
        rad=lambda sh,u: eF+(e-eF)*smooth(sh.uF[0],sh.uF[1],u)-(e-S.get('edgeR',eF))*smooth(sh.uR[0],sh.uR[1],u)
        sh=s.sh=Shell(yF,yR,hw,S['rF'],S['rR'],S['bowF'],S['bowR'],lambda x,y: zb0(y),T,lambda v,y: sec(v),no,ta,rad,Hs=S.get('Hs',.70),step=S.get('step',.12),cstep=S.get('cstep',11)); s.holes=[]; s.regions=[]; s.capreg=[]; s.R=S['tire']['R']
        s.yA=[st(S['axF']),st(S['axF']+S['WB'])]
        s.arch=[s.arch_pts(s.yA[i],S[('arch','archr')[i]]) for i in(0,1)]
    def arch_pts(s,yc,a):
        R=s.R+a['gap']; n=a['n']; zc=s.R*a.get('zc',1.0); sh=s.sh; k=a.get('ky',1.0); y0,y1=yc+R*k,yc-R*k; th=np.linspace(0,math.pi,19); Y=yc+R*k*np.sign(np.cos(th))*np.abs(np.cos(th))**(2/n); Z=zc+R*a['kz']*np.abs(np.sin(th))**(2/n)
        zl=[float(sh.zb(sh.uq(y,.5)[:,0])[0]) for y in (y0,y1)]; Y=np.concatenate([[y0,y0],Y[1:-1],[y1,y1]]); Z=np.concatenate([[zl[0],zc],Z[1:-1],[zc,zl[1]]]); return sh.uq(Y,Z)
    def lower_finish(s):
        S=s.S; sh=s.sh; U=sh.U; M=s.M; bot=[]; a=s.arch; k=0
        for u in U:
            while k<2 and u>=a[k][0,0]-.02:
                bot+= [tuple(p) for p in a[k]]; k+=1
            if any(b[0,0]-.02<=u<=b[-1,0]+.02 for b in a): continue
            bot.append((u,0.))
        top=np.stack([U,sh.vA(U)*sh.Hs],1); loop=np.vstack([bot,top[::-1]]); rows=np.array([.10,.24,.38,.52,.66,.80,.90])*sh.Hs; pts=np.stack(np.meshgrid(U[1:-1],rows),-1).reshape(-1,2)
        patch(M,sh,'body','paint',loop,s.holes,pts,regions=s.regions,dmin=.022); P,N,B=sh.fillet(U); s.B=B; gridmesh(M,'body','paint',P,N,mirror=True)
        # turned-in lower edge, wheel wells
        for i in range(2):
            A=sh.P(a[i]); xi=S['W']/2-.36; I=A.copy(); I[:,0]=xi; c=np.array([0,s.yA[i],s.R]); n=nz((c-A)*[0,1,1]); strip(M,'body','under',A,I,n,n,mirror=True); v,T=cdt(I[:,1:]); V=np.column_stack([np.full(len(v),xi),v]); M.add('body','under',V,[(1,0,0)]*len(V),T,True)
            if S['lip']: bead(M,sh,'body',S.get('lipmat','paint'),a[i][1:-1],.026,S['lip'],off=-.001,mirror=True,step=.2,prof=FLAT)
        E=[u for u in U if not any(b[0,0]<=u<=b[-1,0] for b in a)]
        for x0,x1 in((0,a[0][0,0]),(a[0][-1,0],a[1][0,0]),(a[1][-1,0],sh.L)):
            u=np.unique(np.concatenate([[x0],[e for e in E if x0<e<x1],[x1]])); A=sh.P0(np.stack([u,0*u],1)); I=A.copy(); I[:,0]*=.86; I[:,1]*=.985; strip(M,'body','under',A,I,np.tile([0,0,-1.],(len(u),1)),np.tile([0,0,-1.],(len(u),1)),mirror=True)
        g=s.g.P0(np.stack([s.g.U,0*s.g.U],1)); notch=[]
        if S.get('bed'): a0,a1,xb,zf=S['bed']; ya,yb=s.st(a0),s.st(a1); notch=[[(0.,yb),(xb,yb),(xb,ya),(0.,ya)]]; s.bedgeo(ya,yb,xb,zf)
        outer=np.vstack([B[:,:2]]+[resample(n,.25) for n in notch]+[g[::-1,:2]]); pts=grid(outer,S.get('step',.13),S.get('step',.13)*1.2); patch(M,Cap(s.T),'body','paint',outer,s.capholes,pts,regions=s.capreg,dmin=.03)
    def bedgeo(s,ya,yb,xb,zf):
        M=s.M; y=np.linspace(yb,ya,8); zt=s.T(np.full(8,xb),y); o=np.ones(8); A=np.stack([o*xb,y,zt],1); B=np.stack([o*xb,y,o*zf],1); strip(M,'body','bed',A,B,np.tile([-1.,0,0],(8,1)),np.tile([-1.,0,0],(8,1)),mirror=True)
        for yy,n in((ya,-1),(yb,1)): x=np.linspace(0,xb,4); z=s.T(x,np.full(4,yy)); A=np.stack([x,0*x+yy,z],1); B=np.stack([x,0*x+yy,0*x+zf],1); strip(M,'body','bed',A,B,np.tile([0,n*1.,0],(4,1)),np.tile([0,n*1.,0],(4,1)),mirror=True)
        quad(M,'body','bed',[(-xb,yb,zf),(xb,yb,zf),(xb,ya,zf),(-xb,ya,zf)],(0,0,1))
        for i in range(9): x=-xb+.08+i*(2*xb-.16)/8; box(M,'body','bed',(x,(ya+yb)/2,zf+.008),(.05,abs(ya-yb)-.02,.016),faces='xXZ')
        rbox(M,'body','under',(s.S['W']/2-.20-.12,s.yA[1],zf+.09),(.26,.95,.20),.05,1,mirror=True)
    # ---- greenhouse
    def green(s):
        S=s.S; st=s.st; sh=s.sh; W=S['W']/2; yF=st(S['cowl']); yR=st(S['blb']); e=S['edge']+S['ledge']; gw=lambda y: s.hw(y)*S['section'][-1][1]-e; s.gw=gw; dz=S['z_ws']
        rl=pchip([(st(S['wst']),S['z_ws']),(st(S['wst']+(S['roofe']-S['wst'])*S.get('peak',.42)),S['H']-S['roofcrown']*.65),(st(S['roofe']),S['z_re'])]); rc=S['roofcrown']; wr=S['wroof']
        Tr=lambda x,y: rl(y)+rc*(1-np.clip(np.abs(x)/wr,0,1.2)**2)-rc*.35; s.Tr=Tr; b=S['barrel']; k=lambda v: v**1.06
        wb=float(gw(st((S['cowl']+S['blb'])/2))); ratio=wr/wb; Wg=lambda v,y: 1-(1-ratio)*np.clip(v,-.2,1.2).clip(0)**b
        g=s.g=Shell(yF,yR,gw,S['grF'],S['grR'],S['gbow'],S['gbowR'],lambda x,y: s.T(x,y),Tr,Wg,lambda v: -(S['wst']-S['cowl'])*k(np.clip(v,0,1.2)),lambda v: -(S['blb']-S['roofe'])*k(np.clip(v,0,1.2)),lambda sh,u: np.full(np.shape(u),S['groof']),Hs=.50,step=S.get('step',.13),cstep=18); s.capholes=[]
        END[0]=g.L; H=g.Hs; w=S['win']; v0,v1=w['v0']*H,w['v1']*H; uA0,uA1=g.uF; uC0,uC1=g.uR; a=w['a']; r=w['r']; WN=[]
        vt=float(g.vA(np.array([0.]))[0])*H-.012
        ws=[(0,v0*.6),(uA0+.02,v0*.6),(uA0+.02,vt),(0,vt)]; WN.append(('glass_windscreen',roundpoly(ws,[0,r,r*1.4,0],4)))
        side=S.get('sidewin') or s.side_windows(uA1,uC0,v0,v1,a); WN+= [('glass',roundpoly(p,r,3)) for p in side]
        if S.get('backlight',True): bl=S.get('blw',.03); WN.append(('glass',roundpoly([(g.L,v0*.9),(uC1-bl,v0*.9),(uC1-bl,vt),(g.L,vt)],[0,r,r*1.4,0],4)))
        s.win=WN; hs=[resample(l,S.get('step',.12),True) for _,l in WN]; U=g.U; top=np.stack([U,g.vA(U)*H],1); bot=np.stack([U,0*U],1); loop=np.vstack([bot,top[::-1]]); M=s.M; pts=np.stack(np.meshgrid(U[1:-1],np.array([.25,.5,.75])*H),-1).reshape(-1,2)
        patch(M,g,'body','paint',loop,hs,pts,regions=(S.get('greg') or (lambda c:[]))(s),dmin=.02); P,N,B=g.fillet(U); gridmesh(M,'body','paint',P,N,mirror=True); s.roofB=B; pts=grid(B[:,:2],S.get('step',.13)*1.2,S.get('step',.13)*1.5); o=np.vstack([B[:,:2]]); patch(M,Cap(Tr),'body',S.get('roofmat','paint'),o,[],pts,dmin=.04)
        for (nm,l),h in zip(WN,hs):
            tint='glass'; patch(M,g,nm,tint,h,step=(.16,.13),off=-.008,dmin=.03); wall(M,g,'body','rubber',h,.001,-.024); bead(M,g,'body','rubber',l,.018,.004,closed=True,step=.16,prof=LIGHT)
            if S['chrome_trim']: bead(M,g,'body','chrome' if S['chrome_trim'] is True else S['chrome_trim'],off_loop(l,.013),.012,.006,closed=True,step=.16,prof=LIGHT)
        # interior side of pillars and roof
        patch(M,g,'interior','headliner',loop,hs,pts=np.stack(np.meshgrid(U[1:-1:2],np.array([.5])*H),-1).reshape(-1,2),off=-.024,flip=True,dmin=.02); patch(M,Cap(lambda x,y:Tr(x,y)-.028),'interior','headliner',np.vstack([(B*[.985,.985,1])[:,:2]]),[],grid(B[:,:2],.3,.35),flip=True,dmin=.05)
        # drip rail above the doors
        if S.get('drip',True):
            u=np.linspace(uA1-.03,uC0+.03,24); l=np.stack([u,g.vA(u)*H-.004],1); bead(M,g,'body',S.get('dripmat','trim'),l,.012,.012,step=.2,prof=LIGHT)
    def side_windows(s,uA1,uC0,v0,v1,a):
        g=s.g; S=s.S; st=s.st; P=S['pillars']; f=lambda y,z: g.uq(y,z)[0]; mid=lambda sta: float(g.uq(st(sta),(S['z_belt']+S['z_ws'])/2)[0,0]); uB=mid(P['B']); uC=mid(P['C']); lean=P.get('lean',.10); out=[]
        out.append([(uA1+a*.4+P.get('Alow',.0),v0),(uB-.035,v0),(uB-.035,v1),(uA1+a*.4,v1)])
        if S.get('vanside') or S.get('onewin'): return out
        if S.get('bus'):
            a,b,n=1.74,S['L']-.42,7; w=(b-a)/n
            for i in range(n): out.append([(mid(a+i*w)+.03,v0),(mid(a+(i+1)*w)-.03,v0),(mid(a+(i+1)*w)-.03,v1),(mid(a+i*w)+.03,v1)])
            return out
        out.append([(uB+.035,v0),(uC,v0),(uC-lean,v1),(uB+.035,v1)])
        if P.get('q'): uq=mid(P['q']); out.append([(uC+.04,v0),(uq,v0),(uq-P.get('leanq',.16),v1),(uC-lean+.04,v1)])
        return out
    # ---- front
    def rectF(s,x0,x1,z0,z1,r=.008,end='F',n=2):
        sh=s.sh; u0,u1=(sh.u_at_x(x0,end) if x0>0 else (0. if end=='F' else sh.L)),sh.u_at_x(x1,end); rr=[0 if x0<=0 else r,r,r,0 if x0<=0 else r]; return roundpoly([(u,float(sh.q_at(u,z)[0])) for u,z in((u0,z0),(u1,z0),(u1,z1),(u0,z1))],rr,n)
    def quadU(s,u0,u1,z0,z1,r=.008,n=2,z1b=None,z0b=None):
        sh=s.sh; Z=((u0,z0),(u1,z0b if z0b is not None else z0),(u1,z1b if z1b is not None else z1),(u0,z1)); return roundpoly([(u,float(sh.q_at(u,z)[0])) for u,z in Z],r,n)
    def recess(s,loop,depth=.05,wallmat='trim',back='dark',pts=None):
        h=resample(loop,.10,True); s.holes.append(h); wall(s.M,s.sh,'body',wallmat,h,0,-depth); patch(s.M,s.sh,'body',back,h,off=-depth,step=(.1,.08),dmin=.025); return h
    def lens(s,node,mat,loop,off=-.004,bez=None,inset=0.): h=resample(off_loop(loop,-inset) if inset else loop,.07,True); lo_,hi_=h.min(0),h.max(0); patch(s.M,s.sh,node,mat,h,off=off,step=(.07,.05),dmin=.018,uvf=(lambda v:(v-lo_)/(hi_-lo_)*[1,1]) if mat=='lens_head' else (lambda v:v*25)); (bead(s.M,s.sh,'body',bez,loop,.012,.006,closed=True,step=.1,prof=LIGHT) if bez else None)
    def front(s):
        S=s.S; sh=s.sh; M=s.M; W=S['W']/2; zt=S['z_hood']; k=S['lamps']; g=S['grille']; uc0,uc1=sh.uF
        z1=zt-S.get('lampdrop',.055); z0=z1-S.get('lamph',.125); w=float(sh.base(uc0)[0])
        def head(x0,x1,za=z0,zb=z1,bez='chrome'):
            l=s.rectF(x0,x1,za,zb,.012); s.recess(l,.05,'brightwork','reflector'); s.lens('lamp_head','lens_head',l,-.006,bez,.004); c=sh.P(np.array([l.mean(0)]))[0]; s.at.setdefault('at_head_r',[]).append(c)
        if k=='quad': d=.170; x1=w-.005; head(x1-d,x1); head(x1-2*d-.012,x1-d-.012); xi=x1-2*d-.03
        elif k=='rect': d=S.get('lampw',.235); x1=w-.005; head(x1-d,x1,bez=S.get('lampbez','trim')); xi=x1-d-.02
        elif k=='slim': d=S.get('lampw',.36); x1=w+.02; head(x1-d,x1,bez=None); xi=x1-d-.01
        elif k=='round':
            c=np.array([w-.10,(z0+z1)/2]); u=sh.u_at_x(c[0]); q=float(sh.q_at(u,c[1])[0]); a=np.linspace(0,2*math.pi,21)[:-1]; l=np.stack([u+.092*np.cos(a),q+.092*np.sin(a)],1); s.recess(l,.05,'chrome','reflector'); s.lens('lamp_head','lens_head',l,-.004,'chrome',.004); s.at['at_head_r']=[sh.P([[u,q]])[0]]; xi=w-.22
        elif k=='popup':   # raised pods; node lamp_pods goes down by 0.122 m when the lamps are off
            xi=w-.02; xc=.50; yc=s.sF-.26; zt_=float(s.T(xc,yc)); zc_=zt_+.052; rbox(M,'lamp_pods','paint',(xc,yc,zc_),(.31,.25,.125),.018,1,mirror=True); yf=yc+.1262; box(M,'lamp_pods','trim',(xc,yf-.001,zc_+.004),(.275,.004,.098),mirror=True,faces='Y')
            for sg in(1,-1): P=[(sg*xc+a*.128,yf+.003,zc_+.004+b*.042) for a,b in((-1,-1),(1,-1),(1,1),(-1,1))]; M.add('lamp_head','lens_head',P,[(0,1,0)]*4,[(0,1,2),(0,2,3)],uv=np.array([(0,0),(1,0),(1,1),(0,1)],float))
            s.at['at_head_r']=[np.array([xc,yf+.01,zc_])]
            c_=Cap(s.T); l=[(xc-.165,yc-.135),(xc+.165,yc-.135),(xc+.165,yc+.135),(xc-.165,yc+.135)]; ribbon(M,c_,'body','gap',l,.006,.0014,closed=True)
        # corner indicator wrapping round the wing
        if S.get('corner',True):
            ua=uc0+.012; ub=uc1+S.get('cornerlen',.10); l=s.quadU(ua,ub,z0,z1,.010); h=s.recess(l,.02,'trim','reflector'); s.lens('lamp_indicator','lens_amber',l,-.003,None,.004); s.at['at_ind_fr']=[sh.P(np.array([l.mean(0)]))[0]]
        # grille
        za,zb=(z0+S.get('grz0',0)),z1+.006
        if k=='none': xi=.5
        if g!='none':
            l=s.rectF(0,xi,za,zb,.010); s.recess(l,.05,'trim','dark'); m={'us':'chrome','jp':'trim','bar':'chrome','body':'paint'}[g]; n={'us':7,'jp':4,'bar':3,'body':2}[g]; ue=sh.u_at_x(xi)
            for i in range(n):
                z=za+(zb-za)*(i+1)/(n+1); q=sh.q_at(np.array([0,ue]),z); bead(M,sh,'body',m,[(0,q[0]),(ue-.006,q[1])],.007 if g=='us' else .012,.010,off=-.016,caps=False,prof=LIGHT)
            if g=='us':
                for x in np.arange(.055,xi-.02,.055): u=sh.u_at_x(x); bead(M,sh,'body','chrome',[(u,float(sh.q_at(u,za)[0])),(u,float(sh.q_at(u,zb)[0]))],.004,.006,off=-.018,caps=False,prof=LIGHT)
                bead(M,sh,'body','chrome',off_loop(l,.004),.016,.010,step=.12)
        s.bumper(1)
    def bumper(s,end):
        S=s.S; sh=s.sh; M=s.M; b=S['bumper'] if end>0 else S.get('bumperR',S['bumper']); d=S['bump']*(1 if end>0 else S.get('bumpR',.8)); a=s.arch[0][0,0] if end>0 else sh.L-s.arch[1][-1,0]
        def U(ue,m=8): c=(sh.uF if end>0 else (sh.L-sh.uR[1],sh.L-sh.uR[0])); u=np.unique(np.concatenate([np.linspace(0,c[0],5),np.linspace(*c,m),np.linspace(c[1],max(ue,c[1]+.02),4)])); return u if end>0 else sh.L-u
        z=S.get('zbump',.46)+(0 if end>0 else S.get('zbumpR',.03))
        if b=='none': return
        if b=='us':
            h=.066; sec=roundpoly([(-.03,z-h),(d*.82,z-h),(d,z-h*.55),(d,z+h*.60),(d*.86,z+h),(-.03,z+h)],[0,.02,.02,.016,.014,0],2); ue=min(a-.03,(sh.uF[1] if end>0 else sh.L-sh.uR[0])+.20); sweep_ring(M,sh,'body','chrome',sec,U(ue)); r=[(d-.004,z-.022),(d+.012,z-.018),(d+.012,z+.018),(d-.004,z+.022)]; sweep_ring(M,sh,'body','rubber',r,U(ue-.02))
            sec=roundpoly([(-.03,z-h-.11),(.035,z-h-.10),(.045,z-h+.01),(-.03,z-h+.01)],[0,.02,.0,0],2); sweep_ring(M,sh,'body',S.get('valance','paint'),sec,U(ue+.02))
            for x in(.36,): p=sh.P0(np.array([[sh.u_at_x(x,'F' if end>0 else 'R'),.2]]))[0]; rbox(M,'body','rubber',(p[0],p[1]+end*(d+.012),z-.005),(.05,.05,.16),.015,1,mirror=True)
        else: # plastic one-piece bumper, almost flush with the body, down to the valance
            zt=z+S.get('bh',.075); zl=S['sill']+(S.get('noseup',.04) if end>0 else S.get('tailup',.10)*.8)-.02; m=S.get('bumpmat','bumper'); sec=roundpoly([(-.03,zl),(d*.35,zl),(d*.80,z-.10),(d,z-.02),(d,zt-.035),(d*.80,zt),(-.03,zt)],[0,.03,.05,.03,.025,.012,0],2); ue=max(a-S.get('bumpgap',.012),sh.uF[1]+.02)
            k=lambda P: P; P=sweep_ring(M,sh,'body',m,sec,U(ue)); s.bz=(z,zt,d)
            if b=='jp2': r=[(d-.004,z+.004),(d+.008,z+.008),(d+.008,z+.036),(d-.004,z+.040)]; sweep_ring(M,sh,'body','rubber',r,U(ue-.004))
            if end>0 and S.get('intake',True): sw=roundpoly([(d*.55,z-.115),(d*.99,z-.045),(d*.99+.0025,z-.043),(d*.55+.0025,z-.118)],0,1); u=np.linspace(0,sh.u_at_x(S['W']*.30),6); sweep_ring(M,sh,'body','gap',sw,u)
    # ---- rear
    def rear(s):
        S=s.S; sh=s.sh; M=s.M; L=sh.L; zt=S['z_tail']; k=S['taillamps']; w=float(sh.base(sh.uR[1])[0]); z1=zt-S.get('taildrop',.075); z0=z1-S.get('tailh',.15); s.zplate=(z0+z1)/2; at=s.at
        def lampR(u0,u1,za,zb,node,mat,r=.006): l=s.quadU(u0,u1,za,zb,r); s.lens(node,mat,l,-.002,None,.003); return sh.P(np.array([l.mean(0)]))[0]
        xr=lambda x: sh.u_at_x(x,'R')
        if k=='round4':
            for i,(x,nm) in enumerate(((w-.095,'lamp_tail'),(w-.255,'lamp_brake'))):
                zc=(z0+z1)/2; a=np.linspace(0,2*math.pi,25)[:-1]; u=xr(x); q=float(sh.q_at(np.array([u]),zc)[0]); 
                l=np.stack([u+.071*np.cos(a),q+.071*np.sin(a)*sh.Hs/(float(sh.K(np.array([u]))[0,2]-sh.zb(np.array([u]))[0]))],1); s.recess(l,.028,'trim','dark'); s.lens(nm,'lens_red',l,-.003,'trim',.005); at['at_tail_r' if nm=='lamp_tail' else 'at_brake_r']=[sh.P([[u,q]])[0]]
            zb_=S.get('zbump',.46)+S.get('zbumpR',.03)+S.get('bh',.075)+.03
            for x0,x1,nm,mt,kk in((w-.13,w-.03,'lamp_indicator','lens_amber','at_ind_rr'),(w-.31,w-.23,'lamp_reverse','lens_white','at_reverse_r')): l=s.rectF(x0,x1,zb_+.0,zb_+.045,.006,'R'); s.lens(nm,mt,l,.002,None); at[kk]=[sh.P(np.array([l.mean(0)]))[0]]
        elif k!='none' and not S.get('tailbox'):
            # a dark housing, then lenses: outer = indicator, middle = tail and brake, inner = reverse
            uo=(sh.uR[1]+sh.uR[0])/2 if S.get('tailwrap',True) else sh.uR[1]+.01; uo-=S.get('tailwrapx',.03); xi=w-S.get('tailw',.34); ui=xr(xi); l=s.quadU(uo,ui,z0,z1,.010); s.recess(l,.03,'trim','dark')
            if S['chrome_trim'] is True and k=='us': bead(M,sh,'body','chrome',l,.012,.007,closed=True)
            cells=S.get('cells') or [(0,.30,'ind'),(.30,.78,'tail'),(.78,1,'rev')]
            for a,b,t in cells:
                ua,ub=uo+(ui-uo)*a+.004,uo+(ui-uo)*b-.004
                if t=='ind': at['at_ind_rr']=[lampR(ua,ub,z0+.006,z1-.006,'lamp_indicator',S.get('indlens','lens_amber'))]
                elif t=='rev': at['at_reverse_r']=[lampR(ua,ub,z0+.006,z1-.006,'lamp_reverse','lens_white')]
                elif t=='tail': zm=z0+(z1-z0)*.5; at['at_tail_r']=[lampR(ua,ub,z0+.006,zm-.002,'lamp_tail','lens_red')]; at['at_brake_r']=[lampR(ua,ub,zm+.002,z1-.006,'lamp_brake','lens_red')]
                elif t=='tailw': at['at_tail_r']=[lampR(ua,ub,z0+.006,z1-.006,'lamp_tail','lens_red')]
                elif t=='brakew': at['at_brake_r']=[lampR(ua,ub,z0+.006,z1-.006,'lamp_brake','lens_red')]
        if S.get('tailbox'):
            uc=(sh.uR[1]+sh.uR[0])/2; k=S['tailbox']; h=.30 if k=='van' else .34; zb_=S['z_belt']-h-(.06 if k=='van' else .10); u0,u1=((sh.uR[1]+.02,sh.uR[1]+.12) if k=='van' else (sh.uR[0]-.01,sh.uR[1]+.10)); l=s.quadU(u0,u1,zb_,zb_+h,.010); s.recess(l,.012,'trim','dark')
            for a,b,nm,mt in((0,.24,'lamp_reverse','lens_white'),(.24,.50,'lamp_indicator','lens_amber'),(.50,.75,'lamp_tail','lens_red'),(.75,1,'lamp_brake','lens_red')): c=lampR(u0+.004,u1-.004,zb_+h*a+.003,zb_+h*b-.003,nm,mt); at[{'lamp_reverse':'at_reverse_r','lamp_indicator':'at_ind_rr','lamp_tail':'at_tail_r','lamp_brake':'at_brake_r'}[nm]]=[c]
            for x in((.03,) if k=='van' else ()): ribbon(M,sh,'body','gap',[(L-.001,.05),(L-.001,sh.vA(np.array([L]))[0]*sh.Hs)],.012,.0012,mirror=False); ribbon(M,s.g,'body','gap',[(s.g.L-.001,.0),(s.g.L-.001,.9*s.g.Hs)],.012,.0012,mirror=False)
            if k=='pickup': 
                for z in(S['sill']+.16,): u=xr(.80); q=sh.q_at(np.array([L,u]),z); ribbon(M,sh,'body','gap',[(L,q[0]),(u,q[1])],.008,.0012); ribbon(M,sh,'body','gap',[(u,q[1]),(u,sh.Hs*.96)],.008,.0012)
        s.bumper(-1)
        if S.get('platez',1) is None: return
        q=float(sh.q_at(L,s.zplate if S.get('platez') is None else S['platez'])[0]); p=sh.P([[L,q]],.012)[0]; zb_=S.get('zbump',.46)+S.get('zbumpR',.03); p=np.array([0,s.sR-S['bump']*S.get('bumpR',.8)-.016,p[2]]) if p[2]<zb_+.10 and S['bumper']!='none' else p; s.plate(p[1],p[2],-1); s.at['at_plate_rear']=[p]
        if S.get('platef',True): zp=S.get('zbump',.46)-.005; s.plate(s.yF+.024,zp,1,name='plate_front')
    def plate(s,y,z,n,tilt=0,name='plate_rear'):
        w,h=(.305,.152) if s.S.get('platefmt','us')=='us' else ((.33,.165) if s.S['platefmt']=='jp' else (.52,.11)); sg=1 if n>0 else -1; quad(s.M,name,'plate',[(-w/2*-sg,y,z-h/2),(w/2*-sg,y,z-h/2),(w/2*-sg,y,z+h/2),(-w/2*-sg,y,z+h/2)][::1],(0,sg,0)); box(s.M,'body','trim',(0,y-sg*.006,z),(w+.012,.008,h+.012))
    # ---- sides: shut lines, mouldings, mirrors, handles
    def sides(s):
        S=s.S; sh=s.sh; M=s.M; st=s.st; g=s.g; W=S['W']/2; zs=S['sill']+.035; zb=lambda y: float(s.T(s.hw(y)*.95,y))
        def vline(sta,z0=zs,z1=None,lean=0.):
            y=st(sta); z1=(zb(y)-.02) if z1 is None else z1; z=np.linspace(z0,z1,6); return sh.uq(y-lean*(z-z0)/(z1-z0),z)
        df,dr,B=S['door_front'],S['door_rear'],S['pillars']['B']; f=vline(df); b=vline(B); r=vline(dr) if S['doors']==4 else None; lines=[f,b]
        if r is not None:  # rear door edge follows the wheel arch
            yb=st(dr); c=np.array([s.yA[1],s.R]); Rr=s.R+S['archr']['gap']+.05; z=np.linspace(zs,zb(yb)-.02,12); y=np.array([max(yb,c[0]+math.sqrt(max(0,Rr**2-(q-c[1])**2))) if abs(q-c[1])<Rr or q<c[1] else yb for q in z]); r=sh.uq(y,z); lines.append(r)
        end=lines[-1]; lines.append(np.array([f[0],end[0]]))
        for l in lines: ribbon(M,sh,'body','gap',l,.006,.0012)
        s.doorspan=(f,end)
        # bonnet and boot shut lines on the cap
        c=Cap(s.T); yh=s.sF-.035; yc=st(S['cowl'])+.03; hx=lambda y: float(s.hw(y))*S['section'][-1][1]-S.get('hoodin',.085); ys=np.linspace(yc,yh,8)
        if S.get('bonnet',True): ribbon(M,c,'body','gap',[(hx(y),y) for y in ys],.006,.0012); ribbon(M,c,'body','gap',[(0,yh+S['nose'][-1][1]+.0),(hx(yh),yh+S['nose'][-1][1]-.03)],.006,.0012)
        # cowl panel below the windscreen + wipers
        U=np.linspace(0,g.uF[0]+.03,9); A=g.P0(np.stack([U,0*U],1)); Bk=A.copy(); Bk[:,1]+=.075; Bk[:,2]=s.T(Bk[:,0],Bk[:,1])+.003; A[:,2]+=.004; strip(M,'body','trim',A,Bk,np.tile([0,0,1.],(9,1)),np.tile([0,0,1.],(9,1)),mirror=True)
        ch=g;
        wb_=.50*S['W']/1.8
        for x0,x1 in((-.02,-wb_),(wb_,.02)) if not S['rhd'] else ((.02,wb_),(-wb_,-.02)):
            l=np.array([(x0,.018),(x1,.032)]); l=resample(l,.08); p=ch.P(l,.016); tube(M,'body','rubber',p,.006,5); a=ch.P([[x0*.55+x1*.45,-.03]],.02)[0]; m=p[len(p)//2]; tube(M,'body','trim',[a,m+[0,0,.006]],.006,5)
        yd=st(S['blb'])-.03; yt=s.sR+.03; ys=np.linspace(yd-.02,yt,6)
        if st(S['blb'])-s.sR>.25: ribbon(M,c,'body','gap',[(hx(y),y) for y in ys],.006,.0012)
        if S['rub']:
            zr=S.get('zrub',.55); a=[p[:,0] for p in s.arch]; yy=lambda u: sh.base(u)[1]
            for u0,u1 in((sh.uF[1]+S.get('cornerlen',.1)+.05,None),):
                for x0,x1 in((s.arch[0][-1,0]+.035,s.arch[1][0,0]-.035),):
                    q=sh.q_at(np.array([x0,x1]),zr); bead(M,sh,'body',S.get('rubmat','trim'),[(x0,q[0]),(x1,q[1])],.034,.011)
        # handles
        zh=zb(st(B))-.135
        for x in([] if not S.get('handles',True) else [B-.13] if S['doors']==2 else [B-.13,dr-.24 if dr-.24>B+.3 else dr-.2]):
            p=sh.uq(st(x),zh); P=sh.P(p,.012)[0]; rbox(M,'body','chrome' if S['chrome_trim'] is True else 'trim',P,(.022,.135,.026),.008,1,mirror=True)
        # door mirror
        p=sh.uq(st(df+.17),zb(st(df+.17))); P=sh.P(p)[0]; y=P[1]; x=P[0]; z=P[2]+.075; m='chrome' if S['mirror']=='chrome' else ('paint' if S['mirror']=='paint' else 'trim'); big=S.get('mirsize',1.); tube(M,'body','trim',[(x-.05,y,z-.085),(x+.04,y,z-.03)],.014,6,mirror=True)
        def shape(u,v): q=v.copy(); k=1-.28*np.clip(u[:,1],-1,1).clip(0)[:,None]; q[:,[0,2]]*=k; return q
        rbox(M,'body',m,(x+.095*big,y+.01,z),(.175*big,.085,.105*big),.022,2,mirror=True,taper=shape);
        for sg,nm in((1,'mirror_r'),(-1,'mirror_l')): X=sg*(x+.095*big); w,h=.074*big,.041*big; yy=y+.01-.0435; quad(M,nm,'mirror',[(X-w,yy,z-h),(X+w,yy,z-h),(X+w,yy,z+h),(X-w,yy,z+h)],(0,-1,0)); s.at['at_'+nm]=[np.array([X,yy,z])]
    def wheels(s):
        S=s.S; t=S['tire']; tr=S['track']/2; s.wpos={}
        for i,n in enumerate(('f','r')):
            for sg,sd in((1,'r'),(-1,'l')): s.wpos['wheel_'+n+sd]=(sg*tr,s.yA[i],t['R'])
    def underside(s):
        S=s.S; M=s.M; w=S['W']/2; z=S['sill']+.03; yF,yR=s.sF-.24,s.sR+.24; a=s.R+.10; y1,y2=s.yA; xi=w-.36
        for ya,yb,x in((yF,y1+a,w*.80),(y1+a,y1-a,xi),(y1-a,y2+a,w*.94),(y2+a,y2-a,xi),(y2-a,yR,w*.80)): quad(M,'body','under',[(-x,ya,z),(x,ya,z),(x,yb,z),(-x,yb,z)],(0,0,-1))
        x=w*.42; tube(M,'body','under',[(x*.4,y1-.2,z-.02),(x*.4,y2+.6,z-.03),(x,y2+.35,z-.02),(x,yR-.03,z+.035)],.026,6); lathe(M,'body','brightwork',[(.019,0),(.026,0),(.026,.12)],(x,yR-.13,z+.035),'y',10); s.at['at_exhaust']=[np.array([x,yR-.14,z+.035])]
        for y in s.yA: tube(M,'body','under',[(-S['track']/2+.05,y,s.R),(S['track']/2-.05,y,s.R)],.035,6)
def off_loop(l,d):
    """grow (d>0) or shrink a closed 2-D loop"""
    l=np.asarray(l,float); a=np.roll(l,1,0); b=np.roll(l,-1,0); e1=nz(l-a); e2=nz(b-l); n1=np.stack([e1[:,1],-e1[:,0]],1); n2=np.stack([e2[:,1],-e2[:,0]],1); n=nz(n1+n2); c=np.maximum((n*n1).sum(1,keepdims=True),.5); r=l+n/c*d*(1 if area(l)>0 else -1); z=np.abs(l[:,0])<1e-9; r[z,0]=0.; e=(np.abs(l[:,0]-END[0])<1e-6); r[e,0]=l[e,0]; return r
END=[1e9]

def build(name,over=None):
    """returns (root object, Car)"""
    S=spec(name,over); c=Car(S); c.lower_finish(); M=c.M; tex=S.get('tex',{}); [tex.setdefault(k,TEX+'plate_%s.png'%S.get('platefmt','us')) for k in('plate',)]; [tex.setdefault('lens_'+k,TEX+'lens_%s.png'%k) for k in('head','red','amber','white','blue')]; used={p[0] for l in M.d.values() for p in l}|{'tire','rim','rimdark','chrome'}; mats={m:material(m,S.get(m) if isinstance(S.get(m),list) else S.get('colours',{}).get(m),tex.get(m)) for m in used}
    split_lr(M,'lamp_indicator'); root=bpy.data.objects.new(name,None); bpy.context.scene.collection.objects.link(root); O=M.build(mats,root)
    for sg,sd in((1,'r'),(-1,'l')):
        W=Mesh(); wheel(W,'wheel_'+sd,S['tire'],S['rim'],sg); w=W.build(mats)['wheel_'+sd]; me=w.data; bpy.data.objects.remove(w)
        for n,p in c.wpos.items():
            if n[-1]==sd: o=bpy.data.objects.new(n,me); bpy.context.scene.collection.objects.link(o); o.location=p; o.parent=root; O[n]=o
    for nm,p,R,m,ex in getattr(c,'pivots',[]):
        e=bpy.data.objects.new(nm,None); e.empty_display_size=.03; bpy.context.scene.collection.objects.link(e); e.parent=root; e.location=p; e.rotation_mode='QUATERNION'; e.rotation_quaternion=Matrix(R.tolist()).to_quaternion()
        for q in {x[0] for l in m.d.values() for x in l}: mats.setdefault(q,None); mats[q]=mats[q] or material(q)
        for k,o in m.build(mats,e).items():
            O[k]=o
            for a,b in ex.items(): o[a]=b
            if k.startswith('needle_'): o.rotation_euler=(0,-ex['a0'],0)   # at rest; glTF rotation.z = +a0
        c.tris0=getattr(c,'tris0',0)+m.tris()
    for k,l in c.at.items():
        p=np.mean(l,0);
        for q,nm in((p,k),(p*[-1,1,1],k[:-1]+'l' if re.match(r'at_(head|tail|brake|reverse|beacon|ind_f|ind_r)_?r$',k) else None)):
            if nm and nm not in O and not(nm in c.at and nm!=k): e=bpy.data.objects.new(nm,None); e.empty_display_size=.05; e.location=q; e.parent=root; bpy.context.scene.collection.objects.link(e); O[nm]=e
    EM=dict(lamp_head=[1,.86,.66],lamp_tail=[1,.03,.02],lamp_brake=[1,.03,.02],lamp_reverse=[1,.93,.8],lamp_indicator_l=[1,.42,.04],lamp_indicator_r=[1,.42,.04],lamp_beacon_l=[1,.03,.02],lamp_beacon_r=[.05,.15,1],lamp_spot=[1,.93,.8],lamp_sign=[1,.75,.3],lamp_cabin=[.94,1,.9],lamp_marker=[1,.42,.04],radio_display=[.1,1,.45])
    for k,e in EM.items():
        if k in O: O[k]['emit']=e
    root['vehicle']=json.dumps(dict(name=name,kind=S['kind'],length=round(S['L'],3),width=round(S['W'],3),height=round(S['H'],3),wheelbase=round(S['WB'],3),track=round(S['track'],3),wheel_radius=S['tire']['R'],drive='rhd' if S['rhd'] else 'lhd',cockpit=bool(S['interior']),licence='own work, no third-party content',author='cargen.py',source='cargen.py --spec '+name))
    if 'lamp_pods' in O: O['lamp_head'].parent=O['lamp_pods']; O['lamp_pods']['travel']=-.122
    c.O=O; c.root=root; c.tris=M.tris()+4*W.tris()+getattr(c,'tris0',0); return root,c
def split_lr(M,node):
    l=M.d.pop(node,None)
    for mat,V,N,T,uv in l or []:
        k=V[T].mean(1)[:,0]>0
        for sel,nm in((k,node+'_r'),(~k,node+'_l')):
            if sel.any(): u,i=np.unique(T[sel],return_inverse=True); M.add(nm,mat,V[u],N[u],i.reshape(-1,3),uv=None if uv is None else uv[u])
def export(path,root):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [root]+list(root.children_recursive): o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True,export_apply=False,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
if __name__=='__main__':
    a=sys.argv[sys.argv.index('--')+1:]; A=dict(zip([x.lstrip('-') for x in a[::2]],a[1::2])); bpy.ops.wm.read_factory_settings(use_empty=True); r,c=build(A['spec'],json.loads(A.get('set','{}'))); print('TRIS',A['spec'],c.tris); export(A['out'],r)
