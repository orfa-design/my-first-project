"""Виписка ПриватБанку (.xlsx, «Історія операцій») → JSON для `npm run hub -- fin tx import -`.

    python3 -I scripts/privat-xlsx.py виписка.xlsx > ops.json

Позначає типи, про які домовилися (docs/FINANCE.md):
  • перекази з Mono («MONO*…»), зарахування на своє ім'я, зняття готівки, «Каса …» (купівля валюти)
    — transfer (між своїми);
  • «ПОВЕРНЕННЯ КОШТІВ» — refund;
  • блокування й повернення тієї самої суми тим самим продавцем (Bolt −459 / +459) — обидві ignored;
  • інші надходження — income (AI перевіряє, що це).
Номер картки не переноситься. bank_category — підказка для AI, у базу не потрапляє.
"""

import json
import sys
from datetime import datetime

import openpyxl

TRANSFER_PREFIXES = ("mono*", "зняття готівки", "каса ", "зарахування")


def rows(path):
    ws = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    header = None
    for raw in ws.iter_rows(values_only=True):
        if header is None:
            if raw and raw[0] == "Дата":
                header = list(raw)
            continue
        if not raw or not raw[0]:
            continue
        r = dict(zip(header, raw))
        when = datetime.strptime(str(r["Дата"]), "%d.%m.%Y %H:%M:%S")
        yield {
            "date": when.strftime("%Y-%m-%d"),
            "time": when.strftime("%H:%M"),
            "signed": float(r["Сума в валюті картки"]),
            "currency": r["Валюта картки"],
            "description": str(r["Опис операції"]).strip(),
            "bank_category": r.get("Категорія"),
        }


def main(path):
    items = list(rows(path))
    out = []
    for it in items:
        desc = it["description"].lower()
        kind = "expense" if it["signed"] < 0 else "income"
        review = False
        if desc.startswith(TRANSFER_PREFIXES):
            kind = "transfer"
            # Зарахування на своє ім'я буває і з іншого свого рахунку, і доходом — перепитати.
            review = desc.startswith("зарахування")
        elif desc.startswith("повернення коштів"):
            kind = "refund"
        out.append({
            "date": it["date"],
            "time": it["time"],
            "amount": abs(it["signed"]),
            "kind": kind,
            "account": "ПриватБанк",
            "description": it["description"],
            "source": "statement",
            "bank_category": it["bank_category"],
            **({"needs_review": True} if review else {}),
            **({"needs_review": True, "note": f"валюта картки {it['currency']}"} if it["currency"] != "UAH" else {}),
        })

    # Блокування й повернення: надходження від продавця = така сама списана сума того ж продавця в межах 2 днів.
    used = set()
    for i, inc in enumerate(out):
        if inc["kind"] != "income":
            continue
        for j, exp in enumerate(out):
            if j in used or exp["kind"] != "expense" or exp["description"] != inc["description"] or exp["amount"] != inc["amount"]:
                continue
            if abs((datetime.fromisoformat(exp["date"]) - datetime.fromisoformat(inc["date"])).days) <= 2:
                inc["kind"] = exp["kind"] = "ignored"
                inc["note"] = exp["note"] = "блокування й повернення тієї самої суми"
                used.update((i, j))
                break

    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
