"""Generate our own harbour illustration. No remote images, map tiles or fonts."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
import math, random
out=Path(__file__).resolve().parents[2]/'public'
out.mkdir(exist_ok=True)
W,H=2800,1800
rng=np.random.default_rng(1708)
random.seed(263)
y,x=np.ogrid[:H,:W]
x,y=x.astype('f')/W,y.astype('f')/H
def mix(a,b,t):
    return a*(1-t[...,None])+np.asarray(b,dtype='f')*t[...,None]
def clamp(a):
    return np.minimum(1,np.maximum(0,a))
def gradient(pts):
    return np.stack([np.interp(y[:,0],[p[0] for p in pts],[p[1][i] for p in pts]) for i in range(3)],axis=1)[:,None,:].astype('f')
def field(w,h):
    a=rng.random((h,w),dtype='f')
    return np.array(Image.fromarray(a).resize((W,H),Image.Resampling.BICUBIC),dtype='f')
def skyNoise():
    m=np.zeros((H,W),dtype='f')
    for i in range(7):
        m+=(field(5*(2**i),17*(2**i))-.5)*(.61**i)
    return m
def pic(a):
    return Image.fromarray(np.uint8(np.clip(a,0,255)),'RGB')
def peak(points,noise=.013,dev=0):
    line=np.interp(x[0],[a[0] for a in points],[a[1] for a in points])
    for i in range(7):
        n=24*2**i
        line+=np.interp(x[0],np.linspace(0,1,n),rng.standard_normal(n))*(.54**i)*noise
    return ((line+dev)*H).astype(int)
def mountain(seq,col,col2,noise=.012,alpha=255):
    ridge=peak(seq,noise)
    a=np.asarray(col,dtype='f')
    b=np.asarray(col2,dtype='f')
    f=field(90,32)*.035+field(490,162)*.026
    im=mix(a,b,clamp((y-ridge[None,:]/H)*4.5+f))
    edge=np.uint8(clamp(y*H-ridge[None,:]+1)*alpha)
    sky.paste(pic(im),(0,0),Image.fromarray(edge).filter(ImageFilter.GaussianBlur(1.1)))
base=gradient([(0,(126,192,250)),(.165,(183,223,254)),(.30,(230,242,248)),(.5,(250,223,202)),(.66,(181,213,235)),(1,(57,131,190))])
glow=np.exp(-((x-.549)**2/.038+(y-.26)**2/.049))
base=mix(base,(255,242,212),glow*.97)
base=mix(base,(248,252,255),np.exp(-((x-.12)**2/.035+(y-.18)**2/.035))*.43)
cloud=skyNoise()
a=clamp((cloud-.11)*1.8)*clamp(1.7-np.abs(y-.18)*7)*.44
base=mix(base,(252,252,255),a)
base+=((cloud)*3)[:,:,None]
sunx,suny=.523,.171
r=np.sqrt(((x-sunx)*W/H)**2+(y-suny)**2)
base=mix(base,(255,253,232),.76*np.exp(-r*9))
base=mix(base,(255,255,241),clamp((.036-r)*400))
sky=pic(base)
del base,cloud,a,r,glow
mountain([(0,.246),(.07,.224),(.14,.28),(.18,.26),(.28,.316),(.36,.244),(.40,.265),(.50,.217),(.55,.291),(.6,.255),(.67,.296),(.75,.315),(.86,.254),(.94,.225),(1,.261)],(151,190,226),(251,227,220),.007,160)
mountain([(0,.176),(.03,.2),(.074,.248),(.125,.285),(.182,.30),(.22,.273),(.32,.336),(.42,.319),(.47,.343),(.57,.275),(.66,.34),(.74,.369),(.79,.32),(.88,.257),(.928,.237),(.976,.188),(1,.185)],(120,168,213),(213,227,246),.009,190)
mountain([(0,.232),(.08,.303),(.14,.313),(.20,.34),(.27,.39),(.4,.364),(.50,.40),(.605,.35),(.73,.433),(.79,.371),(.89,.315),(.945,.291),(1,.24)],(92,142,194),(200,218,242),.009,200)
# Hong Kong Island in layers of morning haze
def city(bottom,tone,maxH,step,alpha,seed):
    gen=random.Random(seed)
    layer=Image.new('RGBA',(W,H))
    d=ImageDraw.Draw(layer)
    xx=-10
    def shade(c,k,a=alpha):
        return tuple(max(0,min(255,int(v+k))) for v in c)+(a,)
    while xx<W:
        w=gen.randint(step//2,step*2)
        h=int((.15+gen.random()**1.65*.85)*maxH*(.72+.25*math.cos(xx/190)))
        y0=bottom-h
        c=shade(tone,gen.uniform(-14,18))
        lite=shade(c[:3],gen.uniform(11,45))
        d.rectangle((xx,y0,xx+w,bottom),fill=c)
        d.rectangle((xx,y0,xx+w*.29,bottom),fill=lite)
        if gen.random()>.4:
            d.rectangle((xx+w*.23,y0-h*.056,xx+w*.67,y0),fill=c)
        if gen.random()>.78:
            d.line((xx+w//2,y0-13,xx+w//2,y0),fill=c,width=2)
        if w>9:
            for yi in range(y0+6,bottom-3,gen.randint(5,10)):
                d.line((xx+w*.32,yi,xx+w-1,yi),fill=shade(c[:3],gen.uniform(-22,28)),width=2)
        xx+=w+gen.randint(1,6)
    sky.paste(layer,(0,0),layer)
city(863,(135,170,201),302,12,163,52)
def towers():
    layer=Image.new('RGBA',(W,H))
    d=ImageDraw.Draw(layer)
    def poly(v,c):
        d.polygon([(int(a*W),int((b-.019)*H))for a,b in v],fill=c)
    def line(v,c,w=2):
        d.line([(int(a*W),int((b-.019)*H))for a,b in v],fill=c,width=w)
    bot=.50
    # stepped crown
    bx=.597
    for side in [-1,1]:
        pts=[(bx,.135),(bx+side*.004,.135),(bx+side*.004,.15),(bx+side*.007,.15),(bx+side*.007,.166),(bx+side*.010,.166),(bx+side*.010,.181),(bx+side*.012,.181),(bx+side*.014,.242),(bx+side*.015,bot),(bx,bot)]
        poly(pts,(131,173,206,234) if side==1 else (182,209,225,240))
        for i in range(1,12):
            u=bx+side*i*.0011
            line([(u,.145+i*.005),(u+side*.0013,bot)],(234,240,240,148),1)
    for i in range(-3,4):line([(bx+i*.001,.126+abs(i)*.002),(bx+i*.001,.15)],(132,166,192,214),2)
    for i in range(8):line([(bx-.012,.186+i*.012),(bx+.012,.186+i*.012)],(108,154,194,130),1)
    # triangulated bank tower
    tx=.653
    line([(tx-.008,.133),(tx-.008,.205)],(123,151,181,211),3)
    line([(tx+.002,.136),(tx+.002,.194)],(123,151,181,211),2)
    poly([(tx-.013,.169),(tx+.003,.196),(tx+.003,.229),(tx+.014,.249),(tx+.014,bot),(tx-.013,bot)],(119,158,195,228))
    poly([(tx-.013,.169),(tx-.013,.252),(tx+.003,.196)],(196,216,231,255))
    for i in range(3):
        yy=.243+i*.067
        poly([(tx-.013,yy),(tx+.014,yy+.073),(tx-.013,yy+.073)],(150,190,217,244))
        line([(tx-.013,yy),(tx+.014,yy+.069)],(232,244,248,240),3)
        line([(tx+.014,yy),(tx-.013,yy+.069)],(229,240,244,230),3)
    # narrow hotel and observation deck
    tx=.708
    poly([(tx-.012,.186),(tx+.005,.201),(tx+.009,.218),(tx+.009,bot),(tx-.012,bot)],(133,174,204,240))
    poly([(tx-.012,.186),(tx-.003,.196),(tx-.003,bot),(tx-.012,bot)],(187,213,233,228))
    for i in range(15):line([(tx-.011,.218+.011*i),(tx+.009,.218+.011*i)],(208,229,240,221),2)
    poly([(.422,.219),(.430,.213),(.442,.227),(.442,bot),(.422,bot)],(169,197,219,205))
    poly([(.430,.213),(.442,.227),(.442,bot),(.430,bot)],(141,173,206,229))
    sky.paste(layer,(0,0),layer)
# Distant buildings around the Central waterfront, cut into the lit mountain ridge.
gen=random.Random(7321)
layer=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(layer)
for k in range(100):
    u=gen.uniform(.33,.8); width=gen.uniform(.003,.009)
    yy=.288-gen.uniform(.015,.106)*(.65+max(0,1-abs(.62-u)*9)*.5)
    if .475<u<.56: yy+=.05
    co=gen.choice([(164,191,212,147),(122,167,202,157),(128,171,201,165),(178,189,209,191)])
    d.rectangle((u*W,yy*H,(u+width)*W,.44*H),fill=co)
    d.rectangle((u*W,yy*H,(u+width*.27)*W,.44*H),fill=(221,228,231,151))
    if gen.random()>.5: d.rectangle(((u+.001)*W,(yy-.006)*H,(u+width*.62)*W,yy*H),fill=co)
sky.paste(layer,(0,0),layer)
towers()
city(921,(104,151,195),340,25,220,81)
city(958,(105,154,198),220,25,234,192)
mountain([(0,.29),(.05,.34),(.105,.40),(.156,.44),(.204,.481),(.24,.536),(.55,.563),(.8,.573),(.89,.473),(.95,.382),(1,.345)],(48,113,167),(128,185,218),.009,220)
# Diffused atmospheric light and reflections in the harbour.
waterline=948
arr=np.asarray(sky).astype('f')
mist=np.exp(-((x-.542)**2/.035+(y-.246)**2/.079))
arr=mix(arr,(255,230,195),mist*.42)
swell=np.zeros((H,W),dtype='f')
for n,power in [(1,.37),(2,.31),(4,.18),(8,.12)]:
    swell+=(field(35*n,240*n)-.5)*power
wgrad=gradient([(0,(216,236,246)),(.52,(187,222,243)),(.62,(141,201,230)),(.85,(91,173,219)),(1,(55,144,209))])
sunlight=np.exp(-((x-sunx)**2/.043+(y-.55)**2/.13))
water=mix(wgrad,(255,235,211),sunlight*.9)
water+=swell[...,None]*np.maximum(22,(y-.45)*119)[...,None]
water+=clamp((swell-.14)*8)[...,None]*sunlight[...,None]*63
displace=np.int32(swell*140)
ref=arr[np.clip(waterline-(np.arange(H)[:,None]-waterline)*2+displace,0,H-1),np.arange(W)]
water=mix(water,ref,clamp(.5-(y-.52)*2.5))
arr[waterline:]=water[waterline:]
arr+=rng.normal(0,1.25,(H,W,1)).astype('f')
sea=pic(arr).convert('RGBA')
# Birds and ferries are animated independently in Harbour.tsx. Do not bake them into the backdrop.
sea.convert('RGB').save(out/'harbour.webp','WEBP',quality=92,method=6)
preview_dir=out.parent.parent/'开发资料'/'缓存'
preview_dir.mkdir(parents=True,exist_ok=True)
sea.convert('RGB').resize((1400,900),Image.Resampling.LANCZOS).save(preview_dir/'画面预览.jpg',quality=94)
