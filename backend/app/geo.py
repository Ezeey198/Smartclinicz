"""Turns the exact position the clinic admin detected on their device into the address details of the clinic.
Nobody types the street address, town, district or country: they all come from the approved position (reverse geocoding).
The lookup service is OpenStreetMap Nominatim by default; point GEOCODER_URL at another Nominatim-compatible service to change it."""
import json
import os
import urllib.parse
import urllib.request

GEOCODER_URL = os.getenv("GEOCODER_URL", "https://nominatim.openstreetmap.org/reverse")
USER_AGENT = os.getenv("GEOCODER_USER_AGENT", "ClinicPro/1.0 (clinic location lookup)")
TIMEOUT = float(os.getenv("GEOCODER_TIMEOUT", "8"))
MAX_ACCURACY_M = float(os.getenv("LOCATION_MAX_ACCURACY_M", "200"))   # a position less exact than this is refused: attendance relies on it
_cache: dict = {}


def _first(a: dict, *keys):
    for k in keys:
        if a.get(k):
            return a[k]
    return None


def reverse_geocode(lat: float, lng: float) -> dict | None:
    """{'address', 'city', 'district', 'country'} for a position, or None when the lookup service cannot be reached."""
    key = (round(lat, 5), round(lng, 5))
    if key in _cache:
        return _cache[key]
    url = GEOCODER_URL + "?" + urllib.parse.urlencode({"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 18, "addressdetails": 1, "accept-language": "en"})
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            data = json.loads(r.read().decode("utf-8"))
    except Exception:
        return None
    a = data.get("address") or {}
    if not a:
        return None
    street = " ".join(x for x in [a.get("house_number"), a.get("road")] if x)
    area = _first(a, "neighbourhood", "suburb", "quarter", "hamlet")
    address = ", ".join(x for x in [street or None, area] if x) or (data.get("display_name") or "").split(",")[0].strip() or None
    out = {"address": address,
           "city": _first(a, "city", "town", "village", "municipality", "city_district", "county"),
           "district": _first(a, "state_district", "county", "state", "region"),
           "country": a.get("country")}
    if out["district"] == out["city"]:
        out["district"] = _first(a, "state", "region") if _first(a, "state", "region") != out["city"] else None
    _cache[key] = out
    if len(_cache) > 500:
        _cache.pop(next(iter(_cache)))
    return out
