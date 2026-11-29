# Chromesthesia icon: a picture becoming sound. Rows of colour pixels in the
# OmniBrains colours over bars of the same colours. A (scan line over a colour
# tile) and B (sixteen scan points on a colour disc) were the other options.
# Run from the repo root; writes public/icon.svg.
import math, sys
G='''<linearGradient id="D" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset=".35" stop-color="#f472b6"/><stop offset=".65" stop-color="#a78bfa"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
<radialGradient id="P" cx=".22" cy=".25" r=".6"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#fb7185" stop-opacity="0"/></radialGradient>
<radialGradient id="C" cx=".85" cy=".85" r=".65"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></radialGradient>
<radialGradient id="V" cx=".8" cy=".15" r=".55"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>'''
def svg(body, defs=""): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512"><defs>{G}{defs}</defs>{body}</svg>'
tile='x="2" y="2" width="28" height="28" rx="7"'
field=f'<rect {tile} fill="url(#D)"/><rect {tile} fill="url(#P)"/><rect {tile} fill="url(#V)"/><rect {tile} fill="url(#C)"/>'
# A: picture tile with a scan line; scan points of different sizes ride it, the brightest one ringed
xs=[7.5,13,19,24.5]; rs=[1.2,2.0,1.5,1.0]
A=svg(f'''<clipPath id="K"><rect {tile}/></clipPath>{field}
<g clip-path="url(#K)"><rect x="0" y="15.55" width="32" height=".9" fill="#fff" opacity=".85"/></g>
'''+"".join(f'<circle cx="{x}" cy="16" r="{r}" fill="#fff"/>' for x,r in zip(xs,rs))+'<circle cx="13" cy="16" r="3.4" fill="none" stroke="#fff" stroke-width=".8" opacity=".7"/>')
# B: colour disc, sixteen scan points on a rose curve, sizes vary
dots=[]
for i in range(16):
    t=2*math.pi*i/16
    r=9.5*abs(math.cos(2*t))*0.55+4.5
    x=16+r*math.cos(t); y=16+r*math.sin(t)
    s=0.55+0.75*(0.5+0.5*math.sin(i*1.7))
    dots.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{s:.2f}" fill="#fff"/>')
B=svg(f'<circle cx="16" cy="16" r="14" fill="url(#D)"/><circle cx="16" cy="16" r="14" fill="url(#P)"/><circle cx="16" cy="16" r="14" fill="url(#C)"/>'+"".join(dots))
# C: picture becomes sound: colour pixels on top turn into bars below
cols=['#fb7185','#f472b6','#c084fc','#a78bfa','#60a5fa','#22d3ee']
w=4.0; gap=0.6; x0=16-(6*w+5*gap)/2
heights=[5,9,12,8,11,6]
rects=[]
for i,(c,h) in enumerate(zip(cols,heights)):
    x=x0+i*(w+gap)
    rects.append(f'<rect x="{x:.2f}" y="3" width="{w}" height="{w}" rx="1" fill="{c}"/>')
    rects.append(f'<rect x="{x:.2f}" y="{3+w+1.2:.2f}" width="{w}" height="{w}" rx="1" fill="{c}" opacity=".75"/>')
    rects.append(f'<rect x="{x:.2f}" y="{29-h:.2f}" width="{w}" height="{h}" rx="{w/2}" fill="{c}"/>')
Cs=svg("".join(rects))
open('public/icon.svg','w').write(Cs)
