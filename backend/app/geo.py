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
MAX_ACCURACY_M = float(os.getenv("LOCATION_MAX_ACCURACY_M", "15"))   # a saved position less exact than this is refused: clock-in (10 m radius) relies on it
_cache: dict = {}


def _first(a: dict, *keys):
    for k in keys:
        if a.get(k):
            return a[k]
    return None


def _get_json(url: str, params: dict):
    try:
        req = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return None


def _parts(data: dict) -> dict | None:
    """The address details in a lookup answer: street address, town or city, district and country."""
    a = (data or {}).get("address") or {}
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
        alt = _first(a, "state", "region")
        out["district"] = alt if alt != out["city"] else None
    return out


def reverse_geocode(lat: float, lng: float) -> dict | None:
    """{'address', 'city', 'district', 'country'} for a position, or None when the lookup service cannot be reached."""
    key = (round(lat, 5), round(lng, 5))
    if key in _cache:
        return _cache[key]
    data = _get_json(GEOCODER_URL, {"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 18, "addressdetails": 1, "accept-language": "en"})
    out = _parts(data)
    if out:
        _cache[key] = out
        if len(_cache) > 500:
            _cache.pop(next(iter(_cache)))
    return out


_visitors: dict = {}


def visitor_district(lat: float, lng: float) -> dict | None:
    """The district a website visitor is in. The position is rounded to about a kilometre first, and answers are shared between visitors,
    so the lookup service is not asked about every visit."""
    key = (round(lat, 2), round(lng, 2))
    if key in _visitors:
        return _visitors[key]
    data = _get_json(GEOCODER_URL, {"format": "jsonv2", "lat": key[0], "lon": key[1], "zoom": 10, "addressdetails": 1, "accept-language": "en"})
    out = _parts(data)
    if out:
        _visitors[key] = out
        if len(_visitors) > 2000:
            _visitors.pop(next(iter(_visitors)))
    return out


_boundaries: dict = {}
MAX_POINTS = 1200


def district_boundary(district: str, country: str | None = None):
    """The outline of a district as a list of rings of [latitude, longitude] points (holes left out, thinned to a few hundred points), or None."""
    key = ((district or "").lower(), (country or "").lower())
    if key in _boundaries:
        return _boundaries[key]
    data = _get_json(GEOCODER_URL.replace("/reverse", "/search"), {"format": "jsonv2", "q": ", ".join(x for x in [district, country] if x), "polygon_geojson": 1, "polygon_threshold": 0.002, "limit": 3, "accept-language": "en"})
    rings = None
    for hit in data or []:
        g = hit.get("geojson") or {}
        polys = g.get("coordinates") if g.get("type") == "MultiPolygon" else [g.get("coordinates")] if g.get("type") == "Polygon" else []
        outer = [pl[0] for pl in polys if pl and pl[0]]
        if outer:
            outer.sort(key=len, reverse=True)
            outer = outer[:6]
            step = max(1, -(-sum(len(r) for r in outer) // MAX_POINTS))
            rings = [[[round(pt[1], 5), round(pt[0], 5)] for pt in r[::step]] for r in outer]
            rings = [r for r in rings if len(r) >= 3] or None
            break
    _boundaries[key] = rings
    return rings
