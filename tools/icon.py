"""Cuts Vial's icons from the renders of tools/vial.py: python tools/icon.py"""
import os
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont
S = 1024
WHITE = (255, 255, 255, 255)
SCENE, CUTOUT, LENS = (Image.open(f"assets/render/{n}.png").convert("RGBA") for n in ("scene", "cutout", "lens"))

def rounded(im, radius=0.2):
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), int(S * radius), fill=255)
    im = im.resize((S, S), Image.LANCZOS)
    im.putalpha(mask)
    return im

def lit(im, bright, colour=1.0):
    """Small pictures need more light than large ones to look the same."""
    alpha = im.getchannel("A")
    im = ImageEnhance.Color(ImageEnhance.Brightness(im.convert("RGB")).enhance(bright)).enhance(colour)
    im.putalpha(alpha)
    return im

def alone():
    """Just the vial, filling a square."""
    l, t, r, b = CUTOUT.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox()
    side = max(b - t, r - l)
    x, y = (l + r - side) // 2, (t + b - side) // 2
    return CUTOUT.crop((x, y, x + side, y + side))

# The brighter vial in front of the same black.
BRIGHT = Image.new("RGBA", CUTOUT.size, (0, 0, 0, 255))
BRIGHT.alpha_composite(CUTOUT)

app = rounded(SCENE.crop((97, 108, 927, 938)))

def icon(size):
    if size > 64:
        return lit(app, 1.0 + 24 / size).resize((size, size), Image.LANCZOS)
    if size >= 48:
        return lit(rounded(BRIGHT.crop((102, 116, 922, 936))), 1.2).resize((size, size), Image.LANCZOS)
    im = lit(alone(), 1.2 + 14 / size).resize((size, size), Image.LANCZOS)
    return im.filter(ImageFilter.UnsharpMask(0.6, 60, 0))

sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
icon(256).save("assets/vial.ico", sizes=[(n, n) for n in sizes], append_images=[icon(n) for n in sizes[:-1]])
icon(256).save("assets/vial.png")
icon(32).save("assets/tray.png")
lit(icon(32), 1.2, 0.0).save("assets/tray-error.png")

def recording():
    """The tray's vial with a red light on it."""
    im = icon(32).resize((S, S), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    d.ellipse((480, 480, 1023, 1023), fill=(0, 0, 0, 255))
    d.ellipse((540, 540, 963, 963), fill=(255, 40, 40, 255))
    return im.resize((32, 32), Image.LANCZOS)

recording().save("assets/tray-recording.png")

# The Stream Deck plugin: full-colour keys, and white glyphs for its list of actions.
DECK = "assets/streamdeck/"
os.makedirs(DECK, exist_ok=True)

def both(im, name, size):
    im.resize((size, size), Image.LANCZOS).save(f"{DECK}{name}.png")
    im.resize((size * 2, size * 2), Image.LANCZOS).save(f"{DECK}{name}@2x.png")

def vial():
    return lit(BRIGHT.crop((247, 120, 777, 650)), 1.5).resize((S, S), Image.LANCZOS)

def key(text):
    """The vial with how much it saves."""
    im = vial()
    at, font = (S // 2, 735), ImageFont.truetype("segoeuib.ttf", 400)
    shade = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shade).text(at, text, font=font, fill=(0, 0, 0, 255), anchor="mm", stroke_width=36)
    im.alpha_composite(shade.filter(ImageFilter.GaussianBlur(34)))
    ImageDraw.Draw(im).text(at, text, font=font, fill=WHITE, anchor="mm")
    return im

for name, text in (("clip10", "10s"), ("clip30", "30s"), ("clip60", "1m"), ("clip120", "2m")):
    both(key(text), name, 72)

def any_length():
    """The vial for a length the user chooses, which the plugin writes on it as its title. The shade
    is where the title goes."""
    im = vial()
    shade = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shade).rounded_rectangle((150, 700, 874, 960), 130, fill=(0, 0, 0, 230))
    im.alpha_composite(shade.filter(ImageFilter.GaussianBlur(40)))
    return im

both(any_length(), "clipany", 72)
both(lit(LENS.crop((52, 90, 932, 970)), 1.9), "screenshot", 72)

def record(on):
    """A ring on the vial, and while it records a red key with the square that stops it."""
    if on:
        im = Image.new("RGBA", (S, S), (214, 16, 22, 255))
        ImageDraw.Draw(im).rounded_rectangle((322, 322, 702, 702), 60, fill=WHITE)
        return im
    im = vial()
    shade = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shade).ellipse((292, 515, 732, 955), fill=(0, 0, 0, 235))
    im.alpha_composite(shade.filter(ImageFilter.GaussianBlur(34)))
    d = ImageDraw.Draw(im)
    d.ellipse((322, 545, 702, 925), outline=WHITE, width=62)
    d.ellipse((430, 653, 594, 817), fill=WHITE)
    return im

both(record(False), "record", 72)
both(record(True), "recording", 72)

def bookmark(d, l, t, w, fill):
    """What marks a moment, `w` wide."""
    d.polygon([(l, t), (l + w, t), (l + w, t + w * 1.45), (l + w / 2, t + w * 1.05), (l, t + w * 1.45)], fill=fill)

def mark():
    im = vial()
    shade = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bookmark(ImageDraw.Draw(shade), 340, 490, 344, (0, 0, 0, 255))
    im.alpha_composite(shade.filter(ImageFilter.GaussianBlur(34)))
    bookmark(ImageDraw.Draw(im), 372, 510, 280, WHITE)
    return im

both(mark(), "mark", 72)

def flag():
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bookmark(ImageDraw.Draw(im), 232, 112, 560, WHITE)
    return im

both(flag(), "flag", 20)

def dot():
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((152, 152, 872, 872), outline=WHITE, width=110)
    d.ellipse((372, 372, 652, 652), fill=WHITE)
    return im

def glyph():
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((300, 40, 724, 210), 50, fill=WHITE)
    d.rectangle((390, 200, 634, 330), fill=WHITE)
    d.rounded_rectangle((190, 290, 834, 984), 150, fill=WHITE)
    d.rounded_rectangle((270, 370, 754, 904), 80, fill=(0, 0, 0, 0))
    d.rounded_rectangle((320, 560, 704, 854), 50, fill=WHITE)
    return im

def camera():
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((372, 236, 652, 420), 60, fill=WHITE)
    d.rounded_rectangle((172, 322, 852, 802), 90, fill=WHITE)
    d.ellipse((352, 402, 672, 722), fill=(0, 0, 0, 0))
    d.ellipse((422, 472, 602, 652), fill=WHITE)
    return im

both(glyph(), "clip", 20)
both(glyph(), "category", 28)
both(camera(), "shot", 20)
both(dot(), "dot", 20)
both(app, "plugin", 256)

def literal(path):
    data = open(path, "rb").read()
    return 'b"' + "".join("\\x%02x" % b for b in data) + '"', len(data)

with open("recorder/icons.blood", "w", newline="\n") as f:
    f.write("// Generated by tools/icon.py. Do not edit.\nnamespace recorder\n\n")
    for name, path in (("ICON", "assets/tray.png"), ("ICON_ERROR", "assets/tray-error.png"), ("ICON_RECORDING", "assets/tray-recording.png")):
        text, n = literal(path)
        f.write(f"pub const {name}: [u8; {n}] = {text}\n")
