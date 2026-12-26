from datetime import datetime, timedelta
from fastapi import HTTPException
from .activity import log
from .config import settings
from .models import SubscriptionPayment
from .wallet import wallet_post


def iso(dt):
    return dt.isoformat() + "Z" if dt else None


def sub_state(clinic) -> dict:
    now = datetime.utcnow()
    if clinic.status == "pending":
        state = "pending"
    elif clinic.status == "suspended":
        state = "suspended"
    elif clinic.active_until and clinic.active_until > now:
        state = "active"
    else:
        state = "expired"
    left = int((clinic.active_until - now).total_seconds()) if state == "active" else 0
    trial = not clinic.has_paid
    # The warning starts 5 days (SUBSCRIPTION_WARN_DAYS) before a paid subscription ends. A free trial is short, so its warning starts for its last half.
    window = settings.TRIAL_HOURS * 3600 * 0.5 if trial else settings.SUBSCRIPTION_WARN_DAYS * 86400
    return {"state": state, "active_until": iso(clinic.active_until), "seconds_left": max(left, 0), "trial": trial,
            "warning": state == "active" and left <= window, "warn_days": settings.SUBSCRIPTION_WARN_DAYS, "warn_seconds": int(window),
            "price": settings.SUBSCRIPTION_PRICE, "period_hours": settings.SUBSCRIPTION_HOURS, "trial_hours": settings.TRIAL_HOURS}


def is_expired(clinic) -> bool:
    return sub_state(clinic)["state"] == "expired"


def renew(db, clinic, user, method="wallet", ref=None):
    """Pays the subscription price out of the clinic wallet and extends the active period."""
    price = settings.SUBSCRIPTION_PRICE
    if (clinic.wallet_balance or 0) < price:
        raise HTTPException(400, f"The clinic wallet has UGX {clinic.wallet_balance or 0:,.0f} and UGX {price:,.0f} is needed. Top it up or pay with mobile money.")
    wallet_post(db, clinic, user, "subscription", -price, method="wallet", reference=ref,
                description=f"Subscription for {settings.SUBSCRIPTION_HOURS} hours")
    now = datetime.utcnow()
    start = max(now, clinic.active_until or now)
    end = start + timedelta(hours=settings.SUBSCRIPTION_HOURS)
    clinic.active_until, clinic.has_paid = end, True
    db.add(SubscriptionPayment(clinic_id=clinic.id, amount=price, method=method, reference=ref, paid_by=user.full_name, period_start=start, period_end=end))
    log(db, user, "subscription", "paid", f"{user.full_name} paid the clinic subscription (UGX {price:,.0f})",
        {"method": method, "reference": ref, "active_until": iso(end)})
    db.commit()


def _left_text(seconds: int) -> str:
    d, h, m = seconds // 86400, (seconds % 86400) // 3600, (seconds % 3600) // 60
    return f"{d} day{'s' if d != 1 else ''} {h} hour{'s' if h != 1 else ''}" if d else f"{h} hour{'s' if h != 1 else ''} {m} min" if h else f"{max(m, 1)} min"


def warn_if_due(db, clinic) -> bool:
    """Called when an admin signs in or opens the app. From 5 days before the end, each admin gets one notification a day (on the bell), and one email
    the first time for each end date. Nothing is sent once the subscription is renewed, because the end date moves out of the warning window."""
    from .models import User
    from .notify import notify
    st = sub_state(clinic)
    if not st["warning"]:
        return False
    today = datetime.utcnow().strftime("%Y-%m-%d")
    if clinic.sub_warn_day == today:
        return False
    first = clinic.sub_warn_for != clinic.active_until
    clinic.sub_warn_day, clinic.sub_warn_for = today, clinic.active_until
    admins = db.query(User).filter(User.clinic_id == clinic.id, User.role == "admin", User.is_active.is_(True)).all()
    when = clinic.active_until.strftime("%A %d %B %Y, %H:%M") + " UTC"
    left = _left_text(st["seconds_left"])
    noun = "pharmacy" if clinic.clinic_class == "P" else "clinic"
    title = f"Subscription ends in {left}"
    body = f"The {noun} is active until {when}. Renew for UGX {settings.SUBSCRIPTION_PRICE:,.0f} so staff are not locked out."
    notify(db, title, body, users=admins, link="/app/subscription", kind="subscription", clinic_id=clinic.id, text_sms=False)
    if first:
        from .emailer import deliver, esc
        for a in admins:
            try:
                deliver(db, a.email, f"{clinic.name}: subscription ends in {left}", "Your subscription is about to end",
                        [f"Hello {esc(a.full_name)},", f"The subscription of <b>{esc(clinic.name)}</b> ends in <b>{left}</b> (on {when}).",
                         f"When it ends, staff cannot sign in and you can only renew and top up the wallet.", f"Renewing costs UGX {settings.SUBSCRIPTION_PRICE:,.0f}."],
                        "Renew now", f"{settings.FRONTEND_URL}/app/subscription")
            except Exception:
                pass
    db.commit()
    return True
