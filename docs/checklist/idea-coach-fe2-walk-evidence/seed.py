"""FE 2 walk seed (scratch API on :8012). Placeholder data only; accounts are generated per run and never committed.

A: founder + team member + mentor, onboarded (stage idea).   B: a founder left on the last onboarding step (the offer).
C: a founder, onboarded (used for "Not now" and the 409 STAGE_ALREADY_CHANGED walk).
"""
import json, re, sys, uuid, secrets
from pathlib import Path
import httpx
S = Path(sys.argv[1]); MAIL = S / "mail"
TOK = re.compile(r"/(?:verify-email|reset-password|invite)/([A-Za-z0-9_\-]+)|<code>([^<]+)</code>")
def tok(email, subj):
    for f in sorted(MAIL.glob("*.json"), reverse=True):
        d = json.loads(f.read_text())
        if d["to"].lower() == email.lower() and subj.lower() in d["subject"].lower():
            m = TOK.search(d["html"])
            if m: return m.group(1) or m.group(2)
    raise SystemExit(f"no mail for {email} {subj}")
def signup(c, email, pw):
    assert c.post("/api/v1/auth/signup", json={"email": email, "password": pw, "accepted_terms": True}).status_code == 201
    assert c.post("/api/v1/auth/verify", json={"token": tok(email, "Verify")}).status_code == 200
    return {"Authorization": "Bearer " + c.post("/api/v1/auth/login", json={"email": email, "password": pw}).json()["data"]["access_token"]}
def onboard(c, a, steps=4):
    c.get("/api/v1/onboarding/state", headers=a)
    for body in [{"step": 1, "full_name": "Placeholder Founder"},
                 {"step": 2, "name": "Placeholder Co", "description": "Placeholder: an app that helps market traders restock without wasted trips"},
                 {"step": 3, "industry": "Retail", "business_model": "b2b", "stage": "idea"},
                 {"step": 4, "goals": ["Grow revenue"], "notes": "Placeholder notes: suppliers rarely confirm stock."}][:steps]:
        r = c.patch("/api/v1/onboarding/state", headers=a, json=body); assert r.status_code == 200, r.text
acct = {}
with httpx.Client(base_url="http://127.0.0.1:8012", timeout=30) as c:
    def mk(role):
        e = f"delivered+fe2walk-{role}-{uuid.uuid4().hex[:6]}@resend.dev"; p = f"Walk-{secrets.token_hex(6)}-9"; acct[role] = {"email": e, "password": p}; return e, p
    fe, fp = mk("founder"); a = signup(c, fe, fp); onboard(c, a)
    emails = {r: mk(r) for r in ["team_member", "mentor"]}
    r = c.post("/api/v1/onboarding/invites", headers=a, json={"invites": [{"email": e, "role": r} for r, (e, _) in emails.items()]}); assert r.status_code == 200, r.text
    for role, (e, p) in emails.items():
        t = tok(e, "invited"); ra = signup(c, e, p)
        assert c.post("/api/v1/invitations/accept", json={"token": t}, headers=ra).status_code == 200
    assert c.post("/api/v1/onboarding/complete", headers=a).status_code == 200
    # Open the brief before anyone logs in: the login lands on the dashboard, which builds today's
    # mission, and the nudge needs a brief to exist (guide §20).
    me = c.get("/api/v1/auth/me", headers=a).json()["data"]
    assert c.get("/api/v1/idea-brief", headers={**a, "X-Workspace-Id": me["active_workspace_id"]}).status_code == 200
    # B: every step saved, not completed; the UI finishes it ("Do it later") and must land on the coach offer.
    b = signup(c, *mk("founder_b")); onboard(c, b)
    c.patch("/api/v1/onboarding/state", headers=b, json={"step": 5})
    # C: onboarded founder, no team.
    cc = signup(c, *mk("founder_c")); onboard(c, cc); assert c.post("/api/v1/onboarding/complete", headers=cc).status_code == 200
(S / "walk-accounts.json").write_text(json.dumps(acct, indent=1))
print("seeded", list(acct))
