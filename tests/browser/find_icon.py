from PIL import Image
im = Image.open('/tmp/uvdc-screen.png').convert('RGB')
cols = {}
for y in range(45, 105):
    for x in range(900, 1340):
        p = im.getpixel((x, y))
        if p[2] > 40 and p[0] < 40 and p[1] < 60:
            cols[x] = cols.get(x, 0) + 1
xs = sorted(cols)
runs = []
if xs:
    s = xs[0]; prev = xs[0]
    for x in xs[1:]:
        if x > prev + 2:
            runs.append((s, prev)); s = x
        prev = x
    runs.append((s, prev))
cand = [r for r in runs if 10 <= r[1] - r[0] <= 32]
print(cand[-1][0] + (cand[-1][1] - cand[-1][0]) // 2 if cand else -1)
