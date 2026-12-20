"""Generate a cache-safe variable font for the Korean text used on public pages."""
from hashlib import sha256
from pathlib import Path
from fontTools import subset

root = Path("tmp/teacher-pages/dist")
pages = list(root.glob("*.html"))
text = "".join(page.read_text(encoding="utf8") for page in pages)
# Include interface text rendered after hydration and preserve a fallback for new posts.
for source in Path("src/components/homepage/revision").glob("*.tsx"):
    text += source.read_text(encoding="utf8")
options = subset.Options()
options.flavor = "woff2"
font = subset.load_font("public/homepage-view/PretendardVariable.woff2", options)
subsetter = subset.Subsetter(options)
subsetter.populate(text=text, unicodes=range(32, 256))
subsetter.subset(font)
target = root / "homepage-view" / "PretendardVariable.woff2"
subset.save_font(font, str(target), options)
digest = sha256(target.read_bytes()).hexdigest()[:12]
filename = f"homepage-view/Pretendard-{digest}.woff2"
target.rename(root / filename)
for page in pages + [root / "site.css", root / "privacy.css"]:
    content = page.read_text(encoding="utf8")
    content = content.replace("/homepage-view/PretendardVariable.woff2", "/" + filename)
    page.write_text(content, encoding="utf8")
