"""Download Bangkok's public problem reports from Traffy Fondue, one file per month.

Raw reports can hold names, phone numbers and addresses, so they never enter this repo.
The script refuses to save them inside it. Months already there are skipped,
except those saved before the month was over and settled: they are downloaded again.
Traffy Fondue asks who is downloading. Put four lines in params.txt in the download folder:
  name=...
  org=...
  purpose=...
  email=...
Needs only the Python standard library.

Run: python3 scripts/fetch_traffy.py FOLDER_OUTSIDE_THE_REPO [LAST_MONTH, such as 2026-12]
Writes: FOLDER/raw/bangkok_YYYY-MM.csv.gz
"""
import gzip
import http.client
import shutil
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

from backtest_depth import ROOT

API = "https://api.traffy.in.th/teamchadchart-stat/download/bangkok_monthly"
FIRST = "2021-09"
NO_FILE = {"2021-11"}  # not in the official list of files
FIELDS = ("name", "org", "purpose", "email")
TRIES, WAIT_SECONDS = 3, 5
SETTLED_DAYS = 14  # reports can still be added to a month for a while after it ends


def outside_repo(folder):
    folder = Path(folder).expanduser().resolve()
    if folder.is_relative_to(ROOT.resolve()):
        raise SystemExit("Raw reports hold personal data. Choose a folder outside the repo.")
    return folder


def read_params(path):
    lines = path.read_text(encoding="utf-8").splitlines()
    params = dict(line.split("=", 1) for line in lines if "=" in line)
    missing = [field for field in FIELDS if not params.get(field)]
    if missing:
        raise SystemExit(f"{path} has no {', '.join(missing)}")
    return {field: params[field] for field in FIELDS}


def months(last, first=FIRST):
    year, month = map(int, first.split("-"))
    while f"{year}-{month:02}" <= last:
        if f"{year}-{month:02}" not in NO_FILE:
            yield f"{year}-{month:02}"
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)


def is_finished(path, month):
    """True if the file was saved at least SETTLED_DAYS after the month's last day."""
    if not path.exists() or not path.stat().st_size:
        return False
    next_month = (date.fromisoformat(f"{month}-28") + timedelta(4)).replace(day=1)
    return date.fromtimestamp(path.stat().st_mtime) >= next_month + timedelta(SETTLED_DAYS)


def download(month, params, folder, opener=urllib.request.urlopen, wait=WAIT_SECONDS):
    """Return False if the finished month was already there. A broken download never replaces a good file."""
    path = folder / f"bangkok_{month}.csv.gz"
    if is_finished(path, month):
        return False
    url = f"{API}?{urllib.parse.urlencode({**params, 'file_name': f'bangkok_{month}'})}"
    part = path.with_suffix(".part")
    for tries_left in reversed(range(TRIES)):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "flood-data-script/1.0"})
            with opener(request, timeout=900) as reply, gzip.open(part, "wb") as out:
                start = reply.read(20)
                if b"ticket_id" not in start:
                    raise OSError("not a report file")
                out.write(start)
                shutil.copyfileobj(reply, out)
                size = reply.headers.get("Content-Length")
                if size and out.tell() != int(size):
                    raise OSError("cut short")
            part.replace(path)
            return True
        except (OSError, http.client.HTTPException) as error:
            part.unlink(missing_ok=True)
            if not tries_left:
                # The address holds the personal details, so only the kind of error is shown.
                raise SystemExit(f"{month} failed: {type(error).__name__} {getattr(error, 'code', '')}") from None
            time.sleep(wait)


def main(args):
    if not args:
        raise SystemExit(__doc__)
    folder = outside_repo(args[0])
    params = read_params(folder / "params.txt")
    (folder / "raw").mkdir(exist_ok=True)
    for month in months(args[1] if len(args) > 1 else date.today().isoformat()[:7]):
        if download(month, params, folder / "raw"):
            print("saved", month)
            time.sleep(1)


if __name__ == "__main__":
    main(sys.argv[1:])
