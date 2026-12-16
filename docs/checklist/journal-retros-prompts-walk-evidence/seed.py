import json, re, subprocess, sys, uuid, secrets, time
import httpx
B = "http://127.0.0.1:8000"
def logtoken(email, since):
    for _ in range(20):
        out = subprocess.run(["docker","logs","--since",since,"cofoundaz-api_api"],capture_output=True,text=True)
        txt = out.stdout + out.stderr
        idx = txt.rfind(email)
        if idx >= 0:
            m = re.compile(r"/(?:verify-email|invite)/([A-Za-z0-9_\-\.]+)|<code>([^<]+)</code>|token=([A-Za-z0-9_\-\.]+)").search(txt, idx)
            if m: return m.group(1) or m.group(2) or m.group(3)
        time.sleep(0.5)
    raise SystemExit(f"no token for {email}")
def signup(c, email, pw):
    since = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time()-2))
    r = c.post("/api/v1/auth/signup", json={"email": email, "password": pw, "accepted_terms": True}); assert r.status_code == 201, r.text
    r = c.post("/api/v1/auth/verify", json={"token": logtoken(email, since)}); assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + c.post("/api/v1/auth/login", json={"email": email, "password": pw}).json()["data"]["access_token"]}
acct = {}
def mk(role):
    e = f"delivered+jrwalk-{role}-{uuid.uuid4().hex[:6]}@resend.dev"; p = f"Walk-{secrets.token_hex(6)}-9"; acct[role] = {"email": e, "password": p}; return e, p
with httpx.Client(base_url=B, timeout=30) as c:
    fe, fp = mk("founder"); a = signup(c, fe, fp)
    c.get("/api/v1/onboarding/state", headers=a)
    for body in [{"step": 1, "full_name": "Placeholder Founder"},
                 {"step": 2, "name": "Placeholder Co", "description": "Placeholder: an app that helps market traders restock without wasted trips"},
                 {"step": 3, "industry": "Retail", "business_model": "b2b", "stage": "idea"},
                 {"step": 4, "goals": ["Grow revenue"], "notes": "Placeholder notes."}]:
        r = c.patch("/api/v1/onboarding/state", headers=a, json=body); assert r.status_code == 200, r.text
    roles = ["team_member", "mentor"]
    emails = {r: mk(r) for r in roles}
    since = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time()-2))
    r = c.post("/api/v1/onboarding/invites", headers=a, json={"invites": [{"email": e, "role": r} for r, (e, _) in emails.items()]}); assert r.status_code == 200, r.text
    for role, (e, p) in emails.items():
        t = logtoken(e, since); ra = signup(c, e, p)
        r = c.post("/api/v1/invitations/accept", json={"token": t}, headers=ra); assert r.status_code == 200, r.text
    r = c.post("/api/v1/onboarding/complete", headers=a); assert r.status_code == 200, r.text
    me = c.get("/api/v1/auth/me", headers=a).json()["data"]; acct["workspace_id"] = me.get("active_workspace_id")
    a["X-Workspace-Id"] = acct["workspace_id"]
    t = c.get("/api/v1/roadmap/templates", headers=a).json()["data"]
    tid = (t if isinstance(t, list) else t.get("templates", t.get("items")))[0]["id"]
    r = c.post(f"/api/v1/roadmap/templates/{tid}/apply", headers=a); assert r.status_code in (200,201), r.text
    rm = c.get("/api/v1/roadmap", headers=a).json()["data"]
    ms = [m for ph in rm["phases"] for m in ph["milestones"]]
    acct["milestones"] = [{"id": m["id"], "title": m["title"]} for m in ms[:3]]
    for m in ms[:2]:
        r = c.patch(f"/api/v1/roadmap/milestones/{m['id']}", headers=a, json={"status": "done"}); assert r.status_code == 200, r.text
    print(c.get("/api/v1/journal/retros/offers", headers=a).json())
open("walk-accounts.json","w").write(json.dumps(acct, indent=1))
print("seeded")
