"""Seed the Legal slice 3 FE walk on the shared local API (:8000). Placeholder accounts only.

Signs up a founder over the real signup, verify and onboarding routes, invites a team member, a
legal advisor and a mentor (the denied role), and a founder of a second workspace. Writes the
contract fixtures (a text PDF NDA, a DOCX, a text-free "scanned" PDF, an over-long PDF, a CSV) to
WALK_DIR. Verification and invitation tokens are read from the API's console mail log.

Run with the API's own virtualenv (httpx, reportlab, python-docx):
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
from docx import Document as DocxDocument
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas

B = "http://127.0.0.1:8000"
OUT = os.environ.get("WALK_DIR", ".")
TAG = os.environ.get("WALK_TAG", "l3walk")

NDA = [
    "MUTUAL NON-DISCLOSURE AGREEMENT",
    "This agreement is made between Placeholder Startup Ltd (the Company) and Example Partner Inc (the Partner).",
    "1. Purpose. The parties will share information to evaluate a possible pilot.",
    "2. Term. The obligations in this agreement survive in perpetuity and may not be terminated by the Company.",
    "3. Remedies. The Company shall indemnify the Partner for all losses of any kind arising from any disclosure, without limit.",
    "4. Non-solicitation. The Company shall not hire any person who has worked with the Partner for five years after this agreement ends.",
    "5. Governing law. This agreement is governed by the laws of England and Wales.",
]


def pdf(lines, pages=1):
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=A4)
    for _ in range(pages):
        y = 800
        for line in lines:
            words, row = line.split(), ""
            for w in words:
                if len(row) + len(w) > 90:
                    c.drawString(40, y, row)
                    y -= 14
                    row = ""
                row = f"{row} {w}".strip()
            c.drawString(40, y, row)
            y -= 20
            if y < 60:
                c.showPage()
                y = 800
        c.showPage()
    c.save()
    return buf.getvalue()


def blank_pdf():
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=A4)
    c.rect(40, 400, 300, 200)
    c.showPage()
    c.save()
    return buf.getvalue()


def docx(lines):
    d = DocxDocument()
    for line in lines:
        d.add_paragraph(line)
    t = d.add_table(rows=2, cols=2)
    for i, (a, b) in enumerate([("Fee", "NGN 500,000 per month"), ("Payment", "Net 60")]):
        t.rows[i].cells[0].text, t.rows[i].cells[1].text = a, b
    buf = io.BytesIO()
    d.save(buf)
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
    roles = ["team_member", "legal_advisor", "mentor"]
    emails = {r: mk(r) for r in roles}
    since = since_now()
    r = c.post("/api/v1/onboarding/invites", headers=a, json={"invites": [{"email": e, "role": r} for r, (e, _) in emails.items()]})
    assert r.status_code == 200, r.text
    for role, (e, p) in emails.items():
        t = logtoken(e, since)
        ra = signup(c, e, p)
        r = c.post("/api/v1/invitations/accept", json={"token": t}, headers=ra)
        assert r.status_code == 200, r.text
    r = c.post("/api/v1/onboarding/complete", headers=a)
    assert r.status_code == 200, r.text
    me = c.get("/api/v1/auth/me", headers=a).json()["data"]
    acct["workspace_id"] = me["active_workspace_id"]
    a["X-Workspace-Id"] = acct["workspace_id"]
    members = c.get("/api/v1/team/members", headers=a).json()["data"]
    acct["advisor_user_id"] = next(m["user_id"] for m in members if m["role"] == "legal_advisor")

    # A founder of another workspace, for the cross-tenant 404.
    xe, xp = mk("other_founder")
    xa = signup(c, xe, xp)
    onboard(c, xa, "Other")
    assert c.post("/api/v1/onboarding/complete", headers=xa).status_code == 200

files = {
    "partner-nda.pdf": pdf(NDA),
    "supplier-agreement.docx": docx(NDA),
    "scanned-contract.pdf": blank_pdf(),
    "very-long-contract.pdf": pdf(NDA, pages=90),
    "linked-nda.pdf": pdf(NDA + ["6. Notices. Notices go to the addresses above."]),
    "numbers.csv": b"a,b\n1,2\n",
}
for name, data in files.items():
    with open(os.path.join(OUT, name), "wb") as fh:
        fh.write(data)
with open(os.path.join(OUT, "walk-accounts.json"), "w") as fh:
    fh.write(json.dumps(acct, indent=1))
print("seeded", acct["workspace_id"])
