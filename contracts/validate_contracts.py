#!/usr/bin/env python3
"""向后兼容入口：转发至 contracts/tools/validate_contracts.py。"""
from __future__ import annotations

import runpy
from pathlib import Path

if __name__ == "__main__":
    target = Path(__file__).resolve().parent / "tools" / "validate_contracts.py"
    runpy.run_path(str(target), run_name="__main__")
