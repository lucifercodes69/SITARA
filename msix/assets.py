# Makes the Store tile and taskbar icons from the app icon. Run: python3 msix/assets.py
from PIL import Image
from pathlib import Path
here = Path(__file__).parent
src = Image.open(here.parent / 'client/public/icon-512.png').convert('RGBA')
src = src.crop(src.getchannel('A').getbbox())

def save(name, size, fill):
    mark = src.copy()
    mark.thumbnail((round(size * fill),) * 2, Image.LANCZOS)
    out = Image.new('RGBA', (size, size))
    out.paste(mark, ((size - mark.width) // 2, (size - mark.height) // 2), mark)
    out.save(here / 'Assets' / name)

for scale in (100, 200):
    save(f'Square44x44Logo.scale-{scale}.png', 44 * scale // 100, .9)
    save(f'Square150x150Logo.scale-{scale}.png', 150 * scale // 100, .66)
    save(f'StoreLogo.scale-{scale}.png', 50 * scale // 100, .9)
# Unplated sizes keep the taskbar icon transparent.
for n in (16, 24, 32, 48, 256):
    for form in ('', '_altform-unplated', '_altform-lightunplated'):
        save(f'Square44x44Logo.targetsize-{n}{form}.png', n, 1)
