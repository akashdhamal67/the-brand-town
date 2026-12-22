"""
Transactional Customer Notification Service for THE BRAND TOWN, Pune.
Uses SMTP credentials from server environment variables (never hardcoded).
Reports honest delivery status ('sent', 'not_configured', 'failed') and never fakes success.
"""
from __future__ import annotations
import os
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage


def get_email_config_status() -> dict:
    host = os.environ.get("SMTP_HOST", "").strip()
    user = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASS", "").strip()
    from_email = os.environ.get("SMTP_FROM_EMAIL", "").strip() or user
    port = int(os.environ.get("SMTP_PORT", "587") or 587)
    configured = bool(host and from_email and ((user and password) or os.environ.get("SMTP_ALLOW_UNAUTH") == "1"))
    return {
        "configured": configured,
        "host": host or None,
        "port": port,
        "fromEmail": from_email or None,
    }


def _build_email_content(event_type: str, order: dict, store_settings: dict) -> tuple[str, str]:
    brand = store_settings.get("shortName") or "THE BRAND TOWN"
    oid = order.get("orderId", "")
    cust = order.get("customer", {})
    totals = order.get("totals", {})
    lines = totals.get("lines", [])
    item_lines = "\n".join(
        f"- {l.get('title')} (Size: {l.get('size')}, Colour: {l.get('color')}, Qty: {l.get('quantity')}) — {('₹' + str(l.get('lineTotalINR'))) if l.get('lineTotalINR') else l.get('priceLabel')}"
        for l in lines
    )
    total_str = f"₹{totals.get('finalTotalINR', 0):,}" if totals.get("finalTotalINR", 0) > 0 else "Bundle / In-store confirmation"

    subjects = {
        "order_confirmed": f"{brand} — Order Confirmation ({oid})",
        "payment_confirmed": f"{brand} — Payment Verified & Order Confirmed ({oid})",
        "payment_failed": f"{brand} — Payment Incomplete / Failed ({oid})",
        "order_status_updated": f"{brand} — Order Status Update ({oid})",
        "shipping_updated": f"{brand} — Shipping & Tracking Update ({oid})",
    }
    subject = subjects.get(event_type, f"{brand} — Order Update ({oid})")

    tracking_block = ""
    if order.get("trackingId"):
        tracking_block = (
            f"\nTracking ID: {order.get('trackingId')}"
            + (f" ({order.get('trackingCarrier')})" if order.get("trackingCarrier") else "")
            + "\n"
        )

    body = (
        f"Hello {cust.get('fullName', 'Customer')},\n\n"
        f"Order ID: {oid}\n"
        f"Payment Status: {order.get('paymentStatus')}\n"
        f"Order Status: {order.get('orderStatus')}\n"
        f"{tracking_block}"
        f"\nItems:\n{item_lines}\n\n"
        f"Total Amount: {total_str}\n"
        f"Delivery Address: {cust.get('address')}, {cust.get('city')}, {cust.get('state')} - {cust.get('pinCode')}\n\n"
        f"Store Contact: {store_settings.get('address', '')} | {store_settings.get('phoneDisplay', '')}\n"
    )
    return subject, body


def send_order_notification(event_type: str, order: dict, store_settings: dict) -> dict:
    """
    Attempts real SMTP delivery ONLY if SMTP env variables are configured.
    Returns structured audit log entry without pretending 'sent' when unconfigured.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    recipient = str(order.get("customer", {}).get("email") or "").strip()
    cfg = get_email_config_status()
    subject, body = _build_email_content(event_type, order, store_settings)

    if not recipient:
        return {
            "eventType": event_type,
            "recipient": "",
            "subject": subject,
            "status": "failed",
            "detail": "Missing customer email address.",
            "timestamp": now_iso,
        }

    if not cfg["configured"]:
        return {
            "eventType": event_type,
            "recipient": recipient,
            "subject": subject,
            "status": "not_configured",
            "detail": "SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL) are not configured.",
            "timestamp": now_iso,
        }

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = cfg["fromEmail"]
    msg["To"] = recipient
    msg.set_content(body)

    host = os.environ["SMTP_HOST"].strip()
    port = cfg["port"]
    user = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASS", "").strip()
    use_tls = os.environ.get("SMTP_USE_TLS", "1").strip() != "0"

    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=10) as server:
                if user and password:
                    server.login(user, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=10) as server:
                if use_tls:
                    server.starttls()
                if user and password:
                    server.login(user, password)
                server.send_message(msg)
        return {
            "eventType": event_type,
            "recipient": recipient,
            "subject": subject,
            "status": "sent",
            "detail": "Accepted by SMTP server.",
            "timestamp": now_iso,
        }
    except Exception as exc:
        return {
            "eventType": event_type,
            "recipient": recipient,
            "subject": subject,
            "status": "failed",
            "detail": f"SMTP error: {exc}",
            "timestamp": now_iso,
        }
