import datetime as dt
from watch import check, zone

for date in ["2026-12-17", "2027-03-28", "2027-10-31"]:
    t = dt.datetime.fromisoformat(date + "T04:17").replace(tzinfo=zone)
    stamp = int(t.timestamp())
    history = {"latest": int((t - dt.timedelta(days=1)).timestamp())}
    received = []

    def mock(subject, body):
        received.append(subject)

    def tick(minutes, rows, dest=mock):
        global history
        history = check(t + dt.timedelta(minutes=minutes), rows, history, dest)

    tick(29, {})
    assert not received
    tick(30, {})
    tick(31, {})
    assert received == ["Booking backup overdue"]
    tick(32, {stamp: "verified"})
    tick(33, {})
    assert len(received) == 1

    def fail(*args):
        raise OSError()

    try:
        tick(34, {stamp + 1: "failed"}, fail)
    except OSError:
        pass
    else:
        raise AssertionError()
    tick(35, {stamp + 1: "failed"})
    tick(36, {stamp + 1: "failed"})
    assert received == ["Booking backup overdue", "Booking backup failed"]
    history = {}
    received.clear()
    tick(1, {stamp: "started"})
    tick(2, {stamp: "failed"})
    tick(32, {stamp: "failed"})
    tick(33, {})
    assert received == ["Booking backup failed"]
    received.clear()
    tick(33, {stamp: "verified"})
    tick(34, {})
    assert not received
print("Timing, failures, retries, deduplication, success and DST checks passed")
