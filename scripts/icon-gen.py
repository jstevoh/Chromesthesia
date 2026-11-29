# Chromesthesia icon: a disc in the OmniBrains colours, split by a soft S seam
# (rose to pink on the left, violet to cyan on the right). Run from the repo root.
import math, sys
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
cx=cy=16; R=14
seam=[(cx+1.1*math.sin((y-cy)*0.30),y) for y in [0.5+31*i/24 for i in range(25)]]
seamd=cr(seam,False)
clip="M"+" L".join(f"{x:.3f},{y:.3f}" for x,y in seam)+" L40,31.5 L40,0.5 Z"
grads='''<linearGradient id="L" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#f472b6"/></linearGradient>
<linearGradient id="R" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
<linearGradient id="D" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset=".35" stop-color="#f472b6"/><stop offset=".65" stop-color="#a78bfa"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>'''
def svg(body, defs=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512"><defs>{grads}{defs}</defs>{body}</svg>'
circle=f'<circle cx="{cx}" cy="{cy}" r="{R}"'
seammask='<mask id="M" maskUnits="userSpaceOnUse" x="-5" y="-5" width="42" height="42"><rect x="-5" y="-5" width="42" height="42" fill="#fff"/><path d="'+seamd+'" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round"/></mask>'
A=svg(f'<clipPath id="C"><path d="{clip}"/></clipPath><g mask="url(#M)">{circle} fill="url(#L)"/>{circle} fill="url(#R)" clip-path="url(#C)"/></g>', seammask)
B=svg(f'{circle} fill="url(#D)"/>')
# C: four-colour disc with soft concentric ripples cut in (a lens / scan, colour-led)
ripm='<mask id="Q" maskUnits="userSpaceOnUse" x="-5" y="-5" width="42" height="42"><rect x="-5" y="-5" width="42" height="42" fill="#fff"/>'+''.join(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="#000" stroke-width="1.1"/>' for r in (4.6,9.2))+'</mask>'
C=svg(f'<g mask="url(#Q)">{circle} fill="url(#D)"/></g>', ripm)
open('public/icon.svg','w').write(A)  # B (plain four-colour disc) and C (disc with ripples) were the alternatives shown
