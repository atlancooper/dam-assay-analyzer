"""
Builds a single self-contained, zero-dependency, offline-ready HTML application
(DAM_Analyzer.html) from the modular files in src/.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT_FILES = [
    ROOT / "DAM_Analyzer.html",
    ROOT / "index.html",
]

JS_ORDER = [
    "i18n.js",
    "dam-engine.js",
    "stats.js",
    "charts.js",
    "exporters.js",
    "app.js",
]

def build():
    template = (SRC / "template.html").read_text(encoding="utf-8")
    css = (SRC / "styles.css").read_text(encoding="utf-8")

    js_blocks = []
    for name in JS_ORDER:
        code = (SRC / name).read_text(encoding="utf-8")
        # Prevent accidental closing script tag inside JS strings
        code = code.replace("</script>", "<\\/script>")
        js_blocks.append(f"<script>\n// ===== {name} =====\n{code}\n</script>")

    html = template.replace("<!-- INJECT_CSS -->", f"<style>\n{css}\n</style>")
    html = html.replace("<!-- INJECT_JS -->", "\n".join(js_blocks))

    for out_path in OUT_FILES:
        out_path.write_text(html, encoding="utf-8")
        print(f"Built {out_path} ({out_path.stat().st_size:,} bytes)")

if __name__ == "__main__":
    build()
