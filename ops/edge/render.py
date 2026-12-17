"""Render Nginx config from the selected Docker overlay's IPv4 CIDR."""

import ipaddress
from pathlib import Path
import sys

if len(sys.argv) != 2:
    raise SystemExit("Pass one IPv4 network")
net = ipaddress.IPv4Network(sys.argv[1])
if not net.is_private or net.is_loopback or net.is_link_local or net.is_reserved:
    raise SystemExit("Expected a private Docker overlay subnet")
print(
    Path(__file__)
    .with_name("nginx.conf.in")
    .read_text()
    .replace("@EDGE_CIDR@", str(net)),
    end="",
)
