#!/usr/bin/env python3
"""Build canonical metadata, JSON-LD, robots.txt and sitemap for GitHub Pages."""
import json, re, sys
from pathlib import Path
from html import unescape

base = (sys.argv[1] if len(sys.argv) > 1 else "").strip().rstrip("/")
if not base.startswith("https://"):
    raise SystemExit("A valid HTTPS Pages base URL is required; refusing placeholder URLs.")

def meta_value(doc, key):
    pattern = r'<meta\s+name=["\']' + re.escape(key) + r'["\']\s+content=["\']([^"\']*)'
    match = re.search(pattern, doc, re.I)
    return unescape(match.group(1)) if match else ""

urls = []
for file in sorted(Path(".").glob("*.html")):
    doc = file.read_text(encoding="utf-8")
    if re.search(r'<meta[^>]+name=["\']robots["\'][^>]+content=["\'][^"\']*noindex', doc, re.I):
        continue
    canonical = base + ("/" if file.name == "index.html" else "/" + file.name)
    title_match = re.search(r"<title>(.*?)</title>", doc, re.I | re.S)
    title = unescape(re.sub(r"\s+", " ", title_match.group(1)).strip()) if title_match else "Global Knowledge Exchange"
    description = meta_value(doc, "description") or "Global Knowledge Exchange — A platform for the world's independent voices."
    tags = f"""
<link rel="canonical" href="{canonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="GLOBAL KNOWLEDGE EXCHANGE">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{description}">"""
    if 'rel="canonical"' not in doc:
        doc = doc.replace("</head>", tags + "\n</head>", 1)
    schema = {
        "@context": "https://schema.org",
        "@type": "Organization",
        "name": "Global Knowledge Exchange",
        "description": "A platform for the world's independent voices.",
        "url": base,
        "foundingLocation": {"@type": "Place", "name": "Lagos, Nigeria"},
        "founder": {
            "@type": "Person",
            "name": "Sunday Okekwu",
            "sameAs": ["https://orcid.org/0009-0008-1211-1177"]
        }
    }
    jsonld = '<script type="application/ld+json">' + json.dumps(schema, ensure_ascii=False) + "</script>"
    if "application/ld+json" not in doc:
        doc = doc.replace("</head>", jsonld + "\n</head>", 1)
    file.write_text(doc, encoding="utf-8")
    urls.append(canonical)

sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
sitemap += "".join("  <url><loc>" + url + "</loc></url>\n" for url in urls)
sitemap += "</urlset>\n"
Path("sitemap.xml").write_text(sitemap, encoding="utf-8")
Path("robots.txt").write_text("User-agent: *\nAllow: /\nSitemap: " + base + "/sitemap.xml\n", encoding="utf-8")
print("Generated canonical metadata, structured data, robots.txt and sitemap.xml for", len(urls), "public pages.")
