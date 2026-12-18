"""Re-walk top-up: invite the seed's removed second team member back as an accountant (a second denied role),
without a new signup. Writes `accountant` into walk-accounts.json. Run with the API venv after the L3-4 seed."""

import json
import os
import re
import subprocess
import time

import httpx

B = "http://127.0.0.1:8000"
P = os.path.join(os.environ.get("WALK_DIR", "."), "walk-accounts.json")
acct = json.load(open(P))


def login(c, role):
    return c.post("/api/v1/auth/login", json={"email": acct[role]["email"], "password": acct[role]["password"]}).json()["data"]["access_token"]


with httpx.Client(base_url=B, timeout=30) as c:
    a = {"Authorization": "Bearer " + login(c, "founder"), "X-Workspace-Id": acct["workspace_id"]}
    since = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 2))
    email = acct["team_member2"]["email"]
    r = c.post("/api/v1/team/invitations", headers=a, json={"invites": [{"email": email, "role": "accountant"}]})
    assert r.status_code == 200, r.text
    tok = None
    for _ in range(30):
        out = subprocess.run(["docker", "logs", "--since", since, "cofoundaz-api_api"], capture_output=True, text=True)
        txt = out.stdout + out.stderr
        i = txt.rfind(email)
        m = re.compile(r"/invite/([A-Za-z0-9_\-\.]+)|token=([A-Za-z0-9_\-\.]+)").search(txt, i) if i >= 0 else None
        if m:
            tok = m.group(1) or m.group(2)
            break
        time.sleep(0.5)
    assert tok, "no invite token"
    r = c.post("/api/v1/invitations/accept", json={"token": tok}, headers={"Authorization": "Bearer " + login(c, "team_member2")})
    assert r.status_code == 200, r.text
acct["accountant"] = acct["team_member2"]
json.dump(acct, open(P, "w"), indent=1)
print("ok")
