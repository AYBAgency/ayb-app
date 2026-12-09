# Laatste builds in App Store Connect: verwerking, TestFlight-status en exportverklaring.
# Met FIX=1: ontbrekende exportverklaring invullen (de app gebruikt alleen standaard-HTTPS).
import os, time, json, jwt, requests
kid, iss, key = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID'], os.environ['ASC_KEY_P8']
APP = '6844252915'
tok = jwt.encode({'iss': iss, 'iat': int(time.time()), 'exp': int(time.time()) + 900, 'aud': 'appstoreconnect-v1'}, key, algorithm='ES256', headers={'kid': kid, 'typ': 'JWT'})
H = {'Authorization': f'Bearer {tok}'}
api = lambda p, **kw: requests.request(kw.pop('method', 'GET'), 'https://api.appstoreconnect.apple.com' + p, headers={**H, 'Content-Type': 'application/json'}, **kw)
r = api(f'/v1/builds?filter[app]={APP}&sort=-uploadedDate&limit=6&include=buildBetaDetail')
r.raise_for_status(); d = r.json()
det = {x['id']: x['attributes'] for x in d.get('included', []) if x['type'] == 'buildBetaDetails'}
for b in d['data']:
    a = b['attributes']; rel = ((b.get('relationships') or {}).get('buildBetaDetail') or {}).get('data') or {}; bd = det.get(rel.get('id'), {})
    if not bd:
        x = api(f"/v1/builds/{b['id']}/buildBetaDetail"); bd = (x.json().get('data') or {}).get('attributes', {}) if x.ok else {'fout': x.status_code}
    print(f"build {a['version']}: verwerking={a['processingState']} geupload={a['uploadedDate']} verlopen={a['expired']} export={a.get('usesNonExemptEncryption')} intern={bd.get('internalBuildState')} extern={bd.get('externalBuildState')}")
    if os.environ.get('FIX') == '1' and a['processingState'] == 'VALID' and a.get('usesNonExemptEncryption') is None:
        p = api(f"/v1/builds/{b['id']}", method='PATCH', data=json.dumps({'data': {'type': 'builds', 'id': b['id'], 'attributes': {'usesNonExemptEncryption': False}}}))
        print('  exportverklaring ingevuld:', p.status_code, p.text[:200])
g = api(f'/v1/apps/{APP}/betaGroups?fields[betaGroups]=name,isInternalGroup,hasAccessToAllBuilds')
for x in g.json().get('data', []): print('groep', x['attributes'])
