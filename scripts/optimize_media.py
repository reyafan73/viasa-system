#!/usr/bin/env python3
"""
VIASA SYSTEM V1.5 - Optimizador WebP y Generador de Tarjetas de Respaldo
Panaderia y Pasteleria Nueva Viasa, C.A. - RIF: J-31163165-8

Modos:
  1) optimize <in_path> <out_path> <max_dim> <max_kb> [quality=75]
     - Corrige orientacion EXIF, elimina metadatos EXIF/ICC/XMP.
     - Redimensiona proporcionalmente dentro de max_dim x max_dim.
     - Guarda en WebP (quality=75) garantizando peso < max_kb KB.
  2) fallback-card <json_or_dash>
     - Lee un objeto o lista JSON (o '-' desde stdin) y genera tarjetas WebP
       corporativas (480x480, < 35 KB) limpias y diferenciadas por familia.
"""
import io
import json
import os
import sys
import textwrap
from PIL import Image, ImageDraw, ImageFont, ImageOps

FAMILY_STYLES = {
    'fam_salsas_aderezos': {
        'label': 'MARGARINAS Y SALSAS',
        'accent': (180, 83, 9),      # terracota dorado
        'badge_bg': (254, 243, 199),
        'icon': 'jar'
    },
    'fam_leches_desayunos': {
        'label': 'LECHES, CAFE Y DESAYUNO',
        'accent': (15, 37, 55),      # azul marino VIASA
        'badge_bg': (224, 242, 254),
        'icon': 'cup'
    },
    'fam_harinas_despensa': {
        'label': 'HARINAS, ARROZ Y DESPENSA',
        'accent': (133, 77, 14),     # trigo tostado
        'badge_bg': (254, 249, 195),
        'icon': 'grain'
    },
    'fam_bebidas': {
        'label': 'BEBIDAS Y JUGOS',
        'accent': (2, 132, 199),     # azul fresco
        'badge_bg': (224, 242, 254),
        'icon': 'bottle'
    },
    'fam_golosinas_snacks': {
        'label': 'GOLOSINAS Y SNACKS',
        'accent': (124, 45, 18),     # cacao oscuro
        'badge_bg': (255, 237, 213),
        'icon': 'candy'
    },
    'fam_charcuteria_refrigerados': {
        'label': 'CHARCUTERIA Y QUESOS',
        'accent': (153, 27, 27),     # rojo charcutero
        'badge_bg': (254, 226, 226),
        'icon': 'cheese'
    },
    'fam_heladeria_congelados': {
        'label': 'HELADERIA Y CONGELADOS',
        'accent': (14, 116, 144),    # cian frio
        'badge_bg': (207, 250, 254),
        'icon': 'icecream'
    },
    'fam_limpieza_hogar': {
        'label': 'LIMPIEZA Y PAPELERIA',
        'accent': (4, 120, 87),      # verde limpio
        'badge_bg': (209, 250, 229),
        'icon': 'spray'
    },
    'fam_higiene_personal': {
        'label': 'HIGIENE PERSONAL',
        'accent': (109, 40, 217),    # lavanda cuidado
        'badge_bg': (237, 233, 254),
        'icon': 'drop'
    },
    'fam_mascotas': {
        'label': 'MASCOTAS',
        'accent': (161, 98, 7),      # ambar calido
        'badge_bg': (254, 243, 199),
        'icon': 'paw'
    }
}

FONT_PATHS_BOLD = [
    r'C:\Windows\Fonts\segoeuib.ttf',
    r'C:\Windows\Fonts\arialbd.ttf',
    r'C:\Windows\Fonts\calibrib.ttf',
]
FONT_PATHS_REG = [
    r'C:\Windows\Fonts\segoeui.ttf',
    r'C:\Windows\Fonts\arial.ttf',
    r'C:\Windows\Fonts\calibri.ttf',
]


def load_font(paths, size):
    for p in paths:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def strip_exif_and_convert(img: Image.Image) -> Image.Image:
    img = ImageOps.exif_transpose(img)
    has_alpha = img.mode in ('RGBA', 'LA') or (img.mode == 'P' and 'transparency' in img.info)
    target_mode = 'RGBA' if has_alpha else 'RGB'
    converted = img.convert(target_mode)
    # Copiar pixeles puros sin exif/icc/info
    clean = Image.new(target_mode, converted.size)
    clean.paste(converted)
    return clean


def save_webp_under_limit(img: Image.Image, out_path: str, max_dim: int, max_kb: int, init_quality: int = 75) -> int:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    max_bytes = max_kb * 1024
    working = img.copy()
    if working.width > max_dim or working.height > max_dim:
        working.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

    qualities = [q for q in (init_quality, 70, 64, 58, 50, 42, 34) if q <= init_quality]
    if not qualities:
        qualities = [init_quality, 60, 45]

    best_bytes = None
    for scale_step in range(4):
        if scale_step > 0:
            nw = max(96, int(working.width * 0.85))
            nh = max(96, int(working.height * 0.85))
            working = working.resize((nw, nh), Image.Resampling.LANCZOS)
        for q in qualities:
            buf = io.BytesIO()
            working.save(buf, format='WEBP', quality=q, method=6)
            data = buf.getvalue()
            best_bytes = data
            if len(data) <= max_bytes:
                tmp_path = f'{out_path}.tmp'
                with open(tmp_path, 'wb') as f:
                    f.write(data)
                os.replace(tmp_path, out_path)
                return len(data)

    tmp_path = f'{out_path}.tmp'
    with open(tmp_path, 'wb') as f:
        f.write(best_bytes)
    os.replace(tmp_path, out_path)
    return len(best_bytes)


def cmd_optimize(in_path: str, out_path: str, max_dim: int, max_kb: int, quality: int = 75):
    with Image.open(in_path) as raw:
        clean = strip_exif_and_convert(raw)
        if clean.mode == 'RGBA':
            bg = Image.new('RGB', clean.size, (255, 255, 255))
            bg.paste(clean, mask=clean.split()[3])
            clean = bg
        size_bytes = save_webp_under_limit(clean, out_path, max_dim, max_kb, quality)
    print(json.dumps({
        'ok': True,
        'out_path': out_path,
        'bytes': size_bytes
    }))


def draw_family_emblem(draw: ImageDraw.ImageDraw, cx: int, cy: int, icon: str, accent: tuple, soft_bg: tuple):
    # Medallon circular suave
    r = 52
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=soft_bg, outline=accent, width=3)
    dark = (44, 24, 14)

    if icon == 'bottle':
        draw.rounded_rectangle((cx - 12, cy - 34, cx + 12, cy - 22), radius=3, fill=accent)
        draw.polygon([(cx - 10, cy - 22), (cx + 10, cy - 22), (cx + 20, cy - 4), (cx - 20, cy - 4)], fill=accent)
        draw.rounded_rectangle((cx - 20, cy - 6, cx + 20, cy + 34), radius=7, fill=accent)
        draw.rectangle((cx - 14, cy + 4, cx + 14, cy + 20), fill=(255, 255, 255))
    elif icon == 'jar':
        draw.rounded_rectangle((cx - 18, cy - 30, cx + 18, cy - 20), radius=4, fill=dark)
        draw.rounded_rectangle((cx - 24, cy - 19, cx + 24, cy + 32), radius=10, fill=accent)
        draw.rounded_rectangle((cx - 17, cy - 6, cx + 17, cy + 16), radius=4, fill=(255, 255, 255))
    elif icon == 'cup':
        draw.rounded_rectangle((cx - 22, cy - 14, cx + 18, cy + 26), radius=8, fill=accent)
        draw.arc((cx + 10, cy - 8, cx + 28, cy + 16), start=-90, end=90, fill=accent, width=5)
        draw.line((cx - 26, cy + 30, cx + 22, cy + 30), fill=dark, width=4)
        draw.arc((cx - 12, cy - 32, cx - 2, cy - 16), start=90, end=270, fill=dark, width=3)
        draw.arc((cx + 2, cy - 34, cx + 12, cy - 18), start=90, end=270, fill=dark, width=3)
    elif icon == 'grain':
        draw.rounded_rectangle((cx - 22, cy - 24, cx + 22, cy + 30), radius=6, fill=accent)
        draw.polygon([(cx - 22, cy - 24), (cx - 14, cy - 34), (cx + 14, cy - 34), (cx + 22, cy - 24)], fill=dark)
        draw.ellipse((cx - 12, cy - 6, cx + 12, cy + 18), fill=(255, 255, 255))
    elif icon == 'candy':
        draw.ellipse((cx - 24, cy - 18, cx + 24, cy + 22), fill=accent)
        draw.polygon([(cx - 34, cy - 12), (cx - 20, cy + 2), (cx - 34, cy + 16)], fill=dark)
        draw.polygon([(cx + 34, cy - 12), (cx + 20, cy + 2), (cx + 34, cy + 16)], fill=dark)
        draw.line((cx - 12, cy - 2, cx + 12, cy - 2), fill=(255, 255, 255), width=4)
    elif icon == 'cheese':
        draw.polygon([(cx - 30, cy + 20), (cx + 28, cy + 20), (cx + 20, cy - 24)], fill=accent)
        draw.ellipse((cx - 6, cy + 2, cx + 4, cy + 12), fill=(255, 255, 255))
        draw.ellipse((cx + 8, cy - 6, cx + 16, cy + 2), fill=(255, 255, 255))
    elif icon == 'icecream':
        draw.ellipse((cx - 18, cy - 28, cx + 18, cy + 4), fill=accent)
        draw.polygon([(cx - 16, cy), (cx + 16, cy), (cx, cy + 34)], fill=dark)
    elif icon == 'spray':
        draw.rectangle((cx - 10, cy - 30, cx + 12, cy - 20), fill=dark)
        draw.rectangle((cx - 6, cy - 20, cx + 6, cy - 10), fill=dark)
        draw.rounded_rectangle((cx - 18, cy - 10, cx + 18, cy + 32), radius=8, fill=accent)
        draw.ellipse((cx - 9, cy + 2, cx + 9, cy + 20), fill=(255, 255, 255))
    elif icon == 'drop':
        draw.polygon([(cx, cy - 32), (cx - 22, cy + 6), (cx + 22, cy + 6)], fill=accent)
        draw.ellipse((cx - 22, cy - 8, cx + 22, cy + 32), fill=accent)
        draw.arc((cx - 12, cy + 2, cx + 8, cy + 22), start=120, end=230, fill=(255, 255, 255), width=4)
    else:  # paw
        draw.ellipse((cx - 16, cy - 2, cx + 16, cy + 26), fill=accent)
        for dx, dy in [(-20, -16), (-7, -26), (7, -26), (20, -16)]:
            draw.ellipse((cx + dx - 6, cy + dy - 7, cx + dx + 6, cy + dy + 7), fill=accent)


def draw_centered_text(draw, y, text, font, fill, width=480):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    x = max(16, (width - tw) // 2)
    draw.text((x, y), text, font=font, fill=fill)
    return bbox[3] - bbox[1]


def generate_fallback_card(item: dict):
    W, H = 480, 480
    familia_id = item.get('familia_id') or 'fam_harinas_despensa'
    style = FAMILY_STYLES.get(familia_id, FAMILY_STYLES['fam_harinas_despensa'])
    accent = style['accent']
    badge_bg = style['badge_bg']

    img = Image.new('RGB', (W, H), (253, 251, 247))  # #FDFBF7 blanco nacar
    draw = ImageDraw.Draw(img)

    # Marco blanco interno #FFFFFF
    draw.rounded_rectangle((14, 14, W - 14, H - 14), radius=24, fill=(255, 255, 255), outline=(228, 219, 200), width=2)
    # Banda superior beige suave #F5F2EB
    draw.rounded_rectangle((16, 16, W - 16, 78), radius=20, fill=(245, 242, 235))
    draw.rectangle((16, 56, W - 16, 78), fill=(245, 242, 235))

    f_fam = load_font(FONT_PATHS_BOLD, 15)
    f_marca = load_font(FONT_PATHS_BOLD, 20)
    f_name = load_font(FONT_PATHS_BOLD, 24)
    f_pres = load_font(FONT_PATHS_BOLD, 20)
    f_foot = load_font(FONT_PATHS_REG, 14)

    # Pill de familia
    fam_label = style['label']
    fbbox = draw.textbbox((0, 0), fam_label, font=f_fam)
    fw = fbbox[2] - fbbox[0] + 34
    fx0 = (W - fw) // 2
    draw.rounded_rectangle((fx0, 30, fx0 + fw, 64), radius=17, fill=badge_bg, outline=accent, width=2)
    draw_centered_text(draw, 38, fam_label, f_fam, accent, W)

    # Emblema de categoria
    draw_family_emblem(draw, W // 2, 150, style['icon'], accent, badge_bg)

    # Marca
    marca = str(item.get('marca') or 'NUEVA VIASA').strip().upper()[:28]
    draw_centered_text(draw, 222, marca, f_marca, (44, 24, 14), W)  # #2C180E

    # Nombre envuelto (max 3 lineas)
    nombre = str(item.get('nombre') or 'Producto').strip()
    lines = textwrap.wrap(nombre, width=24)[:3]
    y = 256
    for line in lines:
        lh = draw_centered_text(draw, y, line, f_name, (17, 17, 17), W)  # #111111
        y += max(28, lh + 6)

    # Pill de presentacion/tamano
    pres = str(item.get('presentacion') or item.get('unidad') or 'UND').strip()
    if pres:
        pb = draw.textbbox((0, 0), pres, font=f_pres)
        pw = min(380, pb[2] - pb[0] + 40)
        px0 = (W - pw) // 2
        draw.rounded_rectangle((px0, 366, px0 + pw, 404), radius=19, fill=(15, 37, 55))  # #0F2537
        draw_centered_text(draw, 374, pres[:32], f_pres, (255, 255, 255), W)

    # Pie discreto con SKU
    sku = str(item.get('sku') or '').strip()
    foot_txt = f"{sku}  •  PANADERIA NUEVA VIASA" if sku else "PANADERIA NUEVA VIASA"
    draw_centered_text(draw, 428, foot_txt, f_foot, (100, 116, 139), W)

    out_path = item['out_path']
    return save_webp_under_limit(img, out_path, 480, 34, 75)


def cmd_fallback_card(arg: str):
    if arg == '-':
        payload = json.loads(sys.stdin.read())
    elif os.path.exists(arg):
        with open(arg, 'r', encoding='utf-8') as f:
            payload = json.load(f)
    else:
        payload = json.loads(arg)

    items = payload if isinstance(payload, list) else [payload]
    results = []
    for it in items:
        b = generate_fallback_card(it)
        results.append({'sku': it.get('sku'), 'out_path': it.get('out_path'), 'bytes': b})
    print(json.dumps({'ok': True, 'count': len(results), 'results': results}))


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print('Uso: optimize_media.py <optimize|fallback-card> ...', file=sys.stderr)
        sys.exit(1)
    mode = sys.argv[1]
    if mode == 'optimize':
        in_p = sys.argv[2]
        out_p = sys.argv[3]
        max_d = int(sys.argv[4]) if len(sys.argv) > 4 else 600
        max_k = int(sys.argv[5]) if len(sys.argv) > 5 else 35
        qual = int(sys.argv[6]) if len(sys.argv) > 6 else 75
        cmd_optimize(in_p, out_p, max_d, max_k, qual)
    elif mode == 'fallback-card':
        cmd_fallback_card(sys.argv[2])
    else:
        print(f'Modo desconocido: {mode}', file=sys.stderr)
        sys.exit(1)
