"""Parse explicit QR claims without interpreting them as trusted data or OCR."""
import re
from typing import Optional

from sqlalchemy.orm import Session

from app.database.models import Order
from app.schemas.verification import DecodedQRFields
from app.services.order_service import compare_order_details, find_order_by_barcode, get_order_by_order_id


def _normalize(value: str) -> str:
    return " ".join(value.split()).casefold()


def parse_qr_payload(raw: str) -> tuple[Optional[DecodedQRFields], list[str]]:
    aliases = {
        "orderid": "order_id", "ordernumber": "order_id", "orderno": "order_id",
        "platform": "platform", "courier": "courier", "product": "product",
        "productname": "product", "model": "model", "colour": "colour",
        "color": "colour", "quantity": "quantity", "qty": "quantity",
    }
    values: dict[str, str] = {}
    issues: list[str] = []
    conflicts: set[str] = set()
    malformed = False
    for line in raw.splitlines():
        if not line.strip():
            continue
        key, separator, value = line.partition(":")
        if not separator:
            malformed = True
            continue
        field = aliases.get(re.sub(r"[^a-z0-9]", "", key.casefold()))
        if field is None:
            continue  # Extra metadata such as serial number is preserved in raw text.
        value = value.strip()
        if field in values and _normalize(values[field]) != _normalize(value):
            conflicts.add(field)
            issues.append(f"QR payload contains conflicting {field} values; manual review is required.")
        values[field] = value
        if not value:
            issues.append(f"QR payload contains an empty {field} value.")
    if not values:
        return None, []  # Plain identifiers retain their existing lookup behavior.
    for field in conflicts:
        values.pop(field, None)
    if malformed:
        issues.append("QR payload contains malformed key-value lines.")
    quantity = values.pop("quantity", None)
    parsed_quantity = None
    if quantity is not None:
        if re.fullmatch(r"[0-9]{1,9}", quantity) and int(quantity) > 0:
            parsed_quantity = int(quantity)
        else:
            issues.append("QR quantity must be a positive whole number.")
    fields = DecodedQRFields(**values, quantity=parsed_quantity)
    if not fields.order_id:
        issues.append("Structured QR payload has no unambiguous Order ID.")
    return fields, list(dict.fromkeys(issues))


def find_payload_order(db: Session, raw: str, fields: Optional[DecodedQRFields]) -> Optional[Order]:
    if fields is None:
        return find_order_by_barcode(db, raw)
    # An explicit Order ID must not accidentally match another order's tracking ID.
    return get_order_by_order_id(db, fields.order_id) if fields.order_id else None


def compare_qr_details(order: Order, fields: DecodedQRFields) -> tuple[list[str], list[str]]:
    mismatches = compare_order_details(order, expected_platform=fields.platform,
                                       expected_product_name=fields.product)
    review: list[str] = []
    candidates = list(order.items)
    if fields.product:
        product = _normalize(fields.product)
        candidates = [item for item in candidates if
                      product in _normalize(item.product_name)
                      or _normalize(item.product_name) in product
                      or product in _normalize(f"{item.brand} {item.model}")]
    # Model/colour/quantity must refer to the same line item; do not mix attributes
    # from different products or assume the first item in a multi-item order.
    for field in ("model", "colour", "quantity"):
        claimed = getattr(fields, field)
        if claimed is None:
            continue
        if not candidates:
            if not mismatches:
                review.append("No stored order item is available to compare QR product details.")
            break
        if field == "quantity" and len(candidates) > 1:
            review.append("QR quantity is ambiguous across multiple order items; manual review is required.")
            continue
        attr = "expected_quantity" if field == "quantity" else field
        if any(getattr(item, attr) in (None, "") for item in candidates):
            review.append(f"Stored {field} is incomplete; the QR claim requires manual review.")
            continue
        matching = [item for item in candidates if
                    (_normalize(str(getattr(item, attr))) == _normalize(str(claimed)))]
        if not matching:
            mismatches.append(f"QR {field} mismatch: supplied value does not match the stored order item.")
        else:
            candidates = matching
    return mismatches, review
