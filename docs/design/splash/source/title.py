"""The title as calligraphy: shaped with HarfBuzz, letters and vowel marks as separate SVG paths (fonts: SIL OFL 1.1)."""
import sys, io, uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
LINES = ['الْأَرْبَعُونَ', 'النَّوَوِيَّةُ']; TEXT = ' '.join(LINES)
FONTS = {'mushaf': ('amiri-quran/files/amiri-quran-arabic-400-normal.woff2', 16), 'naskh': ('scheherazade-new/files/scheherazade-new-arabic-700-normal.woff2', 0), 'maghribi': ('ruwudu/files/ruwudu-arabic-600-normal.woff2', 0)}
MARKS = set(range(0x64B, 0x653)) | {0x670}
def make(name, file, bold):
    tt = TTFont(sys.argv[1] + '/' + file); tt.flavor = None; b = io.BytesIO(); tt.save(b)
    font = hb.Font(hb.Face(b.getvalue())); upm = font.face.upem; gs = tt.getGlyphSet(); order = tt.getGlyphOrder()
    buf = hb.Buffer(); buf.add_str(TEXT); buf.direction = 'rtl'; buf.script = 'Arab'; buf.language = 'ar'
    buf.cluster_level = hb.BufferClusterLevel.CHARACTERS; hb.shape(font, buf)
    gdef = tt['GDEF'].table.GlyphClassDef.classDefs if 'GDEF' in tt and tt['GDEF'].table.GlyphClassDef else {}
    k = 1000 / upm; x = 0; items = []; box = [9e9, 9e9, -9e9, -9e9]
    for i, p in zip(buf.glyph_infos, buf.glyph_positions):
        g = order[i.codepoint]; T = (k, 0, 0, -k, (x + p.x_offset) * k, -p.y_offset * k)
        sp = SVGPathPen(gs, lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')); gs[g].draw(TransformPen(sp, T)); bp = BoundsPen(gs); gs[g].draw(TransformPen(bp, T))
        if bp.bounds:
            ch = ord(TEXT[i.cluster]); items.append((ch in MARKS and gdef.get(g) == 3, bp.bounds, sp.getCommands(), g))
            box = [min(box[0], bp.bounds[0]), min(box[1], bp.bounds[1]), max(box[2], bp.bounds[2]), max(box[3], bp.bounds[3])]
        x += p.x_advance
    pad = 24; w, h = box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad
    ink = ' '.join(d for m, _, d, _ in items if not m); marks = sorted((it for it in items if it[0]), key=lambda it: -it[1][2])
    st = f' stroke="#fbeecb" stroke-width="{bold}" stroke-linejoin="round"' if bold else ''; sm = f' stroke="#f6c15c" stroke-width="{bold * .6:.0f}"' if bold else ''
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box[0]-pad:.0f} {box[1]-pad:.0f} {w:.0f} {h:.0f}" role="img" aria-label="الأربعون النووية"><path class="ink" fill="#fbeecb"{st} d="{ink}"/><g class="marks" fill="#f6c15c"{sm}>' + ''.join(f'<path d="{d}"/>' for _, _, d, _ in marks) + '</g></svg>\n'
    open(f'title-{name}.svg', 'w').write(svg); print(name, 'marks', len(marks), f'{w:.0f}x{h:.0f}', len(svg), 'bytes', [it[3] for it in items if not it[0]][:20])
for n, (f, b) in FONTS.items(): make(n, f, b)
