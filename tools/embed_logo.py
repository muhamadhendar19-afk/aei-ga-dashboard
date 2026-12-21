#!/usr/bin/env python3
"""Menyematkan logo resmi (assets/logo-ga.webp) ke src/Logo.html sebagai data URI.
Apps Script Web App tidak dapat menyajikan file statis, sehingga logo asli
disematkan apa adanya (tanpa diubah/dikompres ulang). Jalankan ulang bila logo diganti:
    python3 tools/embed_logo.py
"""
import base64, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(root, 'assets', 'logo-ga.webp')
dst = os.path.join(root, 'src', 'Logo.html')
data = base64.b64encode(open(src, 'rb').read()).decode('ascii')
with open(dst, 'w') as f:
    f.write('<script>\n/* Logo resmi General Affairs Amani Emas Indonesia (assets/logo-ga.webp). File ini dibuat oleh tools/embed_logo.py */\n')
    f.write("window.AEI_LOGO = 'data:image/webp;base64," + data + "';\n</script>\n")
print('Logo disematkan ke', dst, '(%d byte base64)' % len(data))
