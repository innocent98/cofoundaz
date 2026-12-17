"""Top-up for a walk re-run without new signups (signup is rate-limited per IP, 1 hour).

Renames the seeded "PAYE remittance" filing to "PAYE remittance desk" (owner kept), re-invites the removed second
team member, assigns them a "PAYE remittance {WALK_RUN}" filing (default "phone"), and removes them again, so both walk widths start from a
"Former member" filing. Run like seed.py, after it.
"""

import json
import os
import re
import subprocess
import time

import httpx

B = "http://127.0.0.1:8000"
OUT = os.environ.get("WALK_DIR", ".")
acct = json.load(open(os.path.join(OUT, "walk-accounts.json")))
RUN = os.environ.get("WALK_RUN", "phone")  # the walk run name the new filing is for


def login(c, role):
    tok = c.post("/api/v1/auth/login", json={"email": acct[role]["email"], "password": acct[role]["password"]}).json()["data"]["access_token"]
    return {"Authorization": "Bearer " + tok, "X-Workspace-Id": acct["workspace_id"]}


def token(email, since):
    for _ in range(30):
        out = subprocess.run(["docker", "logs", "--since", since, "cofoundaz-api_api"], capture_output=True, text=True)
        txt = out.stdout + out.stderr
        idx = txt.rfind(email)
        if idx >= 0:
            m = re.compile(r"/invite/([A-Za-z0-9_\-\.]+)|token=([A-Za-z0-9_\-\.]+)").search(txt, idx)
            if m:
                return m.group(1) or m.group(2)
        time.sleep(0.5)
    raise SystemExit(f"no token for {email}")


with httpx.Client(base_url=B, timeout=30) as c:
    a = login(c, "founder")
    items = c.get("/api/v1/legal/compliance-items", headers=a).json()["data"]["compliance_items"]
    for i in items:
        if i["title"] == "PAYE remittance":
            assert c.patch(f"/api/v1/legal/compliance-items/{i['id']}", headers=a, json={"title": "PAYE remittance desk"}).status_code == 200
    since = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 2))
    r = c.post("/api/v1/team/invitations", headers=a, json={"invites": [{"email": acct["team_member2"]["email"], "role": "team_member"}]})
    assert r.status_code == 200, r.text
    t = token(acct["team_member2"]["email"], since)
    leaver = {"Authorization": login(c, "team_member2")["Authorization"]}
    r = c.post("/api/v1/invitations/accept", json={"token": t}, headers=leaver)
    assert r.status_code == 200, r.text
    r = c.post("/api/v1/legal/compliance-items", headers=a, json={"title": f"PAYE remittance {RUN}", "authority": "FIRS", "due_on": "2027-02-10", "recurrence": "none", "owner_id": acct["team_member2"]["user_id"]})
    assert r.status_code in (200, 201), r.text
    r = c.delete(f"/api/v1/team/members/{acct['team_member2']['user_id']}", headers=a)
    assert r.status_code in (200, 204), r.text
print("ok")
