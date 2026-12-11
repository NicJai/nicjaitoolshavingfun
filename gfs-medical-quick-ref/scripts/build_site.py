#!/usr/bin/env python3
"""Build script for GFS Medical Quick Reference (GitHub Pages v2 draft).

Reads curated files from the reorganized workspace folders:
  - Medical Guidelines/Core Clinical Guidelines & Protocols/
  - Equipment Related/Medical Kit Inventories/
  - Equipment Related/Medical Equipment Notices & Guides/
  - Medical Guidelines/SAR Medical Case Studies & Clinical Topics/

Copies PDFs, normalizes double `.pdf.pdf` extensions and extra spaces, converts
curated `.docx` notices into responsive standalone HTML reader pages via macOS
`textutil` (with embedded images extracted), and emits `data.json` + `data.js`.
"""

from __future__ import annotations

import datetime as dt
import html
import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

WORKSPACE_ROOT = Path(__file__).resolve().parents[2]
SITE_ROOT = Path(__file__).resolve().parents[1]
DOCS_ROOT = SITE_ROOT / "docs"

CLINICAL_GUIDELINES: list[dict[str, Any]] = [
    {
        "id": "cg-acmo-guidelines",
        "src": "Medical Guidelines/Core Clinical Guidelines & Protocols/ACMO Clinical Guidelines-1.pdf",
        "dstName": "ACMO Clinical Guidelines.pdf",
        "title": "ACMO Clinical Guidelines",
        "badge": "CORE SOP",
        "subtitle": "Master clinical practice guidelines & pre-hospital care protocols",
        "tags": ["Clinical Guideline", "ACMO", "SOP", "Trauma", "Medical"],
    },
    {
        "id": "cg-drug-reference",
        "src": "Medical Guidelines/Core Clinical Guidelines & Protocols/Drug reference for ACMO (with 7C procedures).pdf",
        "dstName": "Drug Reference for ACMO (7C Procedures).pdf",
        "title": "Drug Reference & Uses (7C Procedures)",
        "badge": "DRUGS",
        "subtitle": "Authorized drug formulary, indications, dosages & 7C administration checks",
        "tags": ["Drug", "Pharmacology", "7C", "Dosage", "Medication"],
    },
    {
        "id": "cg-iv-fluid",
        "src": "Medical Guidelines/Core Clinical Guidelines & Protocols/MM54 Notice to ACMOs - IV Lines and Fluid Therapy.pdf",
        "dstName": "MM54 IV Lines and Fluid Therapy.pdf",
        "title": "IV Lines & Fluid Therapy",
        "badge": "MM54",
        "subtitle": "Official Notice to ACMOs on IV access indications, fluid resuscitation & monitoring",
        "tags": ["IV Fluid", "Cannulation", "Normal Saline", "Shock", "MM54"],
    },
    {
        "id": "cg-iv-impl",
        "src": "Medical Guidelines/Core Clinical Guidelines & Protocols/Implementation Plan -- Intravenous Protocol for Qualified ACMO.pdf",
        "dstName": "Implementation Plan - Intravenous Protocol for Qualified ACMO.pdf",
        "title": "IV Protocol Implementation Plan",
        "badge": "IV PROTOCOL",
        "subtitle": "Operational framework and qualification guidance for ACMO IV therapy",
        "tags": ["IV Fluid", "Implementation", "Protocol", "ACMO"],
    },
]

EQUIPMENT_CHECKLISTS: list[dict[str, Any]] = [
    {
        "id": "chk-jump-kit",
        "src": "Equipment Related/Medical Kit Inventories/Jump Kit EQ list.pdf",
        "dstName": "Jump Kit EQ list.pdf",
        "title": "Jump Kit",
        "subtitle": "Primary rapid-response medical bag compartment inventory",
        "kitIcon": "jump-kit",
        "pendingChecklist": False,
        "tags": ["Checklist", "Jump Kit", "Inventory", "Bag"],
    },
    {
        "id": "chk-mrb",
        "src": "Equipment Related/Medical Kit Inventories/MRB List.pdf",
        "dstName": "MRB List.pdf",
        "title": "MRB",
        "subtitle": "Medical Response Bag (MRB) full equipment checklist",
        "kitIcon": "mrb",
        "pendingChecklist": False,
        "tags": ["Checklist", "MRB", "Medical Response Bag", "Inventory"],
    },
    {
        "id": "chk-trauma-kit",
        "src": "Equipment Related/Medical Kit Inventories/Trauma Kit  list.pdf",
        "dstName": "Trauma Kit list.pdf",
        "title": "Trauma Kit",
        "subtitle": "Haemorrhage, airway, chest & trauma dressing kit inventory",
        "kitIcon": "trauma-kit",
        "pendingChecklist": False,
        "tags": ["Checklist", "Trauma Kit", "Inventory", "Trauma"],
    },
    {
        "id": "chk-drug-kit",
        "src": "Medical Guidelines/Core Clinical Guidelines & Protocols/Drug reference for ACMO (with 7C procedures).pdf",
        "dstName": "Drug Kit - Drug Reference 7C.pdf",
        "title": "Drug Kit",
        "subtitle": "Drug Kit checklist PDF pending — opens Drug Reference & 7C guide",
        "kitIcon": "drug-kit",
        "pendingChecklist": True,
        "tags": ["Checklist", "Drug Kit", "7C", "Medication"],
    },
]

EQUIPMENT_GUIDES: list[dict[str, Any]] = [
    {
        "id": "eq-mm67",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM67 Notice to ACMOs-CPR Stat-padz® (Draft).docx",
        "dstName": "MM67 Notice to ACMOs-CPR Stat-padz (Draft).html",
        "code": "MM67",
        "kind": "notice",
        "status": "draft",
        "title": "ZOLL CPR Stat-padz® Electrodes (Draft)",
        "summary": "Multi-function defibrillation pads with Real CPR Help® sensor for ZOLL X Series.",
        "tags": ["MM67", "ZOLL", "Stat-padz", "AED", "Defibrillator", "Draft"],
    },
    {
        "id": "eq-mm64",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM64 Notice to ACMOs-Heat Illness Management Kit.pdf",
        "dstName": "MM64 Notice to ACMOs-Heat Illness Management Kit.pdf",
        "code": "MM64",
        "kind": "notice",
        "status": "active",
        "title": "Heat Illness Management Kit",
        "summary": "Kit contents and active cooling deployment procedures for heat-related casualties.",
        "tags": ["MM64", "Heat Illness", "Heat Stroke", "Cooling", "Kit"],
    },
    {
        "id": "eq-mm62",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM62 Notice to ACMOs-OLAES Modular Bandage.pdf",
        "dstName": "MM62 Notice to ACMOs-OLAES Modular Bandage.pdf",
        "code": "MM62",
        "kind": "notice",
        "status": "active",
        "title": "OLAES Modular Bandage",
        "summary": "Wound packing, pressure bar, and haemorrhage control application guide.",
        "tags": ["MM62", "OLAES", "Bandage", "Bleeding", "Trauma"],
    },
    {
        "id": "eq-mm60",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM60 Notice to ACMOs - Supplementary After-Use Procedure Guideline for ACCUVAC Pro Suction Machine.pdf",
        "dstName": "MM60 ACCUVAC Pro Suction After-Use Procedure.pdf",
        "code": "MM60",
        "kind": "notice",
        "status": "active",
        "title": "ACCUVAC Pro Suction — After-Use Guideline",
        "summary": "Post-mission cleaning, canister disposal, and charging checks for ACCUVAC Pro.",
        "tags": ["MM60", "ACCUVAC", "Suction", "Airway", "Cleaning"],
    },
    {
        "id": "eq-mm59",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM59 Notice to ACMOs-Landswick Vacuum Splint.pdf",
        "dstName": "MM59 Notice to ACMOs-Landswick Vacuum Splint.pdf",
        "code": "MM59",
        "kind": "notice",
        "status": "active",
        "title": "Landswick Vacuum Splint (VSA-3A00)",
        "summary": "Operating instructions and vacuum sealing steps for limb immobilisation.",
        "tags": ["MM59", "Vacuum Splint", "Landswick", "Fracture"],
    },
    {
        "id": "eq-mm57",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM57 Notice to ACMOs-Mindray BeneHeart C2 AED.pdf",
        "dstName": "MM57 Notice to ACMOs-Mindray BeneHeart C2 AED.pdf",
        "code": "MM57",
        "kind": "notice",
        "status": "active",
        "title": "Mindray BeneHeart C2 AED",
        "summary": "Operation, pad placement, and pre-flight check guide for BeneHeart C2 AED.",
        "tags": ["MM57", "AED", "Mindray", "Defibrillator", "Cardiac"],
    },
    {
        "id": "eq-mm56",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM56 Notice to ACMOs - Trauma Cap.pdf",
        "dstName": "MM56 Notice to ACMOs - Trauma Cap.pdf",
        "code": "MM56",
        "kind": "notice",
        "status": "active",
        "title": "Trauma Cap — Emergency Head Bandage",
        "summary": "Application technique for elastic compression scalp/head wound dressing.",
        "tags": ["MM56", "Trauma Cap", "Head Injury", "Bandage"],
    },
    {
        "id": "eq-mm51",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM51 Notice to ACMOs-EMMA Capnograph.pdf",
        "dstName": "MM51 Notice to ACMOs-EMMA Capnograph.pdf",
        "code": "MM51",
        "kind": "notice",
        "status": "active",
        "title": "EMMA Capnograph (EtCO2)",
        "summary": "Setup, EtCO2 waveform reading, and troubleshooting for portable capnograph.",
        "tags": ["MM51", "EMMA", "Capnograph", "EtCO2", "Airway"],
    },
    {
        "id": "eq-mm47",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM 47 Notice to ACMOs - Stryker MX-PRO Ambulance Stretcher.pdf",
        "dstName": "MM47 Notice to ACMOs - Stryker MX-PRO Ambulance Stretcher.pdf",
        "code": "MM47",
        "kind": "notice",
        "status": "active",
        "title": "Stryker MX-PRO Ambulance Stretcher",
        "summary": "Safe loading, height adjustment, and patient transfer guide for Stryker MX-PRO.",
        "tags": ["MM47", "Stryker", "MX-PRO", "Stretcher"],
    },
    {
        "id": "eq-mm43",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM43 Notice to ACMO - Intubation Pod.pdf",
        "dstName": "MM43 Notice to ACMO - Intubation Pod.pdf",
        "code": "MM43",
        "kind": "notice",
        "status": "active",
        "title": "Intubation Pod",
        "summary": "Inventory layout, equipment checklist, and deployment guide for Intubation Pod.",
        "tags": ["MM43", "Intubation", "Airway", "Pod"],
    },
    {
        "id": "eq-mm39",
        "src": "Equipment Related/Medical Equipment Notices & Guides/MM39 Notice to ACMOs-IFAK.docx",
        "dstName": "MM39 Notice to ACMOs-IFAK.html",
        "code": "MM39",
        "kind": "notice",
        "status": "active",
        "title": "Individual First Aid Kit (IFAK)",
        "summary": "Tactical Individual First Aid Kit contents & deployment guideline.",
        "tags": ["MM39", "IFAK", "Tactical", "Trauma", "WoundStop"],
    },
    {
        "id": "eq-info-zoll",
        "src": "Equipment Related/Medical Equipment Notices & Guides/Medical Equipment  Info - Adapter for Zoll defibrillator.pdf",
        "dstName": "Medical Equipment Info - Adapter for Zoll defibrillator.pdf",
        "code": "INFO",
        "kind": "guide",
        "status": "active",
        "title": "Adapter for ZOLL Defibrillator",
        "summary": "Defibrillation therapy cable adapter compatibility and connection guide.",
        "tags": ["ZOLL", "Defibrillator", "Adapter", "User Guide"],
    },
    {
        "id": "eq-info-glucose",
        "src": "Equipment Related/Medical Equipment Notices & Guides/Medical Equipment Info - Blood Glucose Meter.pdf",
        "dstName": "Medical Equipment Info - Blood Glucose Meter.pdf",
        "code": "INFO",
        "kind": "guide",
        "status": "active",
        "title": "Blood Glucose Meter (H'stix)",
        "summary": "Operating instructions and test strip handling for blood glucose monitoring.",
        "tags": ["Blood Glucose", "H'stix", "Glucometer", "User Guide"],
    },
    {
        "id": "eq-info-suction-easy",
        "src": "Equipment Related/Medical Equipment Notices & Guides/Medical Equipment Info - Suction Easy.pdf",
        "dstName": "Medical Equipment Info - Suction Easy.pdf",
        "code": "INFO",
        "kind": "guide",
        "status": "active",
        "title": "Suction Easy (Manual Suction)",
        "summary": "Quick-use guide for single-use manual Suction Easy airway pump.",
        "tags": ["Suction Easy", "Manual Suction", "Airway", "User Guide"],
    },
    {
        "id": "eq-info-titan",
        "src": "Equipment Related/Medical Equipment Notices & Guides/Medical Equipment Info - Titan Stretcher blanket.pdf",
        "dstName": "Medical Equipment Info - Titan Stretcher blanket.pdf",
        "code": "INFO",
        "kind": "guide",
        "status": "active",
        "title": "Titan Stretcher Blanket",
        "summary": "Fitting and thermal protection guide for Titan basket stretcher blanket.",
        "tags": ["Titan", "Stretcher", "Blanket", "Hypothermia", "User Guide"],
    },
    {
        "id": "eq-info-woundstop",
        "src": "Equipment Related/Medical Equipment Notices & Guides/Medical Equipment Info - WoundStop Bandage.pdf",
        "dstName": "Medical Equipment Info - WoundStop Bandage.pdf",
        "code": "INFO",
        "kind": "guide",
        "status": "active",
        "title": "WoundStop Bandage",
        "summary": "Emergency pressure bandage instructions for WoundStop trauma dressing.",
        "tags": ["WoundStop", "Bandage", "Bleeding", "Trauma", "User Guide"],
    },
]

SAR_CASES: list[dict[str, Any]] = [
    {
        "id": "sar-case-01",
        "caseNumber": 1,
        "title": "Adult Male Swimmer Drowning at SK Beach",
        "topic": "Drowning / Resuscitation",
        "summary": "Coastal water rescue involving an adult male swimmer near Sai Kung beach.",
        "tags": ["SAR Case 1", "Drowning", "Submersion", "Resuscitation"],
        "parts": [
            {
                "label": "Case PDF",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 1 Adult male swimmer drowning at SK Beach.pdf",
                "dstName": "SAR Case 1 Adult male swimmer drowning at SK Beach.pdf",
            }
        ],
    },
    {
        "id": "sar-case-02",
        "caseNumber": 2,
        "title": "Pelvic vs Femur Fracture",
        "topic": "Orthopaedic / Splinting",
        "summary": "Differential assessment and pre-hospital immobilisation of pelvic vs femur trauma.",
        "tags": ["SAR Case 2", "Pelvic Fracture", "Femur", "Trauma", "Splint"],
        "parts": [
            {
                "label": "Case PDF",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR case 2 Pelvic vs Fumer fracture.pdf",
                "dstName": "SAR Case 2 Pelvic vs Femur fracture.pdf",
            }
        ],
    },
    {
        "id": "sar-case-03",
        "caseNumber": 3,
        "title": "Right Lower Limb Amputation",
        "topic": "Haemorrhage / Major Trauma",
        "summary": "Catastrophic haemorrhage control and trauma care for right lower limb amputation.",
        "tags": ["SAR Case 3", "Amputation", "Haemorrhage", "Tourniquet", "Trauma"],
        "parts": [
            {
                "label": "Case PDF",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 3 Right Lower Limb Amputation.pdf",
                "dstName": "SAR Case 3 Right Lower Limb Amputation.pdf",
            }
        ],
    },
    {
        "id": "sar-case-04",
        "caseNumber": 4,
        "title": "Penetrating Trauma",
        "topic": "Penetrating Injury",
        "summary": "Two-part case study covering scene management, assessment & penetrating trauma care.",
        "tags": ["SAR Case 4", "Penetrating Trauma", "Chest", "Trauma"],
        "parts": [
            {
                "label": "Part 1",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 4 Penetrating Trauma Part 1.pdf",
                "dstName": "SAR Case 4 Penetrating Trauma Part 1.pdf",
            },
            {
                "label": "Part 2",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 4 Penetrating Trauma Part 2.pdf",
                "dstName": "SAR Case 4 Penetrating Trauma Part 2.pdf",
            },
        ],
    },
    {
        "id": "sar-case-05",
        "caseNumber": 5,
        "title": "Burn Casualty Management",
        "topic": "Thermal Burns",
        "summary": "Multi-part SAR burn case covering airway burn risk, TBSA estimation & fluid care.",
        "tags": ["SAR Case 5", "Burn", "TBSA", "Airway"],
        "parts": [
            {
                "label": "Part 1",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 5 Burn part 1.pdf",
                "dstName": "SAR Case 5 Burn Part 1.pdf",
            },
            {
                "label": "Part 2",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 5 Burn part 2.pdf.pdf",
                "dstName": "SAR Case 5 Burn Part 2.pdf",
            },
            {
                "label": "Full Pack",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 5.pdf",
                "dstName": "SAR Case 5 Full.pdf",
            },
        ],
    },
    {
        "id": "sar-case-06",
        "caseNumber": 6,
        "title": "Stroke vs Spinal Injury",
        "topic": "Neurological Emergency",
        "summary": "Differentiating acute stroke from spinal cord injury during SAR evacuation.",
        "tags": ["SAR Case 6", "Stroke", "Spinal", "Neuro", "Immobilisation"],
        "parts": [
            {
                "label": "Part 1",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 6 Stroke or Spinal injury Part 1.pdf",
                "dstName": "SAR Case 6 Stroke or Spinal injury Part 1.pdf",
            },
            {
                "label": "Part 2",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 6 Stroke or Spinal injury Part 2.pdf.pdf",
                "dstName": "SAR Case 6 Stroke or Spinal injury Part 2.pdf",
            },
        ],
    },
    {
        "id": "sar-case-07",
        "caseNumber": 7,
        "title": "Crashed Paraglider",
        "topic": "High-Energy Mountain Trauma",
        "summary": "Mountain rescue medical management for a crashed paraglider casualty.",
        "tags": ["SAR Case 7", "Paraglider", "Mountain Rescue", "Trauma"],
        "parts": [
            {
                "label": "Case PDF",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 7 Crashed Paraglider.pdf",
                "dstName": "SAR Case 7 Crashed Paraglider.pdf",
            }
        ],
    },
    {
        "id": "sar-case-08",
        "caseNumber": 8,
        "title": "SAR Case 8 — Clinical Review",
        "topic": "SAR Clinical Case",
        "summary": "Two-part 2025 SAR medical mission review and clinical learning points.",
        "tags": ["SAR Case 8", "SAR", "Debrief", "2025"],
        "parts": [
            {
                "label": "Part 1",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 8 - Part 1.pdf",
                "dstName": "SAR Case 8 - Part 1.pdf",
            },
            {
                "label": "Part 2",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 8 - Part 2.pdf",
                "dstName": "SAR Case 8 - Part 2.pdf",
            },
        ],
    },
    {
        "id": "sar-case-09",
        "caseNumber": 9,
        "title": "ECG Case Study",
        "topic": "Cardiac / Arrhythmia",
        "summary": "Two-part SAR cardiac arrest / ECG interpretation and management review.",
        "tags": ["SAR Case 9", "ECG", "Cardiac", "Arrhythmia"],
        "parts": [
            {
                "label": "Part 1",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 9 - ECG_Part 1.pdf",
                "dstName": "SAR Case 9 - ECG Part 1.pdf",
            },
            {
                "label": "Part 2",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 9 - ECG_Part 2.pdf",
                "dstName": "SAR Case 9 - ECG Part 2.pdf",
            },
        ],
    },
    {
        "id": "sar-case-10",
        "caseNumber": 10,
        "title": "Equipment Failure & Condition Misinterpretation",
        "topic": "Human Factors & Equipment",
        "summary": "Critical lessons on medical equipment troubleshooting and diagnostic pitfalls.",
        "tags": ["SAR Case 10", "Equipment Failure", "Human Factors", "2025"],
        "parts": [
            {
                "label": "Case PDF",
                "src": "Medical Guidelines/SAR Medical Case Studies & Clinical Topics/SAR Case 10 - Equipment Failure and Condition Misinterpretation.pdf",
                "dstName": "SAR Case 10 - Equipment Failure and Condition Misinterpretation.pdf",
            }
        ],
    },
]


def format_size(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.0f} KB"
    return f"{num_bytes / (1024 * 1024):.1f} MB"


def extract_docx_images(docx_path: Path, asset_dir: Path, stem: str) -> list[str]:
    rels: list[str] = []
    try:
        with zipfile.ZipFile(docx_path) as zf:
            media = sorted(
                n for n in zf.namelist()
                if n.startswith("word/media/") and n.lower().endswith((".png", ".jpg", ".jpeg", ".gif"))
            )
            if not media:
                return []
            asset_dir.mkdir(parents=True, exist_ok=True)
            for idx, member in enumerate(media, start=1):
                ext = Path(member).suffix.lower()
                out_name = f"{stem}_fig{idx}{ext}"
                out_path = asset_dir / out_name
                with zf.open(member) as src_f, open(out_path, "wb") as dst_f:
                    shutil.copyfileobj(src_f, dst_f)
                rels.append(f"assets/{out_name}")
    except zipfile.BadZipFile:
        return []
    return rels


def convert_docx_to_html(src_path: Path, dst_html: Path, title: str, code: str, status: str) -> int:
    res = subprocess.run(
        ["textutil", "-convert", "html", "-stdout", str(src_path)],
        capture_output=True,
        text=True,
        check=True,
    )
    raw_html = res.stdout
    style_match = re.search(r"<style[^>]*>(.*?)</style>", raw_html, re.DOTALL | re.IGNORECASE)
    body_match = re.search(r"<body[^>]*>(.*?)</body>", raw_html, re.DOTALL | re.IGNORECASE)
    extracted_style = style_match.group(1) if style_match else ""
    extracted_body = body_match.group(1).strip() if body_match else raw_html

    safe_stem = re.sub(r"[^A-Za-z0-9_-]+", "_", dst_html.stem).strip("_")
    asset_rels = extract_docx_images(src_path, dst_html.parent / "assets", safe_stem)
    figures_html = ""
    if asset_rels:
        imgs = "\n".join(
            f'<figure class="doc-figure"><img src="{html.escape(rel)}" alt="Figure {i+1}" loading="lazy"><figcaption>Figure {i+1}</figcaption></figure>'
            for i, rel in enumerate(asset_rels)
        )
        figures_html = f'<section class="figures-section"><h2>Attached Figures</h2><div class="figures-grid">{imgs}</div></section>'

    code_badge = f'<span class="badge badge-code">{html.escape(code)}</span>' if code else ""
    status_badge = f'<span class="badge badge-{html.escape(status)}">{html.escape(status.upper())}</span>'

    page = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{html.escape(title)} — GFS Medical Quick Reference</title>
  <style>
    {extracted_style}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      padding: 0;
      background: #191919;
      color: #EAEAEA;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang HK", "Microsoft JhengHei", sans-serif;
      line-height: 1.65;
    }}
    .reader-bar {{
      position: sticky;
      top: 0;
      z-index: 10;
      background: #202020;
      border-bottom: 1px solid #323232;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }}
    .reader-title {{
      font-weight: 650;
      font-size: 15px;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }}
    .btn-print {{
      background: #2D2D2D;
      color: #F3F3F3;
      border: 1px solid #404040;
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 13px;
      cursor: pointer;
    }}
    .btn-print:hover {{ background: #3A3A3A; }}
    .badge {{
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }}
    .badge-code {{ background: #2D4A5E; color: #D7ECFA; }}
    .badge-active {{ background: #1F4E3D; color: #BBF7D0; }}
    .badge-draft {{ background: #5E4315; color: #FDE68A; }}
    .doc-sheet {{
      max-width: 840px;
      margin: 22px auto 48px;
      background: #222222;
      border: 1px solid #323232;
      border-radius: 12px;
      padding: 28px 32px;
      overflow-wrap: break-word;
    }}
    .doc-sheet p, .doc-sheet li, .doc-sheet span {{
      font-family: inherit !important;
      font-size: 15px !important;
      line-height: 1.65 !important;
      color: #E5E7EB !important;
    }}
    .doc-sheet table {{
      width: 100%;
      max-width: 100%;
      border-collapse: collapse;
      margin: 14px 0;
      display: block;
      overflow-x: auto;
    }}
    .doc-sheet td, .doc-sheet th {{
      border: 1px solid #3D3D3D !important;
      padding: 8px 10px !important;
      vertical-align: top;
    }}
    .figures-section {{
      margin-top: 28px;
      padding-top: 20px;
      border-top: 1px solid #333;
    }}
    .figures-section h2 {{ font-size: 16px; margin: 0 0 14px; color: #F3F4F6; }}
    .figures-grid {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 14px;
    }}
    .doc-figure {{
      margin: 0;
      border: 1px solid #333;
      border-radius: 10px;
      padding: 10px;
      background: #1A1A1A;
      text-align: center;
    }}
    .doc-figure img {{ max-width: 100%; height: auto; border-radius: 6px; background: #fff; }}
    .doc-figure figcaption {{ margin-top: 6px; font-size: 12px; color: #9CA3AF; }}
    @media (max-width: 640px) {{
      .doc-sheet {{ margin: 12px; padding: 18px 16px; }}
    }}
    @media print {{
      .reader-bar {{ display: none; }}
      body {{ background: #fff; color: #000; }}
      .doc-sheet {{ border: none; background: #fff; margin: 0; padding: 0; }}
      .doc-sheet p, .doc-sheet li, .doc-sheet span {{ color: #000 !important; }}
    }}
  </style>
</head>
<body>
  <header class="reader-bar">
    <div class="reader-title">
      {code_badge}
      <span>{html.escape(title)}</span>
      {status_badge}
    </div>
    <button class="btn-print" onclick="window.print()">Print / PDF</button>
  </header>
  <main class="doc-sheet">
    {extracted_body}
    {figures_html}
  </main>
</body>
</html>
"""
    dst_html.parent.mkdir(parents=True, exist_ok=True)
    dst_html.write_text(page, encoding="utf-8")
    return dst_html.stat().st_size


def copy_or_convert(src_rel: str, dst_rel_dir: str, dst_name: str, title: str, code: str = "", status: str = "active") -> tuple[str, str, int]:
    src_path = WORKSPACE_ROOT / src_rel
    if not src_path.exists():
        raise FileNotFoundError(f"Missing source file: {src_rel}")

    dst_dir = DOCS_ROOT / dst_rel_dir
    dst_dir.mkdir(parents=True, exist_ok=True)
    dst_path = dst_dir / dst_name

    ext = src_path.suffix.lower()
    if ext == ".pdf":
        shutil.copy2(src_path, dst_path)
        return f"docs/{dst_rel_dir}/{dst_name}", "PDF", dst_path.stat().st_size
    if ext in (".docx", ".doc"):
        size = convert_docx_to_html(src_path, dst_path, title, code, status)
        return f"docs/{dst_rel_dir}/{dst_name}", "GUIDE", size
    raise ValueError(f"Unsupported extension: {src_path}")


def main() -> int:
    if DOCS_ROOT.exists():
        shutil.rmtree(DOCS_ROOT)
    DOCS_ROOT.mkdir(parents=True, exist_ok=True)

    cg_out: list[dict[str, Any]] = []
    for item in CLINICAL_GUIDELINES:
        fpath, fmt, size = copy_or_convert(
            item["src"], "clinical-guideline", item["dstName"], item["title"]
        )
        cg_out.append({
            "id": item["id"],
            "title": item["title"],
            "badge": item["badge"],
            "subtitle": item["subtitle"],
            "tags": item["tags"],
            "format": fmt,
            "sizeBytes": size,
            "sizeLabel": format_size(size),
            "filePath": fpath,
        })

    chk_out: list[dict[str, Any]] = []
    for item in EQUIPMENT_CHECKLISTS:
        fpath, fmt, size = copy_or_convert(
            item["src"], "equipment/checklists", item["dstName"], item["title"]
        )
        chk_out.append({
            "id": item["id"],
            "title": item["title"],
            "subtitle": item["subtitle"],
            "kitIcon": item["kitIcon"],
            "pendingChecklist": item["pendingChecklist"],
            "tags": item["tags"],
            "format": fmt,
            "sizeBytes": size,
            "sizeLabel": format_size(size),
            "filePath": fpath,
        })

    eq_out: list[dict[str, Any]] = []
    for item in EQUIPMENT_GUIDES:
        fpath, fmt, size = copy_or_convert(
            item["src"],
            "equipment/guides",
            item["dstName"],
            item["title"],
            code=item["code"],
            status=item["status"],
        )
        eq_out.append({
            "id": item["id"],
            "code": item["code"],
            "kind": item["kind"],
            "status": item["status"],
            "title": item["title"],
            "summary": item["summary"],
            "tags": item["tags"],
            "format": fmt,
            "sizeBytes": size,
            "sizeLabel": format_size(size),
            "filePath": fpath,
        })

    sar_out: list[dict[str, Any]] = []
    for case in SAR_CASES:
        parts_out: list[dict[str, Any]] = []
        total_size = 0
        for p_idx, part in enumerate(case["parts"], start=1):
            fpath, fmt, size = copy_or_convert(
                part["src"], "sar-cases", part["dstName"], f"Case {case['caseNumber']} — {part['label']}"
            )
            total_size += size
            parts_out.append({
                "id": f"{case['id']}-p{p_idx}",
                "label": part["label"],
                "format": fmt,
                "sizeBytes": size,
                "sizeLabel": format_size(size),
                "filePath": fpath,
            })
        sar_out.append({
            "id": case["id"],
            "caseNumber": case["caseNumber"],
            "title": case["title"],
            "topic": case["topic"],
            "summary": case["summary"],
            "tags": case["tags"],
            "sizeLabel": format_size(total_size),
            "parts": parts_out,
        })

    payload = {
        "generatedAt": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "clinicalGuidelines": cg_out,
        "equipmentChecklists": chk_out,
        "equipmentGuides": eq_out,
        "sarCases": sar_out,
    }

    json_text = json.dumps(payload, ensure_ascii=False, indent=2)
    (SITE_ROOT / "data.json").write_text(json_text, encoding="utf-8")
    (SITE_ROOT / "data.js").write_text(f"window.QUICK_REF_DATA = {json_text};\n", encoding="utf-8")

    total_parts = sum(len(c["parts"]) for c in sar_out)
    print(
        f"Build OK: {len(cg_out)} Clinical Guidelines, "
        f"{len(chk_out)} Equipment Checklists, "
        f"{len(eq_out)} Equipment Notices/Guides, "
        f"{len(sar_out)} SAR Cases ({total_parts} files)."
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
