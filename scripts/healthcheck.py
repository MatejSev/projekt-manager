"""Kontrola živého Projekt manageru zvenku: /health odpovídá a přihlašovací stránka má bezpečnostní hlavičky.

  python3 scripts/healthcheck.py https://projekt-manager.tachynous.workers.dev
Návratový kód 0 = vše v pořádku, 1 = problém (výpis na stdout, Markdown pro GitHub issue).
Spouští ho ručně .github/workflows/uptime.yml – stejné rozhraní jako ve fotbal-ai, akcni-kuchar a kdy-zapnout
(docs/REPO-STANDARD.md). Jen standardní knihovna Pythonu; projekt jinak Python nepoužívá.
Projekt manager hlídá ostatní projekty – sám sebe jen napůl: /health vrací 503, když cron déle než 20 min neproběhl
nebo nejde databáze (tuhle kontrolu ale musí spustit někdo zvenku). Když spadne, přestanou chodit ranní přehledy do ntfy.
"""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request

UA = "ProjektManager/1.0 (+uptime)"
HEADERS = ["content-security-policy", "x-content-type-options", "x-frame-options"]


def get(url: str, timeout: float = 25) -> tuple[int, float, bytes, dict[str, str]]:
    t0 = time.monotonic()
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, time.monotonic() - t0, r.read(), {k.lower(): v for k, v in r.headers.items()}
    except urllib.error.HTTPError as e:
        return e.code, time.monotonic() - t0, e.read(), {k.lower(): v for k, v in e.headers.items()}
    except Exception as e:  # noqa: BLE001 – síť, DNS, timeout
        return 0, time.monotonic() - t0, str(e).encode(), {}


def main(base: str) -> int:
    base = base.rstrip("/")
    problems: list[str] = []
    lines = [f"## Projekt manager – kontrola {base}", ""]
    code, s, body, _ = get(f"{base}/health")
    try:
        health = json.loads(body)
    except ValueError:
        health = {}
    ok = code == 200 and health.get("ok") is True
    cron = health.get("cron") or {}
    detail = f", cron před {cron['pred_s'] // 60} min" if isinstance(cron.get("pred_s"), int) else ""
    lines.append(f"- `/health`: HTTP {code}, {s:.1f} s, verze {health.get('verze', '?')}{detail}")
    if not ok:
        problems.append(f"/health neodpovídá správně (HTTP {code}): {health.get('chyba') or 'neplatná odpověď'}")
    code, s, _, h = get(f"{base}/")
    lines.append(f"- přihlašovací stránka: HTTP {code}, {s:.1f} s")
    missing = [x for x in HEADERS if x not in h]
    if code != 200:
        problems.append(f"přihlašovací stránka vrací HTTP {code}")
    if missing:
        problems.append(f"chybí hlavičky: {', '.join(missing)}")
    lines += ["", "**Problémy:**" if problems else "✅ Vše v pořádku."]
    lines += [f"- {p}" for p in problems]
    print("\n".join(lines))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "https://projekt-manager.tachynous.workers.dev"))
