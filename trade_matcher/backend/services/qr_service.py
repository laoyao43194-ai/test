"""
QR Code Service
===============
Generates receipt QR codes (PNG) that encode a JSON payload summarising the
trade.  Images are written to  trade_matcher/qr_codes/<token>.png  and served
as static assets by the FastAPI app.
"""
import json
import os
from pathlib import Path

import qrcode
from qrcode.image.styledpil import StyledPilImage
from qrcode.image.styles.moduledrawers import RoundedModuleDrawer
from qrcode.image.styles.colormasks import RadialGradiantColorMask
from PIL import Image, ImageDraw, ImageFont

# QR images directory (created next to the project root)
QR_DIR = Path(__file__).resolve().parents[2] / "qr_codes"
QR_DIR.mkdir(parents=True, exist_ok=True)


def get_qr_path(token: str) -> Path:
    return QR_DIR / f"{token}.png"


def generate_receipt_qr(
    token: str,
    trade_id: int,
    role: str,          # "fisherman" | "buyer"
    fish_species: str,
    weight_kg: float,
    price_per_kg: float,
    total: float,
    counterpart_name: str,
) -> Path:
    """
    Creates a styled QR PNG that encodes all trade receipt data.
    Returns the path to the saved image.
    """
    payload = {
        "trade_id": trade_id,
        "token": token,
        "role": role,
        "fish_species": fish_species,
        "weight_kg": weight_kg,
        "price_per_kg": price_per_kg,
        "estimated_total": total,
        "counterpart": counterpart_name,
    }

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=4,
    )
    qr.add_data(json.dumps(payload))
    qr.make(fit=True)

    # Styled image (rounded modules, ocean-blue gradient)
    try:
        img = qr.make_image(
            image_factory=StyledPilImage,
            module_drawer=RoundedModuleDrawer(),
            color_mask=RadialGradiantColorMask(
                center_color=(0, 80, 160),
                edge_color=(0, 160, 220),
            ),
        )
        # StyledPilImage wraps a PIL image
        pil_img = img.get_image() if hasattr(img, "get_image") else img._img
    except Exception:
        # Fallback to plain black-and-white QR
        img = qr.make_image(fill_color="black", back_color="white")
        pil_img = img.get_image() if hasattr(img, "get_image") else img

    # Add a caption band at the bottom
    caption_height = 60
    new_img = Image.new(
        "RGB",
        (pil_img.width, pil_img.height + caption_height),
        (255, 255, 255),
    )
    new_img.paste(pil_img.convert("RGB"), (0, 0))

    draw = ImageDraw.Draw(new_img)
    label = f"Trade #{trade_id} · {role.upper()} Receipt"
    sub = f"{fish_species}  |  {weight_kg} kg  |  ${price_per_kg:.2f}/kg  |  Total ~${total:.2f}"

    try:
        font_large = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 16)
        font_small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 12)
    except IOError:
        font_large = ImageFont.load_default()
        font_small = font_large

    draw.text((10, pil_img.height + 5), label, fill=(0, 80, 160), font=font_large)
    draw.text((10, pil_img.height + 28), sub, fill=(80, 80, 80), font=font_small)

    out_path = get_qr_path(token)
    new_img.save(str(out_path), format="PNG")
    return out_path


def regenerate_qr_with_names(
    token: str,
    trade_id: int,
    role: str,
    fish_species: str,
    weight_kg: float,
    price_per_kg: float,
    total: float,
    counterpart_name: str,
) -> Path:
    """Re-generates the QR for a token (used after we know user names)."""
    return generate_receipt_qr(
        token=token,
        trade_id=trade_id,
        role=role,
        fish_species=fish_species,
        weight_kg=weight_kg,
        price_per_kg=price_per_kg,
        total=total,
        counterpart_name=counterpart_name,
    )
