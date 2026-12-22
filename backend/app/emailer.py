"""Email through Resend (https://resend.com). One HTTPS call per message; every email is also kept in the outbox so a link can always be opened by hand."""
import html as _h
import time
import httpx
from sqlalchemy.orm import Session
from .config import settings
from .models import EmailOutbox, Clinic, User
from .roles import label_for

RESEND_URL = "https://api.resend.com/emails"


def email_configured() -> bool:
    return bool(settings.RESEND_API_KEY)


esc = lambda v: _h.escape(str(v or ""))


def _html(title, lines, button, link):
    body = "".join(f'<p style="color:#33475b;line-height:1.55">{l}</p>' for l in lines)
    return (f'<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;'
            f'border:1px solid #dbe5e7;border-radius:10px"><h2 style="color:#12263a;margin-top:0">{title}</h2>{body}'
            f'<p><a href="{link}" style="background:#0e7c86;color:#fff;padding:12px 22px;border-radius:8px;'
            f'text-decoration:none;display:inline-block">{button}</a></p>'
            f'<p style="color:#7a8a99;font-size:12px">Button not working? Copy this link into your browser: {link}</p></div>')


def _send(to: str, subject: str, html: str, text: str):
    """Sends one email through Resend. Raises a plain-language error when Resend refuses it."""
    payload = {"from": settings.RESEND_FROM, "to": [to], "subject": subject, "html": html, "text": text}
    if settings.RESEND_REPLY_TO:
        payload["reply_to"] = settings.RESEND_REPLY_TO
    headers = {"Authorization": f"Bearer {settings.RESEND_API_KEY}", "Content-Type": "application/json", "User-Agent": "clinicpro/1.0"}
    for attempt in (1, 2):
        try:
            r = httpx.post(RESEND_URL, json=payload, headers=headers, timeout=20)
        except httpx.HTTPError as e:
            if attempt == 1:
                time.sleep(1.5)
                continue
            raise RuntimeError(f"Could not reach Resend: {type(e).__name__}. Check the server's internet connection.")
        if r.status_code in (429, 500, 502, 503, 504) and attempt == 1:     # Resend allows a few emails per second: wait once and try again
            time.sleep(1.5)
            continue
        break
    if r.status_code < 300:
        return r.json().get("id")
    try:
        msg = r.json().get("message") or r.text
    except ValueError:
        msg = r.text
    hint = ""
    if r.status_code in (401, 403) and "domain" not in msg.lower():
        hint = " Check RESEND_API_KEY."
    elif "verify" in msg.lower() or "domain" in msg.lower() or "testing emails" in msg.lower():
        hint = " Verify your sending domain in Resend (Domains) and set RESEND_FROM to an address on it."
    raise RuntimeError(f"Resend refused the email ({r.status_code}): {str(msg).rstrip('. ')}.{hint}")


def deliver(db: Session, to: str, subject: str, title: str, lines: list[str], button: str, link: str) -> dict:
    """Stores the email in the outbox, tries to send it, and reports what happened."""
    text = f"{title}\n\n" + "\n".join(lines) + f"\n\n{button}: {link}"
    rec = EmailOutbox(to_email=to, subject=subject, body_text=text)
    if email_configured():
        try:
            _send(to, subject, _html(title, lines, button, link), text)
            rec.sent = True
        except Exception as e:
            rec.error = f"{type(e).__name__}: {e}"
            print(f"\n[email FAILED -> {to}] {rec.error}\n{link}\n")
    else:
        print(f"\n[email stored, RESEND_API_KEY not set -> {to}] {subject}\n{link}\n")
    db.add(rec)
    db.commit()
    return {"to": to, "subject": subject, "sent": bool(rec.sent), "error": rec.error, "link": link}


def send_clinic_approval(db: Session, clinic: Clinic, admin: User) -> dict:
    link = f"{settings.FRONTEND_URL}/approve-clinic?token={clinic.approval_token}"
    noun = "pharmacy" if clinic.clinic_class == "P" else "clinic"
    return deliver(db, admin.email, f"Approve your {noun}: {clinic.name}", f"Approve your {noun}",
                   [f"Hello {esc(admin.full_name)},",
                    f"<b>{esc(clinic.name)}</b> has been registered on ClinicPro as a {noun}.",
                    f"Your {noun} code is <b>{esc(clinic.code)}</b>. Keep it safe.",
                    f"Review the details and approve the {noun} to switch it on."],
                   f"Approve {noun}", link)


def send_account_activation(db: Session, user: User, clinic: Clinic) -> dict:
    link = f"{settings.FRONTEND_URL}/activate?token={user.activation_token}"
    reset = bool(user.password_hash)
    return deliver(db, user.email,
                   "Set a new password" if reset else f"Activate your account at {clinic.name}",
                   "Set a new password" if reset else "Activate your account",
                   [f"Hello {esc(user.full_name)},",
                    f"Your role at <b>{esc(clinic.name)}</b>: <b>{esc(label_for(user.role, clinic.clinic_class))}</b>.",
                    f"Code: <b>{esc(clinic.code)}</b> (keep it).",
                    "Choose a password to " + ("regain access." if reset else "activate your account. Your account stays inactive until you do.")],
                   "Set password" if reset else "Activate account", link)
