"""Streams a remote tar.gz once, notes every name, and keeps only the files that match: tar_pick.py <url> <out dir> <names.txt> <regex>"""
import sys, re, os, tarfile, urllib.request
url, out, names, rx = sys.argv[1:5]; rx = re.compile(rx); os.makedirs(out, exist_ok=True); r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'gecam-library/1.0'}), timeout=120); n = k = 0; b = 0
with tarfile.open(fileobj=r, mode='r|gz', bufsize=1 << 20) as t, open(names, 'w') as log:
    for m in t:
        if not m.isfile(): continue
        n += 1; log.write(f'{m.size}\t{m.name}\n')
        if n % 2000 == 0: log.flush(); print(n, 'seen', k, 'kept', round(b / 1e6), 'MB', flush=True)
        if rx.search(m.name) and '..' not in m.name:
            f = os.path.join(out, m.name.lstrip('/')); os.makedirs(os.path.dirname(f), exist_ok=True); d = t.extractfile(m).read(); open(f, 'wb').write(d); k += 1; b += len(d)
print('done', n, 'files,', k, 'kept', round(b / 1e6), 'MB')
