"""Seed the Legal FE L3-4 (fold-ins) walk on the shared local API (:8000). Placeholder accounts only.

Signs up a founder over the real signup, verify and onboarding routes, invites two team members, a legal
advisor and a mentor (the denied role), and a founder of a second workspace. Names the team members, uploads a
PDF and creates a document to link, adds one filing owned by the second team member and then removes that member
(so the walk sees "Former member"). Verification and invitation tokens are read from the API's console mail log.

Run with the API's own virtualenv (httpx, reportlab):
    WALK_DIR=<scratch dir> $(cd cofoundaz-api && poetry env info -p)/bin/python seed.py
walk-accounts.json is written to WALK_DIR and never committed.
"""

import io
import json
import os
import re
import secrets
import subprocess
import time
import uuid

import httpx
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas

B = "http://127.0.0.1:8000"
OUT = os.environ.get("WALK_DIR", ".")
TAG = os.environ.get("WALK_TAG", "l34walk")


def pdf(text):
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=A4)
    c.drawString(40, 800, text)
    c.showPage()
    c.save()
    return buf.getvalue()


def logtoken(email, since):
    for _ in range(30):
        out = subprocess.run(["docker", "logs", "--since", since, "cofoundaz-api_api"], capture_output=True, text=True)
        txt = out.stdout + out.stderr
        idx = txt.rfind(email)
        if idx >= 0:
            m = re.compile(r"/(?:verify-email|invite)/([A-Za-z0-9_\-\.]+)|<code>([^<]+)</code>|token=([A-Za-z0-9_\-\.]+)").search(txt, idx)
            if m:
                return m.group(1) or m.group(2) or m.group(3)
        time.sleep(0.5)
    raise SystemExit(f"no token for {email}")


def since_now():
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 2))


def signup(c, email, pw):
    since = since_now()
    r = c.post("/api/v1/auth/signup", json={"email": email, "password": pw, "accepted_terms": True})
    assert r.status_code == 201, r.text
    r = c.post("/api/v1/auth/verify", json={"token": logtoken(email, since)})
    assert r.status_code == 200, r.text
    tok = c.post("/api/v1/auth/login", json={"email": email, "password": pw}).json()["data"]["access_token"]
    return {"Authorization": "Bearer " + tok}


acct = {}


def mk(role):
    e = f"delivered+{TAG}-{role}-{uuid.uuid4().hex[:6]}@resend.dev"
    p = f"Walk-{secrets.token_hex(6)}-9"
    acct[role] = {"email": e, "password": p}
    return e, p


def onboard(c, a, name):
    c.get("/api/v1/onboarding/state", headers=a)
    for body in [
        {"step": 1, "full_name": f"Placeholder {name}"},
        {"step": 2, "name": f"Placeholder {name} Co", "description": "Placeholder: an app that helps market traders restock"},
        {"step": 3, "industry": "Retail", "business_model": "b2b", "stage": "idea"},
        {"step": 4, "goals": ["Grow revenue"], "notes": "Placeholder notes."},
    ]:
        r = c.patch("/api/v1/onboarding/state", headers=a, json=body)
        assert r.status_code == 200, r.text


with httpx.Client(base_url=B, timeout=30) as c:
    fe, fp = mk("founder")
    a = signup(c, fe, fp)
    onboard(c, a, "Founder")
    roles = ["team_member", "team_member2", "legal_advisor", "mentor"]
    emails = {r: mk(r) for r in roles}
    since = since_now()
    invites = [{"email": e, "role": "team_member" if r.startswith("team_member") else r} for r, (e, _) in emails.items()]
    r = c.post("/api/v1/onboarding/invites", headers=a, json={"invites": invites})
    assert r.status_code == 200, r.text
    auths = {}
    for role, (e, p) in emails.items():
        t = logtoken(e, since)
        ra = signup(c, e, p)
        r = c.post("/api/v1/invitations/accept", json={"token": t}, headers=ra)
        assert r.status_code == 200, r.text
        auths[role] = ra
    for role, name in [("team_member", "Placeholder Teammate"), ("team_member2", "Placeholder Leaver")]:
        r = c.patch("/api/v1/auth/me", headers=auths[role], json={"full_name": name})
        assert r.status_code == 200, r.text
    r = c.post("/api/v1/onboarding/complete", headers=a)
    assert r.status_code == 200, r.text
    me = c.get("/api/v1/auth/me", headers=a).json()["data"]
    acct["workspace_id"] = me["active_workspace_id"]
    a["X-Workspace-Id"] = acct["workspace_id"]
    members = c.get("/api/v1/team/members", headers=a).json()["data"]
    ids = {m["email"]: m["user_id"] for m in members}
    for role in ["founder", *roles]:
        acct[role]["user_id"] = ids[acct[role]["email"]]

    # Something to link: an uploaded PDF and a rich document.
    r = c.post("/api/v1/documents/files", headers=a, files={"file": ("cac-form-7.pdf", io.BytesIO(pdf("CAC form 7 placeholder")), "application/pdf")}, data={"folder": "Legal"})
    assert r.status_code == 201, r.text
    r = c.post(
        "/api/v1/documents/templates/nda/instantiate",
        headers=a,
        json={"title": "Board resolution", "values": {"disclosing_party": "Placeholder Startup Ltd", "receiving_party": "Example Partner Inc", "effective_date": "2026-12-17", "purpose": "an example", "term_years": "2"}},
    )
    assert r.status_code == 201, r.text

    # A filing whose owner then leaves: the walk checks "Former member".
    # One per walk width ("desk" for 1440, "phone" for 375), so each run starts from a former owner.
    for run in ("desk", "phone"):
        r = c.post("/api/v1/legal/compliance-items", headers=a, json={"title": f"PAYE remittance {run}", "authority": "FIRS", "due_on": "2027-02-10", "recurrence": "none", "owner_id": acct["team_member2"]["user_id"]})
        assert r.status_code in (200, 201), r.text
    r = c.delete(f"/api/v1/team/members/{acct['team_member2']['user_id']}", headers=a)
    assert r.status_code in (200, 204), r.text

    xe, xp = mk("other_founder")
    xa = signup(c, xe, xp)
    onboard(c, xa, "Other")
    assert c.post("/api/v1/onboarding/complete", headers=xa).status_code == 200

with open(os.path.join(OUT, "walk-accounts.json"), "w") as fh:
    fh.write(json.dumps(acct, indent=1))
print("seeded", acct["workspace_id"])
