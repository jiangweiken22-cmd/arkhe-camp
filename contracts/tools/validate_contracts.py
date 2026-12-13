#!/usr/bin/env python3
"""源点少年工作台 · 契约 Schema 与语义规则校验脚本。

校验范围：
1. contracts/content/examples/*.json（含 track-junior / track-senior 及 6 类内容 + 裁判输出）
2. docs/content-format.md 中抽取的全部 6 个 JSON 示例块
3. docs/station-2-spec.md 中抽取的全部 8 个 JSON 示例块（含 24 条黄金对话）
4. 内置 12 项反向拦截测试（practice_transcript、tts_text、try_it、缺 do_it/check_it、AI 卡缺 tool、body_md 超长、量规权重和≠1、track 含 TTS）
5. 可选 `--audit-cards <目录>`：只读审计外部知识卡目录（不修改任何文件），逐条列出与契约的差异

用法：
    python3 contracts/tools/validate_contracts.py
    python3 contracts/tools/validate_contracts.py --audit-cards /Users/ken/yw-dsflash/content/cards
"""
import argparse
import copy
import json
import re
import sys
from pathlib import Path

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

CONTRACTS_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = CONTRACTS_DIR.parent
CONTENT_SCHEMA_DIR = CONTRACTS_DIR / "content"
EXAMPLES_DIR = CONTENT_SCHEMA_DIR / "examples"

FORBIDDEN_EVIDENCE = {"practice_transcript"}

SCHEMA_FILES = {
    "common": CONTENT_SCHEMA_DIR / "common.schema.json",
    "card": CONTENT_SCHEMA_DIR / "card.schema.json",
    "rubric": CONTENT_SCHEMA_DIR / "rubric.schema.json",
    "template": CONTENT_SCHEMA_DIR / "template.schema.json",
    "hints": CONTENT_SCHEMA_DIR / "hints.schema.json",
    "role": CONTENT_SCHEMA_DIR / "role.schema.json",
    "golden": CONTENT_SCHEMA_DIR / "golden.schema.json",
    "judge_result": CONTENT_SCHEMA_DIR / "judge-result.schema.json",
    "track": CONTRACTS_DIR / "track.schema.json",
}


def build_validators():
    registry = Registry()
    schemas = {}
    for key, path in SCHEMA_FILES.items():
        schema = json.loads(path.read_text(encoding="utf-8"))
        schemas[key] = schema
        if "$id" in schema:
            registry = registry.with_resource(schema["$id"], Resource.from_contents(schema))
    validators = {}
    for key, schema in schemas.items():
        if key == "common":
            continue
        validators[key] = Draft202012Validator(schema, registry=registry)
    return validators


def detect_kind(obj: dict) -> str:
    if not isinstance(obj, dict):
        return "unknown"
    t = obj.get("type")
    if t in ("card", "rubric", "template", "hints", "role", "golden"):
        return t
    if "track" in obj and "stations" in obj and "layout" in obj:
        return "track"
    if "case_id" in obj and "results" in obj and "overall" in obj:
        return "judge_result"
    return "unknown"


def semantic_checks(kind: str, obj: dict) -> list[str]:
    errs = []
    if kind == "card":
        body = obj.get("body_md", "")
        non_ws = len(re.sub(r"\s", "", body))
        if non_ws > 300:
            errs.append(f"body_md 去空白字符 {non_ws} > 300（超过一屏上限）")
        if body.count("\n\n") > 3:
            errs.append(f"body_md 段落数 {body.count(chr(10)*2) + 1} > 4（超过一屏上限）")
        if (obj.get("domain") in ("ai", "ai_tools") or obj.get("strand") == "ai_thread") and not (obj.get("do_it") or {}).get("tool"):
            errs.append("AI 类卡 do_it.tool 必须为非空字符串")
    elif kind == "rubric":
        dims = obj.get("dimensions", [])
        total_w = sum(d.get("weight", 0) for d in dims)
        if abs(total_w - 1.0) > 1e-6:
            errs.append(f"dimensions.weight 之和为 {total_w:.6f}，必须等于 1")
        dim_ids = [d.get("id") for d in dims]
        if len(dim_ids) != len(set(dim_ids)):
            errs.append("dimensions.id 存在重复")
        for d in dims:
            ev_types = set((d.get("evidence") or {}).get("accepted_types", []))
            if FORBIDDEN_EVIDENCE & ev_types:
                errs.append(f"维度 {d.get('id')} accepted_types 含禁止类型 practice_transcript")
    elif kind == "template":
        secs = obj.get("sections", [])
        sec_ids = [s.get("id") for s in secs]
        if len(sec_ids) != len(set(sec_ids)):
            errs.append("sections.id 存在重复")
        req_ids = set((obj.get("submit_rule") or {}).get("required_section_ids", []))
        missing = req_ids - set(sec_ids)
        if missing:
            errs.append(f"submit_rule.required_section_ids 引用了不存在的区块: {sorted(missing)}")
    elif kind == "role":
        rule_ids = {r.get("id") for r in obj.get("reveal_rules", [])}
        hc = obj.get("hidden_card") or {}
        if hc.get("mode") == "fixed":
            for fact in hc.get("facts", []):
                if fact.get("reveal_rule_id") not in rule_ids:
                    errs.append(f"hidden_card.facts.{fact.get('id')} 引用了不存在的 reveal_rule_id={fact.get('reveal_rule_id')}")
    elif kind == "track":
        st_nums = [s.get("station") for s in obj.get("stations", [])]
        if st_nums != [1, 2, 3, 4, 5, 6]:
            errs.append(f"stations 必须按顺序覆盖 1..6，实际为 {st_nums}")
        ar = obj.get("age_range") or {}
        if ar.get("min", 0) >= ar.get("max", 0):
            errs.append("age_range.min 必须小于 age_range.max")
    return errs


def validate_object(validators: dict, obj: dict, kind: str = None) -> list[str]:
    k = kind or detect_kind(obj)
    if k not in validators:
        return [f"无法识别对象类型: {k}"]
    errs = []
    for e in sorted(validators[k].iter_errors(obj), key=lambda x: list(x.path)):
        loc = ".".join(str(p) for p in e.path) or "<root>"
        errs.append(f"[schema:{k} @ {loc}] {e.message}")
    errs.extend(f"[semantic:{k}] {m}" for m in semantic_checks(k, obj))
    return errs


def extract_md_json_blocks(md_path: Path):
    text = md_path.read_text(encoding="utf-8")
    blocks = []
    for idx, raw in enumerate(re.findall(r"```json\n(.*?)```", text, re.S), 1):
        data = json.loads(raw)
        items = data if isinstance(data, list) else [data]
        blocks.append((idx, items))
    return blocks


def run_negative_tests(validators: dict) -> tuple[int, int, list[str]]:
    base_card = json.loads((EXAMPLES_DIR / "card-s2-mom-test.json").read_text(encoding="utf-8"))
    ai_card = json.loads((EXAMPLES_DIR / "card-x-ai-sort-quotes.json").read_text(encoding="utf-8"))
    base_rubric = json.loads((EXAMPLES_DIR / "rubric-s2-junior.json").read_text(encoding="utf-8"))
    base_tpl = json.loads((EXAMPLES_DIR / "tpl-s2-junior.json").read_text(encoding="utf-8"))
    base_gold = json.loads((EXAMPLES_DIR / "gold-s2-review-01.json").read_text(encoding="utf-8"))
    base_track = json.loads((EXAMPLES_DIR / "track-junior.json").read_text(encoding="utf-8"))

    cases = []

    # 1. 量规含 practice_transcript
    r1 = copy.deepcopy(base_rubric)
    r1["dimensions"][0]["evidence"]["accepted_types"].append("practice_transcript")
    cases.append(("rubric含practice_transcript", "rubric", r1))

    # 2. 模板 evidence_slot 含 practice_transcript
    t1 = copy.deepcopy(base_tpl)
    t1["sections"][2]["evidence_slot"]["accepted_types"].append("practice_transcript")
    cases.append(("template含practice_transcript", "template", t1))

    # 3. 黄金对话 evidence_list 含 practice_transcript
    g1 = copy.deepcopy(base_gold)
    g1["setup"]["evidence_list"].append({"type": "practice_transcript", "section": "interviews", "item": 0})
    cases.append(("golden含practice_transcript", "golden", g1))

    # 4. 知识卡含禁止字段 tts_text
    c1 = copy.deepcopy(base_card)
    c1["tts_text"] = "朗读正文"
    cases.append(("card含tts_text", "card", c1))

    # 5. 知识卡含禁止字段 try_it
    c2 = copy.deepcopy(base_card)
    c2["try_it"] = "旧版试一试"
    cases.append(("card含try_it", "card", c2))

    # 6. 知识卡缺 do_it
    c3 = copy.deepcopy(base_card)
    del c3["do_it"]
    cases.append(("card缺do_it", "card", c3))

    # 7. 知识卡缺 check_it
    c4 = copy.deepcopy(base_card)
    del c4["check_it"]
    cases.append(("card缺check_it", "card", c4))

    # 8. AI 工具类卡 do_it.tool 为 null
    c5 = copy.deepcopy(ai_card)
    c5["do_it"]["tool"] = None
    cases.append(("AI卡do_it.tool为空", "card", c5))

    # 9. 知识卡 body_md 超过 300 非空白字符
    c6 = copy.deepcopy(base_card)
    c6["body_md"] = "真" * 305
    cases.append(("card讲解body_md超300字", "card", c6))

    # 10. check_it.method=rubric 但缺 rubric_dimension_ids
    c7 = copy.deepcopy(ai_card)
    del c7["check_it"]["rubric_dimension_ids"]
    cases.append(("card_rubric缺dimension_ids", "card", c7))

    # 11. 量规维度权重和不等于 1
    r2 = copy.deepcopy(base_rubric)
    r2["dimensions"][0]["weight"] = 0.50
    cases.append(("rubric权重和不为1", "rubric", r2))

    # 12. track 配置含 tts_enabled
    tr1 = copy.deepcopy(base_track)
    tr1["input"]["tts_enabled"] = True
    cases.append(("track含tts_enabled", "track", tr1))

    passed = 0
    failures = []
    for name, kind, payload in cases:
        errs = validate_object(validators, payload, kind=kind)
        if errs:
            passed += 1
            print(f"  PASS [REJECTED] {name}: {errs[0]}")
        else:
            failures.append(f"反向用例未拦截: {name}")
            print(f"  FAIL [ESCAPED ] {name}: 预期报错但校验通过！")
    return passed, len(cases), failures


def main():
    parser = argparse.ArgumentParser(description="校验 contracts/ 下所有 JSON Schema 与示例")
    parser.add_argument(
        "--audit-cards",
        type=Path,
        default=None,
        help="可选：只读审计外部知识卡目录（如 /Users/ken/yw-dsflash/content/cards）",
    )
    parser.add_argument(
        "--audit-dir",
        type=Path,
        default=None,
        help="可选：只读递归审计外部 content/ 目录（自动识别 card/rubric/template/hints/role/golden）",
    )
    parser.add_argument(
        "--strict-audit",
        action="store_true",
        help="若指定，外部只读审计发现差异时也以非零退出码结束",
    )
    args = parser.parse_args()

    validators = build_validators()
    hard_errors = []

    # 1. contracts/content/examples/*.json
    print("=== [1/4] 校验 contracts/content/examples/*.json ===")
    ex_files = sorted(EXAMPLES_DIR.glob("*.json"))
    for p in ex_files:
        obj = json.loads(p.read_text(encoding="utf-8"))
        kind = detect_kind(obj)
        errs = validate_object(validators, obj, kind=kind)
        if errs:
            hard_errors.extend(f"{p.name}: {e}" for e in errs)
            print(f"  FAIL {p.name} ({kind}): {errs}")
        else:
            print(f"  OK   {p.name} ({kind})")

    # 2. docs/content-format.md（全部 6 个 JSON 块）
    print("=== [2/4] 校验 docs/content-format.md（全部 6 个 JSON 块） ===")
    cf_path = REPO_ROOT / "docs/content-format.md"
    cf_blocks = extract_md_json_blocks(cf_path)
    for idx, items in cf_blocks:
        for obj in items:
            kind = detect_kind(obj)
            label = obj.get("id") or obj.get("case_id") or f"block-{idx}"
            errs = validate_object(validators, obj, kind=kind)
            if errs:
                hard_errors.extend(f"content-format.md block {idx} ({label}): {e}" for e in errs)
                print(f"  FAIL block {idx} ({kind}: {label}): {errs}")
            else:
                print(f"  OK   block {idx} ({kind}: {label})")

    # 3. docs/station-2-spec.md（全部 8 个 JSON 块，含 24 条黄金对话）
    print("=== [3/4] 校验 docs/station-2-spec.md（全部 8 个 JSON 块 / 31 个对象） ===")
    s2_path = REPO_ROOT / "docs/station-2-spec.md"
    s2_blocks = extract_md_json_blocks(s2_path)
    for idx, items in s2_blocks:
        block_errs = []
        kinds = set()
        for obj in items:
            kind = detect_kind(obj)
            kinds.add(kind)
            errs = validate_object(validators, obj, kind=kind)
            if errs:
                label = obj.get("id") or f"block-{idx}"
                block_errs.extend(f"{label}: {e}" for e in errs)
        if block_errs:
            hard_errors.extend(f"station-2-spec.md block {idx}: {e}" for e in block_errs)
            print(f"  FAIL block {idx} ({'/'.join(sorted(kinds))}, {len(items)} items): {block_errs[:3]}")
        else:
            label = items[0].get("id") if len(items) == 1 else f"{len(items)} items"
            print(f"  OK   block {idx} ({'/'.join(sorted(kinds))}: {label})")

    # 4. 反向测试套件
    print("=== [4/4] 反向测试（预期全部准确报错拦截） ===")
    neg_ok, neg_total, neg_fail = run_negative_tests(validators)
    hard_errors.extend(neg_fail)
    print(f"反向测试结果：{neg_ok}/{neg_total} 项准确拦截")

    # 5. 可选：只读审计外部知识卡或完整 content/ 目录
    audit_diffs = []
    if args.audit_cards:
        print(f"=== [只读审计] {args.audit_cards} ===")
        card_files = sorted(args.audit_cards.glob("*.json"))
        ok_cnt = 0
        for p in card_files:
            obj = json.loads(p.read_text(encoding="utf-8"))
            errs = validate_object(validators, obj, kind="card")
            if errs:
                audit_diffs.append((p.name, errs))
                print(f"  DIFF {p.name}: {'; '.join(errs)}")
            else:
                ok_cnt += 1
                print(f"  OK   {p.name}")
        print(f"外部知识卡只读审计汇总：{ok_cnt}/{len(card_files)} 完全通过，{len(audit_diffs)} 存在契约差异")
        if args.strict_audit and audit_diffs:
            hard_errors.extend(f"{n}: {e}" for n, es in audit_diffs for e in es)

    if args.audit_dir:
        print(f"=== [只读交叉校验] {args.audit_dir} ===")
        all_files = sorted(args.audit_dir.rglob("*.json"))
        ok_cnt = 0
        dir_diffs = []
        by_kind = {}
        for p in all_files:
            obj = json.loads(p.read_text(encoding="utf-8"))
            kind = detect_kind(obj)
            by_kind[kind] = by_kind.get(kind, 0) + 1
            rel = p.relative_to(args.audit_dir)
            errs = validate_object(validators, obj, kind=kind)
            if errs:
                dir_diffs.append((str(rel), errs))
                print(f"  DIFF {rel} ({kind}): {'; '.join(errs)}")
            else:
                ok_cnt += 1
                print(f"  OK   {rel} ({kind})")
        print(f"外部 content/ 只读交叉校验汇总：{ok_cnt}/{len(all_files)} 完全通过，{len(dir_diffs)} 存在契约差异；分布={by_kind}")
        if args.strict_audit and dir_diffs:
            hard_errors.extend(f"{n}: {e}" for n, es in dir_diffs for e in es)

    if hard_errors:
        print(f"\nVALIDATION FAILED ({len(hard_errors)} errors)")
        for e in hard_errors:
            print("  -", e)
        sys.exit(1)
    print("\nALL CONTRACT SCHEMA & NEGATIVE TESTS PASSED")


if __name__ == "__main__":
    main()
