#!/usr/bin/env python3
"""Signal processing for the library: find events, cut slices, make seamless loops, normalise, encode to Opus, verify the decoded file."""
import numpy as np, subprocess, os, io, sys, soundfile as sf, soxr
from scipy import signal
SR=48000; ROLL=0.1    # loops carry 100 ms of extra audio on both sides so codec edges never fall inside the loop
def db(x): return 20*np.log10(np.maximum(x,1e-9))
def load(p,maxsec=150):
    x,fs=sf.read(p,dtype="float32",always_2d=True)
    x=x[:int(fs*maxsec)]
    if x.shape[1]>1:
        a,b=x[:,0],x[:,1]; c=float((a*b).sum()/(np.sqrt((a*a).sum()*(b*b).sum())+1e-9))
        x=(a+b)/2 if c>0.5 else (a if (a*a).sum()>=(b*b).sum() else b)
    else: x=x[:,0]
    if fs!=SR: x=soxr.resample(x,fs,SR,quality="VHQ")
    return x.astype(np.float64)
def hp(x,f): return signal.sosfiltfilt(signal.butter(2,f,"hp",fs=SR,output="sos"),x) if f else x
def aweight(x):
    f1,f2,f3,f4=20.598997,107.65265,737.86223,12194.217
    z=[0,0,0,0]; p=[-2*np.pi*f4]*2+[-2*np.pi*f1]*2+[-2*np.pi*f3,-2*np.pi*f2]; k=(2*np.pi*f4)**2*10**(1.9997/20)
    zd,pd,kd=signal.bilinear_zpk(z,p,k,SR); return signal.sosfilt(signal.zpk2sos(zd,pd,kd),x)
def fast(x,win=.125):
    n=int(win*SR); y=np.concatenate([aweight(x),np.zeros(n)]); c=np.cumsum(np.concatenate([[0],y*y])); return float(np.sqrt(((c[n:]-c[:-n])/n).max()+1e-18))
def rmsA(x): return float(np.sqrt((aweight(x)**2).mean()+1e-18))
def env(x,hop=.005,win=.015):
    h=int(hop*SR); w=int(win*SR); c=np.cumsum(np.concatenate([[0],np.concatenate([np.zeros(w//2),x,np.zeros(w)])**2])); i=np.arange(0,len(x),h); return db(np.sqrt((c[i+w]-c[i])/w+1e-14)),h
def clean(x,over=3,least=.08,n=1024):
    """takes the steady noise of room and recorder away. Its print comes from the quietest eighth of the clip, so only for clips that have quiet moments"""
    f,t,S=signal.stft(x,SR,nperseg=n,noverlap=n*3//4); P=np.abs(S)**2; e=P[3:].sum(0); live=e>e.max()*1e-9; q=live&(e<=np.percentile(e[live],12)); N=P[:,q].mean(1,keepdims=True)
    k=lambda a,m,ax: np.apply_along_axis(lambda v: np.convolve(v,np.ones(m)/m,"same"),ax,a)
    g=np.sqrt(np.clip(1-over*N/np.maximum(k(k(P,5,0),3,1),1e-20),least**2,1)); return signal.istft(S*k(g,3,1),SR,nperseg=n,noverlap=n*3//4)[1][:len(x)]
def fades(x,i=.002,o=.03):
    x=x.copy(); a=min(int(i*SR),len(x)//4); b=min(int(o*SR),len(x)//2)
    if a: x[:a]*=np.linspace(0,1,a)
    if b: x[-b:]*=.5+.5*np.cos(np.linspace(0,np.pi,b))
    return x
def events(x,gap=.18,evmax=2.0,drop=26,minlen=.03,pre=.012,join=0,tail=.10,hold=10):
    """onsets by envelope rise; an event ends at the next onset or when it has fallen near the noise floor"""
    e,h=env(x); fl=np.percentile(e,15); pk=e.max(); rng=pk-fl
    thr=max(pk-drop,fl+max(7,rng*.35)); on=[]; g=int(gap*SR/h); i=1
    sm=np.convolve(e,np.ones(5)/5,"same")
    above=e>thr; i=0; n=len(e); last=-10**9
    while i<n:
        if above[i] and (i==0 or not above[i-1]) or (above[i] and i-last>g and e[i]-sm[max(0,i-8):max(1,i-2)].min()>9 and e[i]>pk-drop*.7):
            if i-last>g: on.append(i); last=i
        i+=1
    out=[]
    if join and on:                                              # a burst: shots closer together than `join` belong to one event
        grp=[[on[0],on[0]]]
        for a in on[1:]:
            if (a-grp[-1][1])*h/SR<join: grp[-1][1]=a
            else: grp.append([a,a])
        on=[g_[0] for g_ in grp]; lastin=[g_[1] for g_ in grp]
    else: lastin=on
    for k,a in enumerate(on):
        lim=on[k+1]-2 if k+1<len(on) else n
        lim=min(lim,a+int(evmax*SR/h)); quiet=fl+max(3,rng*tail); b=max(a,lastin[k])+int(minlen*SR/h); 
        while b<lim and not (e[b:min(b+hold,n)].max(initial=-200)<quiet): b+=1
        s=max(0,a*h-int(pre*SR)); t=min(len(x),b*h); 
        if t-s>minlen*SR: out.append((s,t,float(e[a:b].max()) if b>a else -200))
    return out,fl
def make_set(x,sec,nmax=10,gap=.18,evmax=2.0,drop=26,even=.6,join=0,tail=.10,hold=10):
    ev,fl=events(x,gap,evmax,drop,join=join,tail=tail,hold=hold)
    if not ev: return None,None
    # keep loud, clean events; drop outliers
    lv=np.array([v for *_,v in ev]); med=np.median(lv); ev=[q for q in ev if q[2]>med-10]
    if len(ev)>nmax: keep=sorted(sorted(range(len(ev)),key=lambda i:-min(ev[i][2],med+3)-.0*i)[:nmax]); ev=[ev[i] for i in keep]
    seg=[]; tot=0
    for s,t,v in ev:
        y=fades(x[s:t],.002,min(.35 if hold>10 else .06,(t-s)/SR*.3))
        if tot+len(y)>sec*SR and seg: break
        seg.append(y); tot+=len(y)
    f=np.array([fast(y) for y in seg]); ref=np.median(f); out=[]; sl=[]; pos=0; sp=np.zeros(int(.06*SR))
    for y,q in zip(seg,f):
        y=y*(ref/q)**even; out+=[y,sp]; sl.append([round(pos/SR,3),round(len(y)/SR,3)]); pos+=len(y)+len(sp)
    return np.concatenate(out),sl
def make_one(x,sec,pre=.012):
    e,h=env(x); fl=np.percentile(e,10); pk=e.max(); i=int(e.argmax()); thr=max(fl+6,pk-30); a=i
    while a>0 and (e[a-1]>thr or e[max(0,a-24):a].max()>thr): a-=1
    s=max(0,a*h-int(pre*SR)); t=min(len(x),s+int(sec*SR)); b=(t//h)-1
    while b>i and e[min(b,len(e)-1)]<fl+3: b-=1
    t=min(t,max((b+2)*h,s+int(.1*SR))); return fades(x[s:t],.003,min(.25,(t-s)/SR*.25))
def make_seq(x,sec,prefer=None):
    e,h=env(x,.01,.05); fl=np.percentile(e,8); pk=np.percentile(e,99.5); thr=max(fl+5,pk-32); on=np.where(e>thr)[0]
    if len(on)==0: return fades(x[:int(sec*SR)],.01,.3)
    s=max(0,on[0]*h-int(.03*SR)); t=min(len(x),on[-1]*h+int(.15*SR)); L=int(sec*SR)
    if t-s>L:   # keep the window with most activity, starting on a quiet point
        p=10**(e/10); c=np.cumsum(np.concatenate([[0],p])); W=L//h; st=np.arange(s//h,max(s//h+1,(t//h)-W)); st=st[st+W<len(c)]
        g=c[st+W]-c[st]
        if prefer and len(st): g=g*np.exp(6*(np.interp(st*h/SR,[a for a,_ in prefer],[b for _,b in prefer])-max(b for _,b in prefer)))      # stay near the part that fits the description
        pen=np.array([10**(e[i]/10) for i in st])*W*.05; s=int(st[(g-pen).argmax()])*h if len(st) else s; t=s+L
    return fades(x[s:t],.01,min(.6,(t-s)/SR*.12))
def make_loop(x,sec,xf=1.2,prefer=None):
    L=int(sec*SR); r=int(ROLL*SR); X=int(min(xf*SR,len(x)*.2))
    if len(x)<X+int(1.0*SR): X=int(len(x)*.25)
    if len(x)<L+X+int(.4*SR): L=max(int(.5*SR),len(x)-X-int(.2*SR))
    need=L+X
    # steadiest window: smallest spread of short-time band levels
    n=2048; hop=1024; F=np.abs(np.lib.stride_tricks.sliding_window_view(x,n)[::hop]*np.hanning(n)); 
    S=np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x,n)[::hop]*np.hanning(n),axis=1)); bands=[(60,250),(250,1000),(1000,4000),(4000,12000)]
    fr=np.fft.rfftfreq(n,1/SR); B=np.stack([db(np.sqrt((S[:,(fr>=a)&(fr<b)]**2).sum(1)+1e-12)) for a,b in bands],1); W=need//hop; best=0; bs=1e9
    if len(B)>W+1:
        st=range(0,len(B)-W,max(1,(len(B)-W)//200)); lev=np.array([B[i:i+W].max(1).mean() for i in st]); top=np.percentile(lev,80); ps=max(b for _,b in prefer) if prefer else 0
        for n_,i in enumerate(st):
            w=B[i:i+W]; v=.35*max(0,top-lev[n_]-2)+(10*(ps-np.interp(i*hop/SR,[a for a,_ in prefer],[b for _,b in prefer])) if prefer else 0)+w.std(0).mean()+.6*np.abs(w[:W//4].mean(0)-w[-W//4:].mean(0)).mean()+.15*(w.max(0)-np.median(w,0)).mean()
            if v<bs: bs=v; best=i
    s=min(best*hop,len(x)-need)
    # fine tune the loop length so that the overlapping parts line up (matters for hums, engines, ticks)
    a=x[s:s+X]; best_l=L; bc=-1; dsf=8; ad=signal.decimate(a,dsf,ftype="fir"); 
    rngs=int(min(.12*L,1.2*SR,max(0,s+L-SR)))
    lo=max(int(.5*SR),L-rngs); hi=min(L+rngs//3,len(x)-s-X)
    if hi-lo>dsf*4:
        z=signal.decimate(x[s+lo:s+hi+X],dsf,ftype="fir"); c=signal.fftconvolve(z,ad[::-1],"valid"); p=np.cumsum(np.concatenate([[0],z*z])); m=len(ad); en=np.sqrt((p[m:]-p[:-m])*(ad*ad).sum()+1e-12); q=c/en[:len(c)]; k=int(q.argmax()); bc=float(q[k]); l0=lo+k*dsf
        # refine at full rate
        rr=[(float((a*x[s+l:s+l+X]).sum()/np.sqrt((a*a).sum()*(x[s+l:s+l+X]**2).sum()+1e-12)),l) for l in range(max(lo,l0-dsf),min(hi,l0+dsf)+1)]
        bc,best_l=max(rr) if bc>.25 else (bc,L)
    L=best_l; t=np.linspace(0,1,X); b=x[s+L:s+L+X]
    if bc>.25: g=1/np.sqrt((1-t)**2+t**2+2*bc*t*(1-t)); y0=(a*t+b*(1-t))*g      # partly correlated: gain that keeps the power constant
    else: y0=a*np.sin(t*np.pi/2)+b*np.cos(t*np.pi/2)
    y=np.concatenate([y0,x[s+X:s+L]]); return np.concatenate([y[-r:],y,y[:r]]),L/SR,round(bc,2)
def limit(x,ceil):
    """look-ahead peak limiter, 1.5 ms / 60 ms"""
    pk=np.abs(x); n=int(.0015*SR)
    if pk.max()<=ceil: return x
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    g=np.minimum(1,ceil/np.maximum(maximum_filter1d(pk,2*n+1),1e-9)); r=np.exp(-1/(.06*SR)); o=np.empty_like(g); c=1.
    for i,v in enumerate(g): c=v if v<c else c*r+v*(1-r); o[i]=c
    return x*uniform_filter1d(o,n)*1.0
def encode(x,path,kbps):
    p=subprocess.run(["ffmpeg","-v","error","-y","-f","f32le","-ar",str(SR),"-ac","1","-i","-","-c:a","libopus","-b:a",f"{kbps}k","-vbr","on","-application","audio","-frame_duration","20","-map_metadata","-1",path],input=x.astype(np.float32).tobytes(),capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode()[:300])
def decode(path):
    p=subprocess.run(["ffmpeg","-v","error","-i",path,"-f","f32le","-ar",str(SR),"-ac","1","-"],capture_output=True); return np.frombuffer(p.stdout,np.float32).astype(np.float64)
def seam(y,ls,le):
    """how loud a click the loop point makes: spectral change across the seam relative to normal frame-to-frame change (1 = ordinary)"""
    a,b=int(round(ls*SR)),int(round(le*SR)); z=np.concatenate([y[b-4096:b],y[a:a+4096]]); n=512; w=np.hanning(n)
    def flux(v,at): A=np.abs(np.fft.rfft(v[at-n:at]*w)); B=np.abs(np.fft.rfft(v[at-n//2:at+n//2]*w)); C=np.abs(np.fft.rfft(v[at:at+n]*w)); return db(np.sqrt((np.maximum(0,B-np.maximum(A,C))**2).sum())+1e-9)
    s=flux(z,4096); r=np.random.default_rng(1); o=[flux(y[a:b],int(i)) for i in r.integers(n+1,max(n+2,b-a-n-1),200)]; return round(float(s-np.percentile(o,95)),1)
