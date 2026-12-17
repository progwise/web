import base64, datetime as dt, json, os, sys, time, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from zoneinfo import ZoneInfo

state = Path("/state")
zone = ZoneInfo("Europe/Berlin")


class Status(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != "/status":
            return self.send_error(404)
        rows = {}
        for file in state.iterdir():
            if file.name.isdecimal() and not file.is_symlink():
                try:
                    stamp, status = file.read_text().split()
                except FileNotFoundError:
                    continue
                if stamp == file.name and status in ("started", "verified", "failed"):
                    rows[stamp] = status
        data = json.dumps(rows).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def read_status():
    with urllib.request.urlopen("http://status:8080/status", timeout=8) as response:
        return {int(k): v for k, v in json.load(response).items()}


def send(subject, body, sandbox=False):
    def secret(name):
        return Path("/run/secrets/" + name).read_bytes().strip()

    auth = base64.b64encode(secret("key") + b":" + secret("secret")).decode()
    data = {
        "SandboxMode": sandbox,
        "Messages": [
            {
                "From": {
                    "Email": os.environ["MAILJET_FROM"],
                    "Name": "Progwise backups",
                },
                "To": [{"Email": os.environ["ALERT_TO"]}],
                "Subject": "[progwise.net] " + subject,
                "TextPart": body,
                "TrackOpens": "disabled",
                "TrackClicks": "disabled",
            }
        ],
    }
    req = urllib.request.Request(
        "https://api.mailjet.com/v3.1/send",
        json.dumps(data).encode(),
        {"Authorization": "Basic " + auth, "Content-Type": "application/json"},
    )

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None

    opener = urllib.request.build_opener(NoRedirect())
    with opener.open(req, timeout=15) as result:
        if json.load(result)["Messages"][0]["Status"] != "success":
            raise ValueError("Mailjet did not accept message")


def alerts(now, rows, sent):
    start = now.replace(hour=4, minute=17, second=0, microsecond=0)
    in_grace = start <= now < start + dt.timedelta(minutes=30)
    if now < start + dt.timedelta(minutes=30):
        start -= dt.timedelta(days=1)

    def ts(stamp):
        return dt.datetime.fromtimestamp(stamp, zone).strftime("%Y-%m-%d %H:%M %Z")

    latest = max(
        [sent.get("latest", 0)]
        + [k for k, v in rows.items() if v == "verified" and k <= now.timestamp()]
    )
    sent["latest"] = latest
    last = ts(latest) if latest else "unknown"
    detail = (
        "Last verified R2 upload: "
        + last
        + ".\nCheck the worker cron job, progwise-prod logs, "
        "disk space and R2 access. Verify a fresh encrypted upload before closing the incident."
    )
    day = str(start.date())
    for stamp, status in sorted(rows.items()):
        if (
            status != "failed"
            or stamp < now.timestamp() - 86400
            or stamp > now.timestamp()
        ):
            continue
        key = "failed-" + str(stamp)
        if key not in sent:
            yield key, "Booking backup failed", "The backup started at " + ts(
                stamp
            ) + " and failed during snapshot, encryption, upload or verification.\n" + detail
    if in_grace:
        return
    key = "missing-" + day
    if (
        latest < start.timestamp()
        and key not in sent
        and not any(
            k.startswith("failed-") and int(k[7:]) >= start.timestamp() for k in sent
        )
        and not any(k >= start.timestamp() and v == "failed" for k, v in rows.items())
    ):
        yield key, "Booking backup overdue", "No verified R2 upload was reported for the run scheduled at " + ts(
            start.timestamp()
        ) + ". The job may have been skipped, stalled or lost contact with the monitor.\n" + detail


def check(now, rows, sent, deliver):
    for key, subject, body in alerts(now, rows, sent):
        deliver(subject, body)
        sent[key] = int(now.timestamp())
        if deliver is send:
            print("Accepted by Mailjet:", key, flush=True)
        break  # Persist acceptance before processing another incident.
    return {
        k: v
        for k, v in sent.items()
        if k == "latest" or v > now.timestamp() - 7 * 86400
    }


def watch():
    path = state / "sent.json"
    while True:
        try:
            sent = json.loads(path.read_text()) if path.exists() else {}
            try:
                rows = read_status()
            except Exception as e:
                print("Status unavailable", type(e).__name__, flush=True)
                rows = {}
            updated = check(dt.datetime.now(zone), rows, sent, send)
            if not path.exists() or json.loads(path.read_text()) != updated:
                tmp = state / "new.json"
                tmp.write_text(json.dumps(updated))
                tmp.replace(path)
        except Exception as e:
            print(
                "Monitor error, retrying",
                type(e).__name__,
                getattr(e, "code", ""),
                flush=True,
            )
        time.sleep(60)


if __name__ == "__main__":
    os.umask(0o077)
    if sys.argv[1] == "status":
        HTTPServer(("", 8080), Status).serve_forever()
    elif sys.argv[1] == "watch":
        watch()
