"""Bootstrap a new private instance. Never print tokens or passwords."""
import json
import os
from pathlib import Path
import secrets
from urllib.request import Request, urlopen

os.umask(0o077)
password = Path("admin-password")
if not password.exists():
    with password.open("x") as f:
        f.write(secrets.token_urlsafe(27) + "\n")

def post(route, data, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request("http://127.0.0.1:3344/api/" + route, json.dumps(data).encode(), headers)
    with urlopen(req, timeout=10) as res:
        return json.loads(res.read() or b"{}")

def login(key):
    return post("auth/login", {"username": "admin", "password": key})

key = password.read_text().strip()
if not Path(".initialized").exists():
    auth = login("umami")
    post("me/password", {"currentPassword": "umami", "newPassword": key}, auth["token"])
    Path(".initialized").touch()

token = login(key)["token"]
if not Path("site.env").exists():
    site = post("websites", {"name": "Progwise", "domain": "www.progwise.net"}, token)
    Path("site.env").write_text("UMAMI_WEBSITE_ID=" + site["id"] + "\n")
print("Umami login and website configured")
