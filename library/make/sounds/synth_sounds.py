#!/usr/bin/env python3
"""synth_sounds.py masters_dir: electronic sounds of the period are simple circuits, so they are computed: exact, clean, loopable and free of any rights.
Writes masters_dir/library/<id>.opus and masters_dir/meta/built/<id>.json; pack.py takes them from there.
Frequencies: North American telephone tones (Precise Tone Plan), DTMF grid, siren sweeps 650-1500 Hz, NASA Quindar 2525/2475 Hz, temporal-three smoke alarm."""
import sys, os, json, numpy as np
R=sys.argv[1]; [os.makedirs(f"{R}/{d}",exist_ok=True) for d in("library","meta/built")]; sys.dont_write_bytecode=True; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import master as M
from scipy import signal
SR=48000; rng=np.random.default_rng(7); T=lambda s: np.arange(int(round(s*SR)))/SR; sin=lambda f,t: np.sin(2*np.pi*f*t)
def bp(x,a,b,o=2): return signal.sosfilt(signal.butter(o,[a,min(b,SR*.49)],"bp",fs=SR,output="sos"),x)
def pk(x,f,q,g):
    w=2*np.pi*f/SR; A=10**(g/40); al=np.sin(w)/(2*q); return signal.lfilter([1+al*A,-2*np.cos(w),1-al*A],[1+al/A,-2*np.cos(w),1-al/A],x)
def ring(f,n=2): return lambda x: f(np.tile(x,n))[-len(x):]          # filter a periodic signal in its steady state
def horn(x): return ring(lambda y: np.tanh(1.4*pk(pk(bp(y,420,5200),1150,1.6,6),2700,2,5)))(x)     # 100 W compression driver in a reflex horn
def sq(ph): return np.tanh(6*np.sin(ph))*.9+.12*np.sin(2*ph)             # output transformer rounds the square wave
def sweep(rate,secs,lo=650,hi=1500,up=.42):
    t=T(secs); c=(t*rate)%1; k=2.6; e=np.where(c<up,(1-np.exp(-k*c/up))/(1-np.exp(-k)),1-(1-np.exp(-k*(c-up)/(1-up)))/(1-np.exp(-k))); f=lo+(hi-lo)*e; ph=np.cumsum(f)/SR; n=round(ph[-1]); f=f*n/ph[-1]; return horn(sq(2*np.pi*np.cumsum(f)/SR))
def gate(t,on,off): return ((t%(on+off))<on).astype(float)
def soft(g,ms=2): n=int(ms*SR/1000)|1; return np.convolve(np.pad(g,(n,n),"wrap"),np.hanning(n)/np.hanning(n).sum(),"same")[n:-n]
def env(n,a=.002,r=.01): e=np.ones(n); i=int(a*SR); j=int(r*SR); e[:i]=np.linspace(0,1,i); e[-j:]=np.linspace(1,0,j); return e
def tone(f,s,h=(1,),a=.003,r=.008): t=T(s); return sum(k*sin(f*(i+1),t) for i,k in enumerate(h))*env(len(t),a,r)
def slices(parts,names,gap=.08):
    out=[]; sl=[]; p=0
    for x in parts: x=x/np.abs(x).max()*.8; out+=[x,np.zeros(int(gap*SR))]; sl.append([round(p/SR,3),round(len(x)/SR,3)]); p+=len(out[-2])+len(out[-1])
    return np.concatenate(out),dict(slices=sl,names=names)
radio=lambda x: np.tanh(2.2*bp(x,320,3000,3))
def noise(s): return rng.standard_normal(int(s*SR))
def radio_set():
    click=noise(.012)*np.exp(-T(.012)/.003); click=np.concatenate([click,noise(.05)*.05]); tail=lambda s: radio(noise(s))*env(int(s*SR),.001,.006)
    bits=rng.integers(0,2,216); f=np.repeat(np.where(bits,1200,1800),SR//1200)[:int(.18*SR)]; mdc=radio(np.sin(2*np.pi*np.cumsum(f)/SR))     # 1200 baud data burst that identifies a police radio
    beep=radio(tone(1000,.18)+.05*noise(.18)); busy=radio(np.concatenate([tone(480,.12,(1,.5)),np.zeros(SR//20)]*3)); hiss=radio(noise(.6))*env(int(.6*SR),.001,.004)*.55
    return slices([radio(click),tail(.11),tail(.34),np.concatenate([mdc,tail(.09)]),beep,np.concatenate([beep,np.zeros(int(.06*SR)),beep]),busy,hiss],["key click","squelch tail","long squelch tail","data burst","beep","double beep","channel busy","open squelch"])
S=[]
def add(id,kind,spl,desc,tags,x,ex=None): S.append((id,kind,spl,desc,tags.split(),x,ex or {}))
add("siren_wail","loop",126,"US police siren, slow wail, clean electronic original","siren police wail loop us",sweep(.2,10))
add("siren_yelp","loop",126,"US police siren, fast yelp, clean electronic original","siren police yelp loop us",sweep(3.2,5,up=.5))
t=T(4); f=np.where((t%1)<.5,500,667); add("siren_hilo_us","loop",125,"US hi-lo siren, two alternating tones","siren hilo two-tone ambulance loop",horn(sq(2*np.pi*np.cumsum(f)/SR)))
ah=lambda s: horn(sum(.6*signal.sawtooth(2*np.pi*q*T(s)) for q in(312,396)))*env(int(s*SR),.012,.05); add("siren_airhorn","set",127,"Electronic air horn of a police car or fire engine, short and long","siren airhorn police fire horn",*slices([ah(.35),ah(.9),ah(2.2)],["short","medium","long"]))
add("radio_signals","set",72,"Two-way radio: key click, squelch tails, data burst, beeps, busy tone","radio police squelch beep walkie",*radio_set())
add("space_beeps","set",60,"Spaceflight radio beeps that open and close each transmission (2525 and 2475 Hz)","radio space nasa beep quindar",*slices([tone(2525,.25),tone(2475,.25)],["open","close"]))
t=T(2); add("phone_dialtone","loop",62,"US telephone dial tone in the handset","telephone tone dial loop",bp(np.tile(sin(350,t)+sin(440,t),2),250,3400)[-len(t):])
t=T(2); add("phone_busy","loop",62,"US telephone busy signal","telephone tone busy loop",(sin(480,t)+sin(620,t))*soft(gate(t,.5,.5)))
t=T(6); add("phone_ringback","loop",60,"Ringing heard by the caller","telephone tone ring loop",(sin(440,t)+sin(480,t))*soft(gate(t,2,4)))
row=[697,770,852,941]; col=[1209,1336,1477]; keys="123456789*0#"; add("phone_keys","set",60,"Telephone push-button tones, one per key","telephone dial touchtone dtmf",*slices([(sin(row[i//3],T(.16))+1.25*sin(col[i%3],T(.16)))*env(int(.16*SR)) for i in range(12)],list(keys)))
x=noise(6); dm=ring(lambda y: signal.lfilter([1-np.exp(-1/(75e-6*SR))],[1,-np.exp(-1/(75e-6*SR))],y)); add("tv_static","loop",58,"Television sound with no station, hiss","tv television static noise loop",bp(np.tile(dm(x),2),90,14500)[-len(x):])
t=T(1); add("tv_tone","loop",60,"1 kHz line-up tone that goes with colour bars","tv tone bars test loop",sin(1000,t))
t=T(1); add("crt_whine","loop",38,"15.7 kHz whine of a tube television","tv crt whine loop",sin(15734,t)+.02*np.tile(sin(60,t),1))
t=T(4); add("smoke_alarm","loop",96,"Smoke alarm, three beeps and a pause","alarm smoke beep fire loop",(sin(3150,t)+.25*sin(6300,t)+.18*sin(9450,t))*soft(gate(t,.5,.5)*(t<2.75),1))
t=T(1); add("alarm_beep","loop",70,"Digital alarm clock of the 1980s, four quick beeps","alarm clock beep digital loop",np.tanh(3*sin(2048,t))*soft(gate(t,.0625,.0625)*(t<.5),1))
t=T(2); add("stall_horn","loop",86,"Stall warning horn of a light aircraft","aircraft cockpit warning horn stall loop",ring(lambda y: pk(pk(y,980,4,8),2100,3,6))(np.tanh(2*(signal.sawtooth(2*np.pi*470*t)+.3*sin(235,t)))))
ch=lambda f,s,d: sum(k*sin(f*m,T(s)) for m,k in((1,1),(2,.4),(3,.2)))*np.exp(-T(s)/d); rep=lambda x,n,g: np.concatenate([np.concatenate([x,np.zeros(int(g*SR))]) for _ in range(n)])
add("cockpit_alerts","set",74,"Cockpit warnings: altitude chime, gear horn, master warning, autopilot off, radar lock","aircraft cockpit warning alarm beep",*slices([ch(880,1.1,.35),rep(tone(256,.28,(1,.6,.5,.4,.3)),4,.2),rep(tone(2900,.09,(1,.3)),6,.05),np.concatenate([tone(f,.11,(1,.4,.2)) for f in(784,659,523)]*2),rep(tone(1450,.045,(1,.5)),14,.028)],["altitude chime","gear horn","master warning","autopilot off","radar lock"]))
t=T(4); add("monitor_beep","loop",62,"Hospital heart monitor at 75 beats per minute","hospital monitor beep loop",(sin(960,t)+.15*sin(1920,t))*soft(gate(t,.09,.71),2))
def quack(s,f0=236,drop=.13,wide=1.):    # a brass reed under a rubber ball: its edge beats like a duck's voice, and the bell opens and shuts like a beak
    t=T(s); u=t/s; wob=signal.lfilter([.004],[1,-.996],noise(s)); f=f0*(1+.09*np.exp(-t/.012)-drop*u**1.6)*(1+1.6*wob); ph=np.cumsum(f)/SR; x=np.tanh(7*(np.sin(2*np.pi*ph)-.62))+.2*np.sin(2*np.pi*ph)+.05*noise(s)*(np.sin(2*np.pi*ph)>.3); beak=np.sin(np.pi*np.minimum(1,.16+u*.95))**.8*wide; out=np.zeros(len(t))
    for lo,hi,q,g in((620,1250,5,1.),(1750,2550,7,.75),(3300,3700,6,.28)):
        l=b=0.
        for i in range(len(t)): w=2*np.sin(np.pi*(lo+(hi-lo)*beak[i])/SR); l+=w*b; h=x[i]-l-b/q; b+=w*h; out[i]+=g*b/q*2
    out=bp(out,560,7000); return np.tanh(1.6*out/np.abs(out).max())*env(len(t),.006,.045)*(1-.35*u)     # so small a bell has no deep notes
add("duck_horn","loop",90,"Rubber-ball horn of a cart that quacks like a polite duck, twice at a touch, on and on while it is held","horn honk duck quack toy cart golf loop",np.concatenate([quack(.165),np.zeros(int(.05*SR)),.92*quack(.2,226,.16,.92),np.zeros(int(.325*SR))]))
def bell_buoy(s=34.,f=392.,hits=23):    # a bronze bell on a buoy: four clappers hang round it and strike as the sea pleases, soft and hard, twice in a row and then not at all
    r=np.random.default_rng(4); out=np.zeros(int(s*SR)); at=0.; t=T(5.); parts=[(.5,.5,3.4),(1.,1.,2.4),(1.19,.8,2.),(1.5,.35,1.5),(2.,.9,1.3),(2.52,.35,.8),(3.01,.4,.6),(4.16,.25,.35),(5.43,.18,.22)]
    for _ in range(hits):
        at+=float(r.choice([.55,.9,1.4,2.3],p=[.3,.3,.25,.15]))*float(r.uniform(.85,1.2)); hard=float(r.uniform(.25,1.)); x=sum(a*hard**(.4*i)*np.exp(-t/d*2.2)*(sin(f*k,t+r.uniform(0,1))+.6*sin(f*k*1.0035,t+r.uniform(0,1))) for i,(k,a,d) in enumerate(parts))*hard; x[:96]*=np.linspace(0,1,96); i=(int(at*SR)+np.arange(len(x)))%len(out); np.add.at(out,i,x)
    return out
add("bell_buoy","loop",96,"Bell of a buoy that the waves ring, irregular, now hard, now soft","sea harbour navigation fog bell buoy clapper loop",bell_buoy())
if __name__=="__main__":
    for id,kind,spl,desc,tags,x,ex in S:
        loop=kind=="loop"; x=x-x.mean(); L=len(x)
        if loop: r=int(M.ROLL*SR); x=np.concatenate([x[-r:],x,x[:r]]); ex=dict(loopStart=M.ROLL,loopEnd=round(M.ROLL+L/SR,5))
        lv=M.rmsA(x) if loop else M.fast(x); g=10**((-23 if loop else -16)/20)/lv; g=min(g,10**(-1.5/20)/np.abs(x).max()); x=x*g; out=f"{R}/library/{id}.opus"; M.encode(x,out,64 if L<6*SR else 48); z=M.decode(out); lv=M.rmsA(z) if loop else M.fast(z)
        d=dict(id=id,file=f"library/{id}.opus",description=desc,kind=kind,loop=loop,seconds=round(L/SR if loop else len(z)/SR,2),**ex,spl=spl,pa=float(f"{2e-5*10**(spl/20)/lv:.4g}"),level=round(20*np.log10(lv),1),peak=round(float(M.db(np.abs(z).max())),1),bytes=os.path.getsize(out),licence="CC0-1.0",licence_url="https://creativecommons.org/publicdomain/zero/1.0/",author="computed for this project",source="scripts/synth_sounds.py",original="synthesised",tags=sorted(set(tags)))
        if loop: d["_seam"]=M.seam(z,ex["loopStart"],ex["loopEnd"])
        d["_n"]=len(ex.get("slices",[1])); d["_clap"]=desc.lower(); d["_raw"]=""; json.dump(d,open(f"{R}/meta/built/{id}.json","w")); print(id,d["seconds"],d["level"],d["peak"],d.get("_seam",""))
