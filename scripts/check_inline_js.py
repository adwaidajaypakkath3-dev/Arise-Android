#!/usr/bin/env python3
"""Extract inline JavaScript from the app HTML and syntax-check each script."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import tempfile
import sys

class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_script = False
        self.external = False
        self.parts = []
        self.current = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "script":
            self.in_script = True
            self.external = any(k.lower() == "src" for k, _ in attrs)
            self.current = []

    def handle_data(self, data):
        if self.in_script and not self.external:
            self.current.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.in_script:
            if "".join(self.current).strip():
                self.parts.append("".join(self.current))
            self.in_script = False
            self.external = False

html = Path("app/src/main/assets/index.html")
if not html.is_file():
    sys.exit("FAIL: app HTML not found")
parser = Scripts()
parser.feed(html.read_text(encoding="utf-8"))
if not parser.parts:
    sys.exit("FAIL: no inline JavaScript found")
with tempfile.TemporaryDirectory() as tmp:
    for index, source in enumerate(parser.parts, 1):
        path = Path(tmp) / f"inline-{index}.js"
        path.write_text(source, encoding="utf-8")
        result = subprocess.run(["node", "--check", str(path)], text=True, capture_output=True)
        if result.returncode:
            print(f"FAIL: inline script {index}")
            print(result.stderr)
            sys.exit(result.returncode)
print(f"PASS: {len(parser.parts)} inline JavaScript blocks passed Node syntax checks")
