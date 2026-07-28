"""Difference two captures over a region. The round-5 critique proved ADS was a
no-op by showing 05 and 06 were pixel-identical in the world; this is that same
test, kept so the claim can be re-falsified rather than re-argued."""
import sys
from PIL import Image, ImageChops
a = Image.open(sys.argv[1]).convert('RGB')
b = Image.open(sys.argv[2]).convert('RGB')
W, H = a.size
box = eval(sys.argv[3]) if len(sys.argv) > 3 else (0, 0, W, int(H*0.55))
ca, cb = a.crop(box), b.crop(box)
d = ImageChops.difference(ca, cb)
px = list(d.getdata()); n = len(px)
vals = sorted(max(p) for p in px)
mean = sum(vals)/n
print(f'region {box}  mean|diff| {mean:6.2f}  p50 {vals[n//2]:3d}  p99 {vals[int(n*0.99)]:3d}  max {vals[-1]:3d}')
print(f'pixels differing by >8: {sum(1 for v in vals if v > 8)/n*100:5.1f}%   >32: {sum(1 for v in vals if v > 32)/n*100:5.1f}%')
