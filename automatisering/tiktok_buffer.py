#!/usr/bin/env python3
"""AYB: goedgekeurde video's uit planning.json automatisch op TikTok zetten via Buffer.

Draait elk uur via GitHub Actions (.github/workflows/tiktok-buffer.yml).
- Leest planning.json (branch instagram-media), dezelfde lijst als Instagram/Make.
- Alleen posts met goedgekeurd == true.
- Plant een post in Buffer zodra hij binnen de komende 3 uur valt (datum + uur, Europe/Brussels).
  Zo wordt de goedkeuring pas kort voor het posten gecontroleerd.
- Onthoudt wat al ingepland is in tiktok-buffer-log.json (branch tiktok-buffer-state), nooit dubbel.
Geheim: BUFFER_API_KEY (GitHub > Settings > Secrets and variables > Actions).
"""
import json, os, sys, time, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

PLANNING_URL = "https://raw.githubusercontent.com/AYBAgency/ayb-app/instagram-media/planning.json"
API = "https://api.buffer.com"
UPLOAD_URL = "https://uploads.buffer.com/uploads/url"
TZ = ZoneInfo("Europe/Brussels")
VENSTER_UUR = 3          # plan posts in die binnen 3 uur vallen
MIN_VOORSPRONG_MIN = 5   # niet meer inplannen als het minder dan 5 min is
LOG = os.environ.get("LOG_PATH", "tiktok-buffer-log.json")
KEY = os.environ.get("BUFFER_API_KEY", "").strip()
MODUS = os.environ.get("MODUS", "post")  # "post" of "test" (enkel verbinding controleren)
# Video's die Boss NIET op TikTok wil (8 dec: wachten op de nieuwe video's)
OVERSLAAN = {"en-tip-06-ordering-materials.mp4"}


def http(url, data=None, method=None):
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, method=method or ("POST" if body else "GET"))
    req.add_header("Content-Type", "application/json")
    req.add_header("User-Agent", "ayb-tiktok-buffer")
    if url.startswith(("https://api.buffer.com", "https://uploads.buffer.com")):
        req.add_header("Authorization", f"Bearer {KEY}")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read().decode() or "null")
    except urllib.error.HTTPError as e:
        txt = e.read().decode(errors="replace")
        try:
            return e.code, json.loads(txt)
        except Exception:
            return e.code, {"raw": txt}


def gql(query, variables=None):
    code, res = http(API, {"query": query, "variables": variables or {}})
    if code != 200 or (isinstance(res, dict) and res.get("errors")):
        raise RuntimeError(f"Buffer API fout ({code}): {json.dumps(res)[:800]}")
    return res["data"]


def tiktok_kanaal():
    orgs = gql("query { account { organizations { id name } } }")["account"]["organizations"]
    for org in orgs:
        chans = gql("query($id: OrganizationId!) { channels(input: {organizationId: $id}) { id name service } }",
                    {"id": org["id"]})["channels"]
        for c in chans:
            if c["service"].lower() == "tiktok":
                return org["id"], c
    raise RuntimeError("Geen TikTok-kanaal gevonden in Buffer.")


def zoek_id(obj):
    if isinstance(obj, dict):
        for k in ("id", "assetId", "_id"):
            if isinstance(obj.get(k), str):
                return obj[k]
        for v in obj.values():
            r = zoek_id(v)
            if r:
                return r
    if isinstance(obj, list):
        for v in obj:
            r = zoek_id(v)
            if r:
                return r
    return None


def upload_video(org_id, url, naam):
    code, res = http(UPLOAD_URL, {"url": url, "metadata": {"name": naam, "organizationId": org_id}})
    print(f"  upload {naam}: HTTP {code} {json.dumps(res)[:300]}")
    if code not in (200, 201, 202):
        return None
    return zoek_id(res)


CREATE = """mutation($input: CreatePostInput!) {
  createPost(input: $input) {
    __typename
    ... on PostActionSuccess { post { id status dueAt } }
    ... on MutationError { message }
  }
}"""


def maak_post(kanaal_id, tekst, due_utc, video):
    inp = {"channelId": kanaal_id, "text": tekst, "schedulingType": "automatic",
           "mode": "customScheduled", "dueAt": due_utc, "assets": [{"video": video}]}
    return gql(CREATE, {"input": inp})["createPost"]


def main():
    if not KEY:
        sys.exit("BUFFER_API_KEY ontbreekt (GitHub Secrets).")
    org_id, kanaal = tiktok_kanaal()
    print(f"TikTok-kanaal gevonden: {kanaal['name']} ({kanaal['id']})")
    if MODUS == "test":
        print("Testmodus: verbinding werkt, er wordt niets gepost.")
        return

    log = json.load(open(LOG)) if os.path.exists(LOG) else {}
    _, planning = http(PLANNING_URL + f"?t={int(time.time())}")
    nu = datetime.now(timezone.utc)
    nieuw = 0
    for p in planning.get("posts", []):
        if p.get("goedgekeurd") is not True or p.get("bestand") in OVERSLAAN:
            continue
        sleutel = f"{p['datum']} {int(p['uur']):02d}u {p['bestand']}"
        if sleutel in log:
            continue
        lokaal = datetime.strptime(f"{p['datum']} {int(p['uur'])}", "%Y-%m-%d %H").replace(tzinfo=TZ)
        due = lokaal.astimezone(timezone.utc)
        if not (nu + timedelta(minutes=MIN_VOORSPRONG_MIN) <= due <= nu + timedelta(hours=VENSTER_UUR)):
            continue
        print(f"Inplannen: {sleutel}")
        due_s = due.strftime("%Y-%m-%dT%H:%M:%S.000Z")
        asset_id = upload_video(org_id, p["video_url"], p["bestand"])
        res = None
        if asset_id:
            for poging in range(8):  # video kan nog verwerkt worden
                try:
                    res = maak_post(kanaal["id"], p["caption"], due_s, {"id": asset_id})
                except RuntimeError as e:
                    res = {"message": str(e)}
                if res.get("post"):
                    break
                print(f"  poging {poging + 1}: {res.get('message')}")
                time.sleep(min(5 * 2 ** poging, 60))
        if not (res and res.get("post")):
            print("  terugval: video-URL rechtstreeks meegeven")
            res = maak_post(kanaal["id"], p["caption"], due_s, {"url": p["video_url"]})
        if not res.get("post"):
            raise RuntimeError(f"Inplannen mislukt voor {sleutel}: {res}")
        print(f"  OK: Buffer-post {res['post']['id']} om {res['post'].get('dueAt')}")
        log[sleutel] = {"buffer_post": res["post"]["id"], "due": due_s, "ingepland_op": nu.isoformat()}
        nieuw += 1
        json.dump(log, open(LOG, "w"), indent=1, ensure_ascii=False)
    print(f"Klaar: {nieuw} nieuwe TikTok-post(s) ingepland.")


if __name__ == "__main__":
    main()
