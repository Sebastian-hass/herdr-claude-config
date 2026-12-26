"""PDF side of the md-reader mod: page sizes, page images and links, through PyMuPDF.

  pdf.py info <file>                          page sizes, and prunes images left by crashed copies
  pdf.py render <file> <copy> <stamp> <width> <pages>   page images (0-based, comma-separated) and their links
  pdf.py wait <file> <stamp> <seconds>        returns when the file changes, or after that long
  pdf.py clean <copy>                         removes one reader copy's images

Prints one line of JSON. <copy> names a folder under data/md-reader/pages.
"""
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = ROOT / "data" / "md-reader" / "pages"
KEEP_DAYS = 7


def stamp(file):
    """Changes whenever the file does; None when there's no file."""
    try:
        s = os.stat(file)
        return f"{s.st_mtime_ns:x}-{s.st_size:x}"
    except OSError:
        return None


def copy_folder(name):
    if not re.fullmatch(r"[a-z0-9]+", name):
        raise ValueError("bad copy name")
    return PAGES / name


def open_pdf(file):
    import fitz

    fitz.TOOLS.mupdf_display_errors(False)
    fitz.TOOLS.mupdf_display_warnings(False)
    # From memory, so whoever writes the PDF can replace it meanwhile.
    doc = fitz.open(stream=Path(file).read_bytes(), filetype="pdf")
    if doc.needs_pass:
        raise PermissionError("This PDF is protected with a password")
    return doc


def info(file):
    now = stamp(file)
    if now is None:
        return {"stamp": None}
    if PAGES.is_dir():
        for old in PAGES.iterdir():
            try:
                if time.time() - old.stat().st_mtime > KEEP_DAYS * 86400:
                    shutil.rmtree(old, ignore_errors=True)
            except OSError:
                pass  # another reader just removed it
    try:
        with open_pdf(file) as doc:
            return {"stamp": now, "pages": [[p.rect.width, p.rect.height] for p in doc]}
    except PermissionError as e:
        return {"stamp": now, "error": str(e)}
    except ImportError:
        return {"stamp": now, "error": "Reading PDFs needs PyMuPDF for Python 3: pip install pymupdf"}
    except Exception as e:
        return {"stamp": now, "error": f"Cannot read this PDF ({e})"}


def links(page):
    out = []
    for link in page.get_links():
        url = link.get("uri") or link.get("file")
        if url:
            to = {"url": url}
        else:
            # Named targets give the page as text, or not at all.
            target = str(link.get("page", ""))
            if not target.isdigit():
                continue
            to = {"page": int(target)}
        r = link["from"]  # already turned with the page
        w, h = page.rect.width, page.rect.height
        out.append({**to, "box": [r.x0 / w, r.y0 / h, r.width / w, r.height / h]})
    return out


def render(file, copy, wanted, width, pages):
    import fitz

    folder = copy_folder(copy)
    folder.mkdir(parents=True, exist_ok=True)
    out = {}
    if stamp(file) != wanted:
        return {"changed": True}
    with open_pdf(file) as doc:
        for n in (int(p) for p in pages.split(",")):
            page = doc[n]
            scale = int(width) / page.rect.width
            # Very tall pages: keep the image within what a GPU texture holds.
            scale = min(scale, 8000 / page.rect.height)
            path = folder / f"{wanted}-{n}.png"
            page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False).save(path)
            out[n] = {"image": path.relative_to(ROOT).as_posix(), "links": links(page)}
    return {"pages": out}


def wait(file, seen, seconds):
    end = time.monotonic() + float(seconds)
    while time.monotonic() < end:
        if (stamp(file) or "none") != seen:
            time.sleep(0.4)  # let the writer finish
            return {"changed": True}
        time.sleep(1)
    return {"changed": False}


def clean(copy):
    shutil.rmtree(copy_folder(copy), ignore_errors=True)
    return {}


if __name__ == "__main__":
    command = {"info": info, "render": render, "wait": wait, "clean": clean}[sys.argv[1]]
    try:
        print(json.dumps(command(*sys.argv[2:])))
    except Exception as e:
        print(json.dumps({"error": str(e)}))
