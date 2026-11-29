import math
def cr(pts, closed=True):
    n=len(pts); d=f"M{pts[0][0]:.3f},{pts[0][1]:.3f}"
    rng = range(n) if closed else range(n-1)
    for i in rng:
        p0=pts[(i-1)%n] if closed or i>0 else pts[0]
        p1=pts[i]; p2=pts[(i+1)%n]
        p3=pts[(i+2)%n] if closed or i+2<n else pts[-1]
        c1=(p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6)
        c2=(p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6)
        d+=f" C{c1[0]:.3f},{c1[1]:.3f} {c2[0]:.3f},{c2[1]:.3f} {p2[0]:.3f},{p2[1]:.3f}"
    return d+(" Z" if closed else "")
cx,cy,R=12,18,9.0
def r(t): return R+0.5*math.sin(2*t+0.9)+0.45*math.sin(3*t+2.4)+0.25*math.sin(4*t+0.2)+0.15*math.sin(5*t+1.3)
blob=[(cx+r(t)*math.cos(t),cy+r(t)*math.sin(t)) for t in [2*math.pi*i/72 for i in range(72)]]
top=min(p[1] for p in blob)-1; bot=max(p[1] for p in blob)+1
seam=[(cx+0.9*math.sin((y-cy)*0.36),y) for y in [top+(bot-top)*i/24 for i in range(25)]]
seamd=cr(seam,False)
clip="M"+" L".join(f"{x:.3f},{y:.3f}" for x,y in seam)+f" L40,{bot} L40,{top} Z"
rings=[(-50,1.15),(0,1.0),(50,1.3),(130,1.2),(180,1.05),(230,1.35)]
ringsvg="".join(f'<circle cx="{cx+(5.2+0.4*((i*7)%3)/2)*math.cos(math.radians(a)):.3f}" cy="{cy+(5.2+0.4*((i*7)%3)/2)*math.sin(math.radians(a)):.3f}" r="{rr}" fill="none" stroke="#000" stroke-width="0.85"/>' for i,(a,rr) in enumerate(rings))
ringsvg+=f'<circle cx="{cx}" cy="{cy}" r="0.95" fill="none" stroke="#000" stroke-width="0.85"/>'
# sound-wave stream: leaves right side, rises to upper right as a sine
sx=cx+r(0.05)*math.cos(0.05)-0.6; sy=cy+r(0.05)*math.sin(0.05)
stream=[]
N=40
for i in range(N+1):
    u=i/N
    x=sx+u*9; y=sy-u*9+1.6*math.sin(u*2.5*2*math.pi)*(1-0.4*u)
    stream.append((x,y))
ex,ey=stream[-1]; px,py=stream[-3]
ang=math.atan2(ey-py,ex-px)
L=3.6;W=2.0
tip=(ex+L*math.cos(ang),ey+L*math.sin(ang))
b1=(ex+W*math.cos(ang+math.pi/2),ey+W*math.sin(ang+math.pi/2))
b2=(ex+W*math.cos(ang-math.pi/2),ey+W*math.sin(ang-math.pi/2))
head=f"M{tip[0]:.3f},{tip[1]:.3f} L{b1[0]:.3f},{b1[1]:.3f} L{b2[0]:.3f},{b2[1]:.3f} Z"
allp=blob+stream+[tip,b1,b2]
pad=1.1
minx=min(p[0] for p in allp)-pad;maxx=max(p[0] for p in allp)+pad;miny=min(p[1] for p in allp)-pad;maxy=max(p[1] for p in allp)+pad
sc=28.4/max(maxx-minx,maxy-miny)
tx=16-sc*(minx+maxx)/2; ty=16-sc*(miny+maxy)/2
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512">
<defs>
<linearGradient id="L" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#f472b6"/></linearGradient>
<linearGradient id="R" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
<linearGradient id="S" gradientUnits="userSpaceOnUse" x1="{sx:.2f}" y1="{sy:.2f}" x2="{tip[0]:.2f}" y2="{tip[1]:.2f}"><stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
<clipPath id="C"><path d="{clip}"/></clipPath>
<mask id="M" maskUnits="userSpaceOnUse" x="-10" y="-10" width="60" height="60"><rect x="-10" y="-10" width="60" height="60" fill="#fff"/>
<path d="{seamd}" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round"/>{ringsvg}</mask>
</defs>
<g transform="translate({tx:.3f} {ty:.3f}) scale({sc:.4f})">
<g mask="url(#M)"><path d="{cr(blob)}" fill="url(#L)"/><path d="{cr(blob)}" fill="url(#R)" clip-path="url(#C)"/></g>
<path d="{cr(stream,False)}" fill="none" stroke="url(#S)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
<path d="{head}" fill="url(#S)" stroke="url(#S)" stroke-width="1.9" stroke-linejoin="round"/>
</g></svg>'''
open('public/icon.svg','w').write(svg)
