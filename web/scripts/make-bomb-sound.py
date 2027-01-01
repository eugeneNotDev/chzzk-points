# 폭탄 돌리기 소리 전부를 만듦 — 배경음악 조각(가단조 132BPM)과 효과음. 직접 만든 음이라 저작권 걱정 없음.
# 실행: python scripts/make-bomb-sound.py <mp3를 둘 폴더>   (numpy, ffmpeg 필요)
import os, subprocess, sys, wave
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
import numpy as np
R=44100;BPM=132;B=60/BPM;S=B/4;rng=np.random.default_rng(11)
t=lambda s:np.arange(int(s*R))/R
def nz(n,lo,hi):
    x=np.fft.rfft(rng.standard_normal(n));f=np.fft.rfftfreq(n,1/R);x*=1/(1+(lo/np.maximum(f,1))**4)/(1+(f/hi)**4);y=np.fft.irfft(x,n);return y/np.abs(y).max()
hz=lambda m:440*2**((m-69)/12)
def tone(m,d,odd=False,br=9,dec=7,n=14,att=.003,det=0,rel=.02):
    q=t(d+rel);f=hz(m);y=np.zeros(len(q))
    for dt in ((-det,det) if det else (0,)):
        for k in range(1,n+1):
            if odd and k%2==0: continue
            if f*k>15000: break
            y+=np.sin(6.2832*f*(1+dt)*k*q+k*.7)/k*np.exp(-q*(dec+br*(k-1)*.55))
    e=np.minimum(1,q/att)*np.minimum(1,np.maximum(0,(d+rel-q)/rel));return y*e/(2 if det else 1)
def kick():
    q=t(.30);f=118*np.exp(-q*34)+47;return np.tanh(1.6*np.sin(6.2832*np.cumsum(f)/R)*np.exp(-q*11))+.25*nz(len(q),1500,6000)*np.exp(-q*300)
def snare(): q=t(.22);return .75*nz(len(q),900,8500)*np.exp(-q*21)+.5*np.sin(6.2832*195*q)*np.exp(-q*28)
def clap():
    q=t(.24);n=nz(len(q),900,5200);e=sum(np.where(q>=o,np.exp(-(q-o)*(150 if i<2 else 20)),0) for i,o in enumerate((0,.011,.023)));return n*e*.6
def hat(d=60): q=t(.09);return nz(len(q),7000,15000)*np.exp(-q*d)
def crash(): q=t(1.7);return nz(len(q),3500,14000)*np.exp(-q*2.9)
K,SN,CL,H,HO,CR=kick(),snare(),clap(),hat(70),hat(26),crash()
class Mix:
    def __init__(s,T): s.n=int(T*R)+R*2;s.b={k:np.zeros((s.n,2)) for k in('dr','ba','me')}
    def add(s,bus,x,at,v,pan=0):
        i=int(at*R)
        if i<0: x=x[-i:];i=0
        m=min(len(x),s.n-i)
        if m>0: s.b[bus][i:i+m,0]+=x[:m]*v*min(1,1-pan);s.b[bus][i:i+m,1]+=x[:m]*v*min(1,1+pan)
ROOT=[45,45,41,40]           # 라 라 파 미
CH=[[57,60,64],[57,60,64],[57,60,65],[56,59,64]]
BASS=[0,None,12,0,None,0,12,None,0,None,12,0,None,7,12,11]
# 살금살금 걷는 느낌의 가락(4마디)
LEAD=[[(0,76),(3,75),(4,76),(7,72),(10,69),(12,71),(14,72)],[(0,76),(3,75),(4,76),(7,79),(10,76),(14,74)],[(0,77),(3,76),(4,77),(7,72),(10,69),(12,72),(14,77)],[(0,76),(3,75),(4,74),(7,71),(10,68),(12,71),(14,76)]]
_c={}
def C(key,f):
    if key not in _c:_c[key]=f()
    return _c[key]
def play(M,t0,t1,lev,v=1):
    bar=0;x=t0
    while x<t1-.01:
        r=ROOT[bar%4];c=CH[bar%4]
        for i in range(16):
            at=x+i*S
            if at>=t1-.01: break
            u=lev(at)
            if i%4==0: M.add('dr',K,at,.62*v)
            if i in(4,12): M.add('dr',CL,at,.36*v)
            if i%4==2: M.add('dr',HO,at,.24*v,.15)
            M.add('dr',H,at,(.10+.16*u)*v*(1 if i%2==0 else .8),-.2)
            if u>.55 and i%8==7: M.add('dr',SN,at,.20*v)
            if BASS[i] is not None: M.add('ba',C(('b',r+BASS[i]-12),lambda:tone(r+BASS[i]-12,S*1.5,br=7,dec=5,n=12)),at,.40*v)
            a=c[[0,1,2,1][i%4]]+(12 if i%8>=4 else 0)
            if i%2==0 or u>.45: M.add('me',C(('a',a),lambda:tone(a+12,S*1.2,odd=True,br=12,dec=14,n=9)),at,(.055+.045*u)*v,.45 if i%4<2 else -.45)
            if i in(2,6,10,14): 
                for m in c: M.add('me',C(('s',m),lambda:tone(m,S*.9,br=10,dec=16,n=12,det=.004)),at,.055*v,-.15)
        for i,m in LEAD[bar%4]:
            at=x+i*S
            if at<t1-.01: M.add('me',C(('l',m),lambda:tone(m,S*2.1,odd=True,br=8,dec=7,n=11,det=.003)),at,(.125 if bar%8<8 else 0)*v,.08)
            if at<t1-.01 and lev(at)>.7: M.add('me',C(('l',m+12),lambda:tone(m+12,S*1.5,odd=True,br=10,dec=10,n=7)),at,.045*v,-.3)
        x+=16*S;bar+=1
def ready(M,t0,t1,v=1,pick=True):
    x=t0;bar=0
    while x<t1-.01:
        r=ROOT[bar%4];c=CH[bar%4]
        for i in range(16):
            at=x+i*S
            if at>=t1-.01: break
            if i in(0,6,8,14): M.add('dr',K,at,.46*v)
            if i in(4,12): M.add('dr',CL,at,.30*v)
            if i%2==0: M.add('dr',H,at,.17*v,-.2)
            if i in(0,3,6,8,11,14): M.add('ba',C(('b',r-12+(12 if i in(3,11) else 0)),lambda:tone(r-12+(12 if i in(3,11) else 0),S*1.5,br=7,dec=5,n=12)),at,.34*v)
            if i in(2,5,10,13):
                for m in c: M.add('me',C(('p',m+12),lambda:tone(m+12,S*.9,br=12,dec=17,n=9,odd=True)),at,.07*v,.2)
        x+=16*S;bar+=1
def draw(M,t0,t1,locks,v=1):
    # 낮은 반복음이 한 칸씩 올라가고 점점 커짐 — 결과가 나오면 멈추고 낮은 소리만
    L=locks[-1]-t0;x=t0;k=0
    while x<locks[-1]-.02:
        u=(x-t0)/L;m=[45,45,46,45,45,48,46,45][k%8]
        M.add('ba',C(('d',m),lambda:tone(m,S*1.3,br=9,dec=9,n=12)),x,(.16+.20*u)*v)
        if k%4==0: M.add('me',C(('dh',69+int(u*4)),lambda:tone(69+int(u*4),B*1.6,odd=True,br=10,dec=4,n=7,det=.004)),x,(.03+.05*u)*v,.3 if k%8 else -.3)
        M.add('dr',H,x,(.02+.07*u)*v,.2)
        x+=S*(2 if u<.3 else 1);k+=1
    n=t(max(.3,t1-locks[-1]-.15));pad=sum(np.sin(6.2832*hz(m)*n*(1+d))*.5 for m in(45,52,57,58) for d in(-.0015,.0015))
    e=np.minimum(1,n/.25)*np.minimum(1,(n[-1]-n+1e-6)/.5);M.add('me',pad*e,locks[-1]+.02,.045*v)
    # 떨어지기 직전 북 연타
    x=t1-4*S
    for i in range(8): M.add('dr',SN,x+i*S/2,(.06+.035*i)*v)
def finish(M,T,ducks=()):
    n=M.n;d=np.ones(n)
    # 큰북 자리에서 다른 악기가 살짝 눌림
    dr=np.abs(M.b['dr']).max(1);w=int(.004*R);env=np.zeros(n);pk=np.where(dr>.33)[0]
    last=-R
    for p in pk:
        if p-last>.18*R: m=min(int(.2*R),n-p);env[p:p+m]=np.maximum(env[p:p+m],np.exp(-np.arange(m)/R*17));last=p
    sc=(1-.45*env)[:,None]
    ir=rng.standard_normal((int(.9*R),2))*np.exp(-np.arange(int(.9*R))/R*6.5)[:,None];ir/=np.sqrt((ir**2).sum(0))
    me=M.b['me'];N=n+len(ir);wet=np.stack([np.fft.irfft(np.fft.rfft(me[:,c],N)*np.fft.rfft(ir[:,c],N),N)[:n] for c in(0,1)],1)
    # 저음은 깎고 가락과 고음을 앞으로
    def hp(x,f0,gl):
        X=np.fft.rfft(x,axis=0);f=np.fft.rfftfreq(len(x),1/R);return np.fft.irfft(X*(gl+(1-gl)/(1+(f0/np.maximum(f,1))**2))[:,None],len(x),axis=0)
    o=hp(M.b['dr'],170,.55)*1.15+hp(M.b['ba'],150,.35)*.62*sc+(hp(me,160,.3)*3.0+.45*wet)*sc
    g=np.ones(n)
    for at,deep,ln in ducks:
        i=int(at*R);m=min(int(ln*R),n-i);g[i:i+m]=np.minimum(g[i:i+m],1-deep*(1-np.linspace(0,1,m)**2))
    o=o[:int(T*R)]*g[:int(T*R),None];return np.tanh(o*1.1)/1.1

def tick(u):
    q=t(.07);f=820*(1+.7*u);return (np.sin(6.283*f*q)+.45*np.sin(6.283*f*2.76*q))*np.exp(-q*75)*np.minimum(1,q/.0008)+.25*nz(len(q),2500,8000)*np.exp(-q*260)
def boom():
    q=t(1.6);f=115*np.exp(-q*7)+36;s=np.sin(6.283*np.cumsum(f)/R)*np.exp(-q*3.4)
    return np.tanh(1.7*(s*1.1+.95*nz(len(q),50,1500)*np.exp(-q*5)+.35*nz(len(q),1200,7000)*np.exp(-q*17)))
def pop():
    q=t(.16);f=260+620*np.minimum(1,q/.07);return np.sin(6.283*np.cumsum(f)/R)*np.exp(-q*22)*np.minimum(1,q/.002)+.3*nz(len(q),900,5000)*np.exp(-q*60)
def wh(a,b,s):
    q=t(s);x=nz(len(q),a,b);return x*np.sin(np.pi*q/s)**1.6
def note(f,s,d=6):
    q=t(s);return sum(np.sin(6.283*f*k*q)/k**1.7 for k in(1,2,3,4))*np.exp(-q*d)*np.minimum(1,q/.004)

def save(name, x, br="96k"):
    x = np.asarray(x)
    if x.ndim == 1: x = np.stack([x, x], 1)
    f = wave.open("/tmp/_b.wav", "wb"); f.setnchannels(2); f.setsampwidth(2); f.setframerate(R)
    f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()); f.close()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/_b.wav", "-b:a", br, f"{OUT}/{name}.mp3"], check=True)
# 반복 조각: 두 바퀴 돌리고 두 번째 바퀴를 잘라서(앞 바퀴의 울림이 이어짐) 앞에 0.25초·뒤에 0.25초를 덧붙임 — 그 안쪽만 반복하면 틈이 없음
PAD = .25
LAP = 32 * 4 * S  # 8마디
def loop(name, fn, g=.62):
    M = Mix(LAP * 3); fn(M, 0, LAP * 3); o = finish(M, LAP * 3)
    i, j = int((LAP - PAD) * R), int((LAP * 2 + PAD) * R)
    save(name, o[i:j] * g)
loop("bgm-ready", lambda M, a, b: ready(M, a, b))
loop("bgm-play", lambda M, a, b: play(M, a, b, lambda x: .15))
loop("bgm-rush", lambda M, a, b: play(M, a, b, lambda x: 1))
# 뽑는 동안 — game-server/src/bomb/rules.ts drawPlan의 시간과 같아야 함(s → l → go)
for name, st, lk, go in (("draw-a1", 3.9, [7.2], 9.5), ("draw-a2", 3.9, [7.2, 8.4], 10.7), ("draw-b1", 2.2, [4.3], 6.6), ("draw-b2", 2.2, [4.3, 5.3], 7.6)):
    T = go - st; M = Mix(T + 1); draw(M, 0, T, [x - st for x in lk]); o = finish(M, T + .6) * .62
    m = int(.5 * R); o[-m:] *= np.linspace(1, 0, m)[:, None]
    # 심장 소리와 점점 커지는 낮은 울림
    def put(x, at, v):
        i = int(at * R); n = min(len(x), len(o) - i)
        if n > 0: o[i:i + n] += (x[:n] * v)[:, None]
    L = lk[-1] - st; h = .3
    while h < L + 1.7:
        for d, v in ((0, .36), (.17, .24)): q = t(.22); put(np.sin(6.283 * np.cumsum(62 * np.exp(-q * 5) + 34) / R) * np.exp(-q * 15) * np.minimum(1, q / .006), h + d, v)
        h += max(.42, .92 - .5 * h / L)
    q = t(L); put((np.sin(6.283 * 55 * q) + .5 * np.sin(6.283 * 82.5 * q) + .3 * nz(len(q), 100, 500)) * (q / L) ** 1.5 * np.minimum(1, (L - q) / .15), 0, .11)
    save("bgm-" + name, np.tanh(o * 1.05))
# 효과음
def mixfx(s, *xs):
    o = np.zeros(int(s * R))
    for x, at, v in xs:
        i = int(at * R); n = min(len(x), len(o) - i)
        if n > 0: o[i:i + n] += x[:n] * v
    return np.tanh(o)
def sweep(f0, f1, s, d): q = t(s); return np.sin(6.283 * np.cumsum(f0 + (f1 - f0) * q / s) / R) * np.exp(-q * d) * np.minimum(1, q / .003)
save("tick", mixfx(.1, (tick(0), 0, .7)), "64k")
save("pass", mixfx(.34, (wh(600, 4000, .2), 0, .28), (pop(), .04, .8)), "64k")
save("get", mixfx(.8, (wh(300, 2500, .44), 0, .4), (pop(), .44, .85), (boom()[:int(R * .3)] * np.linspace(1, 0, int(R * .3)), .44, .3)), "64k")
q = t(.9)
save("boom", mixfx(1.7, (boom(), 0, .85), (np.sin(6.283 * np.cumsum(1500 * np.exp(-q * 1.1) + 300) / R) * np.sin(np.pi * q / .9), .12, .07)))
save("dash", mixfx(.3, (wh(500, 3200, .26), 0, .55)), "64k")
q = t(.5); save("slip", mixfx(.6, (np.sin(6.283 * np.cumsum(420 + 700 * np.sin(q * 7) * np.exp(-q * 2)) / R) * np.exp(-q * 6), 0, .5), (wh(900, 5000, .25), 0, .4)), "64k")
save("roll", mixfx(.09, (tick(.2), 0, .6)), "64k")
save("lock", mixfx(1.3, *[(note(f, 1.1, 4), 0, .26) for f in (440, 554, 659)], (sweep(120, 42, .5, 7), 0, .7)), "64k")
save("count", mixfx(.6, (boom()[:int(R * .5)] * np.linspace(1, 0, int(R * .5)) ** 2, 0, .5)), "64k")
save("alarm", mixfx(1.3, *[(note(440 if i < 4 else 587, .12, 22), i * .167 if i < 4 else .67 + (i - 4) * .1, .4) for i in range(10)]), "64k")
save("fall", mixfx(.9, *[(np.sin(6.283 * 70 * t(.2)) * np.exp(-t(.2) * 20) + .4 * nz(len(t(.2)), 200, 1800) * np.exp(-t(.2) * 30), i * .06, .5) for i in range(9)]), "64k")
save("win", mixfx(2.6, *[(note(f, .9, 4), i * .11, .34) for i, f in enumerate((523, 659, 784, 1047))], *[(note(f, 1.9, 2.2), .46, .2) for f in (523, 659, 784, 1047)]))
save("peel", mixfx(.5, (sweep(520, 1150, .22, 9), 0, .4), (wh(700, 3000, .4), 0, .22)), "64k")
# 대기실 — 게임과 같은 가락을 느긋하게 푼 곡(24마디 43.6초: 살금살금 → 밝게 펴짐 → 북 빠지고 숨 고르기). 오래 들어도 덜 질리게 마디마다 조금씩 다름
LCH = {"Am": (45, [57, 60, 64]), "F": (41, [57, 60, 65]), "E": (40, [56, 59, 64]), "G": (43, [55, 59, 62]), "C": (48, [55, 60, 64]), "Dm": (38, [57, 62, 65])}
LPROG = "Am Am F E Am Am F E | F G C Am F G E E | Am G F E Dm Am E E".replace("| ", "").split()
# (칸, 음) — 한 마디 16칸
LMEL = [
    [(0, 76), (3, 75), (4, 76), (10, 72)], [(2, 69), (4, 71), (6, 72), (12, 76)], [(0, 77), (3, 76), (4, 77), (10, 72)], [(2, 71), (4, 74), (6, 71), (10, 68)],
    [(0, 76), (3, 75), (4, 76), (10, 79)], [(0, 81), (4, 79), (6, 76), (12, 72)], [(0, 77), (3, 76), (4, 74), (8, 72), (12, 69)], [(0, 71), (4, 68), (8, 71), (10, 74), (12, 76)],
    [(0, 81), (6, 79), (8, 77), (12, 76)], [(0, 79), (6, 77), (8, 74), (12, 71)], [(0, 76), (4, 79), (6, 84), (12, 79)], [(0, 76), (6, 72), (8, 69)],
    [(0, 81), (6, 79), (8, 77), (12, 81)], [(0, 83), (6, 81), (8, 79), (12, 74)], [(0, 76), (3, 75), (4, 76), (8, 80), (12, 83)], [(0, 88), (6, 83), (10, 80)],
    [(4, 72), (8, 76)], [(4, 71), (8, 74)], [(4, 69), (8, 72), (14, 76)], [(0, 74), (6, 71), (8, 68)],
    [(4, 74), (6, 77), (8, 81)], [(0, 79), (3, 78), (4, 79), (8, 76)], [(0, 71), (3, 70), (4, 71), (8, 74), (12, 76)], [(0, 80), (2, 76), (4, 74), (6, 71), (8, 68), (12, 71), (14, 74)],
]
LOBBY = 24 * 16 * S
def bell(m, d):
    q = t(d); f = hz(m)
    return (np.sin(6.2832 * f * q) * np.exp(-q * 5) + .32 * np.sin(6.2832 * f * 4 * q) * np.exp(-q * 16) + .12 * np.sin(6.2832 * f * 9.2 * q) * np.exp(-q * 40)) * np.minimum(1, q / .002)
def lobby(M, t0, v=1):
    for bar in range(24):
        x = t0 + bar * 16 * S; sec = bar // 8; r, c = LCH[LPROG[bar]]; still = sec == 2 and bar % 8 < 4
        for i in range(16):
            at = x + i * S + (S * .16 if i % 2 else 0)  # 살짝 흔들리는 박
            if not still:
                if i in ((0, 10) if bar % 2 else (0, 7, 10)): M.add('dr', K, at, .42 * v)
                if i == 8 or (sec == 1 and i in (4, 12)): M.add('dr', CL, at, (.26 if i == 8 else .16) * v)
            if i % 2 == 0: M.add('dr', H, at, (.13 if i % 4 else .07) * v, -.25)
            if i == 14 and bar % 2: M.add('dr', HO, at, .12 * v, .2)
            if bar % 8 == 7 and i >= 12: M.add('dr', SN, at, (.06 + .03 * (i - 12)) * v)
            n = {0: 0, 3: 12, 6: 7, 8: 0, 11: 12, 14: 7}.get(i) if not still else {0: 0, 8: 7}.get(i)
            if n is not None: M.add('ba', C(('lb', r - 12 + n, still), lambda: tone(r - 12 + n, S * (5 if still else 1.7), br=6, dec=2.5 if still else 5, n=10)), at, .44 * v)
            if i in ((4, 12) if sec != 1 else (2, 6, 10, 14)):
                for k, m in enumerate(c): M.add('me', C(('lp', m), lambda: tone(m + 12, S * 1.1, br=11, dec=13, n=9, det=.003)), at, .05 * v, (-.35, 0, .35)[k])
            if sec: M.add('me', C(('la', c[(i * 2 + bar) % 3]), lambda: tone(c[(i * 2 + bar) % 3] + 24, S, odd=True, br=14, dec=18, n=5)), at, (.022 if i % 4 else .034) * v, .5 if i % 2 else -.5)
        if still or sec == 1:
            pad = C(('pd', LPROG[bar]), lambda: sum(tone(m, 16 * S, br=1.2, dec=.35, n=5, det=.004, att=.35, rel=.4) for m in c))
            M.add('me', pad, x, (.035 if still else .018) * v)
        for i, m in LMEL[bar]:
            at = x + i * S + (S * .16 if i % 2 else 0)
            M.add('me', C(('lm', m), lambda: bell(m, .9)), at, .115 * v, .06)
            if sec == 1: M.add('me', C(('lh', m), lambda: tone(m - 12, S * 2.2, odd=True, br=9, dec=6, n=8, det=.003)), at, .05 * v, -.12)
            if still: M.add('me', C(('lm', m), lambda: bell(m, .9)), at + 3 * S, .05 * v, -.45)  # 메아리
M = Mix(LOBBY * 3)
for k in range(3): lobby(M, k * LOBBY)
o = finish(M, LOBBY * 3); save("bgm-lobby", o[int((LOBBY - PAD) * R):int((LOBBY * 2 + PAD) * R)] * .62)
print("한 바퀴", LAP, "앞 여유", PAD)
