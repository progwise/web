"""Check rendered links in every page, including Markdown and Astro templates."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

SITE = "https://www.progwise.net"


class PageLinks(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.errors = []

    def handle_starttag(self, tag, attributes):
        if tag != "a":
            return
        attrs = dict(attributes)
        href = attrs.get("href")
        if not href:
            return
        url = urlsplit(urljoin(SITE + "/", href))
        if url.scheme not in ("http", "https"):
            return
        if url.scheme == "https" and url.hostname == "www.progwise.net" and url.port in (None, 443):
            return
        if attrs.get("target") != "_blank" or "noopener" not in (attrs.get("rel") or "").split():
            self.errors.append(f"{self.path}:{self.getpos()[0]}: {href}")


pages = sorted(Path("dist").rglob("*.html"))
if not pages:
    raise SystemExit("Build the site before checking external links.")
errors = []
for page in pages:
    parser = PageLinks(page)
    parser.feed(page.read_text(encoding="utf-8"))
    parser.close()
    errors.extend(parser.errors)
if errors:
    raise SystemExit("External links missing target=_blank or rel=noopener:\n" + "\n".join(errors))
print(f"Verified external links on {len(pages)} pages.")
