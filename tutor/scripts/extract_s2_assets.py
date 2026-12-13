#!/usr/bin/env python3
"""从 docs/station-2-spec.md 程序化抽取 ② 站提示词（6 份）与黄金对话（24 条）到 tutor/。

落盘目录：
- tutor/prompts/prompt-{explain,persona-gen,roleplay,roleplay-debrief,review,judge}@0.1.0.md
- tutor/golden/gold-s2-*.json（24 条）
"""

from __future__ import annotations

import json
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SPEC_PATH = REPO_ROOT / "docs" / "station-2-spec.md"
PROMPTS_DIR = REPO_ROOT / "tutor" / "prompts"
GOLDEN_DIR = REPO_ROOT / "tutor" / "golden"

EXPECTED_PROMPTS = {
    "prompt-explain@0.1.0.md",
    "prompt-persona-gen@0.1.0.md",
    "prompt-roleplay@0.1.0.md",
    "prompt-roleplay-debrief@0.1.0.md",
    "prompt-review@0.1.0.md",
    "prompt-judge@0.1.0.md",
}


def extract_prompts(text: str) -> dict[str, str]:
    pattern = re.compile(
        r"###\s+[0-9.]+\s+`(prompt-[a-z-]+@[0-9.]+\.md)`\s*\n+```\n(.*?)\n```",
        re.S,
    )
    found: dict[str, str] = {}
    for filename, body in pattern.findall(text):
        found[filename] = body.rstrip() + "\n"
    return found


def extract_golden_cases(text: str) -> list[dict]:
    for raw in re.findall(r"```json\n(.*?)```", text, re.S):
        data = json.loads(raw)
        if isinstance(data, list) and data and data[0].get("type") == "golden":
            return data
    raise RuntimeError("未在 docs/station-2-spec.md 中找到黄金对话 JSON 数组")


def main() -> None:
    text = SPEC_PATH.read_text(encoding="utf-8")

    PROMPTS_DIR.mkdir(parents=True, exist_ok=True)
    GOLDEN_DIR.mkdir(parents=True, exist_ok=True)

    prompts = extract_prompts(text)
    missing = EXPECTED_PROMPTS - set(prompts.keys())
    if missing:
        raise SystemExit(f"提示词抽取缺失: {sorted(missing)}")

    for fname, body in sorted(prompts.items()):
        (PROMPTS_DIR / fname).write_text(body, encoding="utf-8")

    golden_cases = extract_golden_cases(text)
    if len(golden_cases) != 24:
        raise SystemExit(f"预期抽取 24 条黄金对话，实际 {len(golden_cases)} 条")

    for case in golden_cases:
        cid = case["id"]
        (GOLDEN_DIR / f"{cid}.json").write_text(
            json.dumps(case, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    print(f"[extract_s2_assets] 抽取完成: prompts={len(prompts)} golden={len(golden_cases)}")
    print("  prompts:", ", ".join(sorted(prompts.keys())))


if __name__ == "__main__":
    main()
