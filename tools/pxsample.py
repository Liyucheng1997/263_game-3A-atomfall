"""Sample a rectangular region of a capture. Used to check the viewmodel's
value and specular-aliasing level against the world it is held over, instead
of eyeballing a PNG."""
import sys
from PIL import Image

def stats(img, box, label):
    r = img.crop(box).convert('RGB')
    px = list(r.getdata())
    n = len(px)
    lum = [0.2126*p[0] + 0.7152*p[1] + 0.0722*p[2] for p in px]
    lum.sort()
    mean = sum(lum)/n
    # fraction of pixels near clipping = the sparkle metric
    hot = sum(1 for L in lum if L > 235) / n
    mr = sum(p[0] for p in px)/n; mg = sum(p[1] for p in px)/n; mb = sum(p[2] for p in px)/n
    print(f'{label:24s} mean L {mean:6.1f}  p50 {lum[n//2]:5.1f}  p99 {lum[int(n*0.99)]:5.1f}'
          f'  clipped {hot*100:5.2f}%  rgb {mr:5.1f}/{mg:5.1f}/{mb:5.1f}')

path = sys.argv[1]
img = Image.open(path)
W, H = img.size
regions = eval(sys.argv[2]) if len(sys.argv) > 2 else {
    'weapon (lower right)': (int(W*0.60), int(H*0.52), int(W*0.98), int(H*0.95)),
    'world (mid left)':     (int(W*0.05), int(H*0.45), int(W*0.35), int(H*0.75)),
    'sky':                  (int(W*0.30), int(H*0.05), int(W*0.60), int(H*0.20)),
    'centre (sight)':       (int(W*0.40), int(H*0.30), int(W*0.60), int(H*0.70)),
}
print(f'--- {path}  ({W}x{H}) ---')
for k, box in regions.items():
    stats(img, box, k)
