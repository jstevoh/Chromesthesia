# Chromesthesia icon: a colour disc in the OmniBrains colours with sixteen scan
# points on a formula path, and a scan line across it; the point the line is
# reading is ringed. Run from the repo root; writes public/icon.svg.
import math, sys
G='''<linearGradient id="D" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset=".35" stop-color="#f472b6"/><stop offset=".65" stop-color="#a78bfa"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
<radialGradient id="P" cx=".22" cy=".25" r=".6"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#fb7185" stop-opacity="0"/></radialGradient>
<radialGradient id="C" cx=".85" cy=".85" r=".65"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></radialGradient>
<radialGradient id="V" cx=".8" cy=".15" r=".55"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>'''
def svg(body, defs=""): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512"><defs>{G}{defs}</defs>{body}</svg>'
tile='x="2" y="2" width="28" height="28" rx="7"'
field=f'<rect {tile} fill="url(#D)"/><rect {tile} fill="url(#P)"/><rect {tile} fill="url(#V)"/><rect {tile} fill="url(#C)"/>'
def disc_dots(liney, ringed):
    out=[]
    for i in range(16):
        t=2*math.pi*i/16
        r=9.5*abs(math.cos(2*t))*0.55+4.5
        x=16+r*math.cos(t); y=16+r*math.sin(t)
        s=0.55+0.75*(0.5+0.5*math.sin(i*1.7))
        near=abs(y-liney)<1.6
        if near: s=max(s,1.25)
        out.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{s:.2f}" fill="#fff"/>')
        if near and ringed and x>16: out.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{s+1.5:.2f}" fill="none" stroke="#fff" stroke-width=".8" opacity=".75"/>')
    return "".join(out)
base='<circle cx="16" cy="16" r="14" fill="url(#D)"/><circle cx="16" cy="16" r="14" fill="url(#P)"/><circle cx="16" cy="16" r="14" fill="url(#C)"/>'
clip='<clipPath id="K"><circle cx="16" cy="16" r="14"/></clipPath>'
def line(y): return f'<g clip-path="url(#K)"><rect x="0" y="{y-0.45}" width="32" height=".9" fill="#fff" opacity=".85"/></g>'
open('public/icon.svg','w').write(svg(clip+base+line(16)+disc_dots(16,True)))
# icon-maskable-512.png (Android crops it to its own shape) is this at 448 px on a 512 px #0A0A0B square.
# The other version shown: line(12.2) + disc_dots(12.2, False), the line higher with no ring.
