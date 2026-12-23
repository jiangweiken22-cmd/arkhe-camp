#!/usr/bin/env python3
"""源点少年工作台 · 契约 Schema 与语义规则校验脚本（D6 v0.1.1）。

校验范围：
1. contracts/content/examples/*.json（含 track-junior / track-senior、8 类内容与 D6 stance/twin/lecture/range 示例）
2. docs/content-format.md 中抽取的全部 JSON 示例块
3. docs/station-2-spec.md 中抽取的全部 JSON 示例块（含 24 条黄金对话）
4. 内置 21 项反向拦截测试（含 D0/D3 基础红线 + D6 非规范工具名、验一验三条硬规则、stance 必填与 keys 互斥、lecture/range 约束）
5. 可选 `--audit-cards <目录>` / `--audit-dir <目录>`：只读审计外部或本仓 content/ 目录（不修改任何文件）

用法：
    python3 contracts/tools/validate_contracts.py
    python3 contracts/tools/validate_contracts.py --audit-dir content --strict-audit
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

FORBIDDEN_EVIDENCE = {"practice_transcript", "panel_simulation"}
CANONICAL_AI_TOOLS = {
    "造物台·拼提示词",
    "造物台·对照实验",
    "造物台·造原型",
    "造物台·写考卷",
    "造物台·工具卡",
    "语音转文字",
    "看图模型",
    "练习场",
}

SCHEMA_FILES = {
    "common": CONTENT_SCHEMA_DIR / "common.schema.json",
    "card": CONTENT_SCHEMA_DIR / "card.schema.json",
    "rubric": CONTENT_SCHEMA_DIR / "rubric.schema.json",
    "template": CONTENT_SCHEMA_DIR / "template.schema.json",
    "hints": CONTENT_SCHEMA_DIR / "hints.schema.json",
    "role": CONTENT_SCHEMA_DIR / "role.schema.json",
    "lecture": CONTENT_SCHEMA_DIR / "lecture.schema.json",
    "range": CONTENT_SCHEMA_DIR / "range.schema.json",
    "seminar": CONTENT_SCHEMA_DIR / "seminar.schema.json",
    "debate": CONTENT_SCHEMA_DIR / "debate.schema.json",
    "simulation": CONTENT_SCHEMA_DIR / "simulation.schema.json",
    "elective": CONTENT_SCHEMA_DIR / "elective.schema.json",
    "catalog_course": CONTENT_SCHEMA_DIR / "catalog-course.schema.json",
    "golden": CONTENT_SCHEMA_DIR / "golden.schema.json",
    "judge_result": CONTENT_SCHEMA_DIR / "judge-result.schema.json",
    "track": CONTRACTS_DIR / "track.schema.json",
}

NEW_PILLAR_DIRS = ("seminars", "debates", "simulations", "electives")

# 验一验规则 2：method=real_person 时严禁用练习场/AI角色/分身代替真人
REAL_PERSON_PRACTICE_SUBSTITUTE_RE = re.compile(
    r"(或在练习场|在练习场|或找\s*AI\s*角色|找\s*AI\s*角色|或问分身|问分身|用陪练代替)"
)
# 验一验规则 1：不预设结果（未写成双分支时拦截典型预设好结果的写法）
PRESET_OUTCOME_RE = re.compile(
    r"(利润是正数|完成率更低|复算结果和\s*AI\s*一致|查证结果和\s*AI\s*的猜测不一样|再调时不再报错|不再报错)"
)
DUAL_BRANCH_GUARD_RE = re.compile(r"(否则|如果|负数时|没差异|照实写|印证或推翻|都算)")
# 验一验规则 3：纯主观感受（缺少任何可复核产物词）
SUBJECTIVE_ONLY_RE = re.compile(r"^(孩子|自己|对方)?(觉得|感觉|表示)(很)?(满意|不错|喜欢|开心|可以)[。！!.]?$")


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
    if t in (
        "card",
        "rubric",
        "template",
        "hints",
        "role",
        "lecture",
        "range",
        "seminar",
        "debate",
        "simulation",
        "elective",
        "golden",
    ):
        return t
    if "schema_version" in obj and "courses" in obj and isinstance(obj.get("courses"), list):
        return "catalog_course"
    if "track" in obj and "stations" in obj and "layout" in obj:
        return "track"
    if "case_id" in obj and "results" in obj and "overall" in obj:
        return "judge_result"
    return "unknown"


def is_canonical_tool(tool: str) -> bool:
    if tool in CANONICAL_AI_TOOLS:
        return True
    parts = [p.strip() for p in tool.split("+")]
    if len(parts) == 2 and all(p in CANONICAL_AI_TOOLS for p in parts) and parts[0] != parts[1]:
        return True
    return False


CURRICULUM_UNIT_RE = re.compile(r"^(U[1-6]|B[1-7]|G[1-4])$")
EVENT_ID_RE = re.compile(r"^(0[1-9]|1[0-5])$")
WEEK_ID_RE = re.compile(r"^W([1-9]|1[0-2])$")
VALID_AGE_TRACKS = {"track_a", "track_b", "track_c", "adult"}
VALID_PILLAR_TYPES = {
    "core_required",
    "elective",
    "knowledge_frontier",
    "cross_disciplinary",
    "case_seminar",
    "structured_debate",
    "lab_practicum",
}
ALLOWED_OS_LICENSES = {
    "Original",
    "MIT",
    "Apache-2.0",
    "BSD-3-Clause",
    "ISC",
    "CC0-1.0",
    "CC-BY-3.0",
    "CC-BY-4.0",
    "External-Link-Only",
}
PERMISSIVE_ADAPT_LICENSES = {
    "MIT",
    "Apache-2.0",
    "BSD-3-Clause",
    "ISC",
    "CC0-1.0",
    "CC-BY-3.0",
    "CC-BY-4.0",
}
ASCII_LETTER_RE = re.compile(r"[A-Za-z]{2,}")
CJK_RE = re.compile(r"[\u4e00-\u9fff]")
FORBIDDEN_INTERNAL_TAGS_RE = re.compile(r"(AI教育出海|OPC辅助|跨境咨询|远程教学)")


def has_bilingual_en_fields(obj: dict) -> bool:
    t = obj.get("title_en")
    s = obj.get("summary_en")
    b = obj.get("body_en")
    kp = obj.get("key_points_en")
    has_title = isinstance(t, str) and bool(t.strip()) and bool(ASCII_LETTER_RE.search(t))
    has_summary = isinstance(s, str) and bool(s.strip()) and bool(ASCII_LETTER_RE.search(s))
    has_body = isinstance(b, str) and bool(b.strip()) and bool(ASCII_LETTER_RE.search(b))
    has_kp = isinstance(kp, list) and len(kp) > 0 and all(isinstance(x, str) and bool(x.strip()) for x in kp)
    return has_title and has_summary and (has_body or has_kp)


def check_bilingual_and_compliance(obj: dict, require_all: bool = False) -> list[str]:
    """D13: 校验中英双语字段、合法开源出处及文案红线。"""
    errs = []
    serialized = json.dumps(obj, ensure_ascii=False)
    m_tag = FORBIDDEN_INTERNAL_TAGS_RE.search(serialized)
    if m_tag:
        errs.append(f"命中禁用的内部业务标签: {m_tag.group(0)!r}")

    if "open_source_ref" in obj and obj["open_source_ref"] is not None:
        ref = obj["open_source_ref"]
        if not isinstance(ref, dict) or ref.get("license") not in ALLOWED_OS_LICENSES:
            errs.append(f"open_source_ref.license 不在白名单 {sorted(ALLOWED_OS_LICENSES)} 中，实际为 {ref!r}")
        else:
            scope = ref.get("usage_scope")
            lic = ref.get("license")
            if scope == "adapted_permissive" and lic not in PERMISSIVE_ADAPT_LICENSES:
                errs.append(f"open_source_ref.usage_scope=adapted_permissive 仅允许宽松开源许可，实际为 {lic!r}")
            if scope == "external_link_only" or lic == "External-Link-Only":
                url_val = str(ref.get("url") or "").strip()
                if not url_val.startswith("https://"):
                    errs.append(f"external_link_only 条目必须提供合法 https:// URL，实际为 {url_val!r}")
                for note_key in ("adaptation_note", "summary"):
                    nv = ref.get(note_key)
                    if isinstance(nv, str) and len(nv) > 320:
                        errs.append(f"external_link_only.{note_key} 长度 {len(nv)} > 320")

    if "pillar_type" in obj and obj["pillar_type"] is not None:
        if obj["pillar_type"] not in VALID_PILLAR_TYPES:
            errs.append(f"pillar_type={obj['pillar_type']!r} 不在六大支柱白名单中")

    for en_key in ("title_en", "summary_en", "body_en"):
        if en_key in obj and obj[en_key] is not None:
            val = obj[en_key]
            if not isinstance(val, str) or not val.strip() or not ASCII_LETTER_RE.search(val):
                errs.append(f"{en_key} 必须为非空有效英文内容")
            elif CJK_RE.search(val):
                errs.append(f"{en_key} 不可混杂中文字符: {val[:40]!r}")

    if "key_points_en" in obj and obj["key_points_en"] is not None:
        kp = obj["key_points_en"]
        if not isinstance(kp, list) or not kp or any(not isinstance(x, str) or not ASCII_LETTER_RE.search(x) for x in kp):
            errs.append("key_points_en 必须为非空英文要点数组")
        elif any(CJK_RE.search(x) for x in kp):
            errs.append("key_points_en 不可混杂中文字符")

    if require_all:
        if not has_bilingual_en_fields(obj):
            errs.append("strict-audit 要求包含完整英文双语字段（title_en + summary_en + body_en/key_points_en）")
    return errs


def check_curriculum_6d(obj: dict, require_all: bool = False) -> list[str]:
    """校验《2027–2028 课程大纲与知识库体系》6 维元数据字段。"""
    errs = []
    if require_all:
        for req_f in ("unit", "event_ids", "week_ids", "difficulty", "duration_minutes", "age_tracks"):
            if req_f not in obj or obj[req_f] is None:
                errs.append(f"缺少大纲 6 维元数据字段: {req_f}")
    if "unit" in obj and obj["unit"] is not None:
        if not isinstance(obj["unit"], str) or not CURRICULUM_UNIT_RE.match(obj["unit"]):
            errs.append(f"unit={obj['unit']!r} 不符合 U1–U6 / B1–B7 / G1–G4 规范")
    if "event_ids" in obj and obj["event_ids"] is not None:
        evs = obj["event_ids"]
        if not isinstance(evs, list) or not evs or any(not isinstance(x, str) or not EVENT_ID_RE.match(x) for x in evs):
            errs.append(f"event_ids={evs!r} 必须为非空数组且每项匹配 01–15")
    if "week_ids" in obj and obj["week_ids"] is not None:
        wks = obj["week_ids"]
        if not isinstance(wks, list) or not wks or any(not isinstance(x, str) or not WEEK_ID_RE.match(x) for x in wks):
            errs.append(f"week_ids={wks!r} 必须为非空数组且每项匹配 W1–W12")
    if "difficulty" in obj and obj["difficulty"] is not None:
        d = obj["difficulty"]
        if isinstance(d, bool) or (isinstance(d, int) and not (1 <= d <= 5)) or (isinstance(d, str) and d not in ("intro", "advanced")) or (not isinstance(d, (int, str))):
            errs.append(f"difficulty={d!r} 必须为 1–5 整数或 intro/advanced")
        elif require_all and not (isinstance(d, int) and not isinstance(d, bool) and 1 <= d <= 5):
            errs.append(f"strict-audit 要求大纲 6 维 difficulty 为 1–5 整数，实际为 {d!r}")
    if "duration_minutes" in obj and obj["duration_minutes"] is not None:
        dm = obj["duration_minutes"]
        if isinstance(dm, bool) or not isinstance(dm, int) or not (1 <= dm <= 360):
            errs.append(f"duration_minutes={dm!r} 必须为 1–360 整数分钟")
    if "age_tracks" in obj and obj["age_tracks"] is not None:
        at = obj["age_tracks"]
        if not isinstance(at, list) or not at or any(x not in VALID_AGE_TRACKS for x in at):
            errs.append(f"age_tracks={at!r} 必须为 track_a/track_b/track_c/adult 非空子集")
    return errs


def semantic_checks(kind: str, obj: dict, strict_curriculum: bool = False) -> list[str]:
    errs = []
    if kind in ("card", "rubric", "template", "hints", "role", "lecture", "range"):
        errs.extend(check_curriculum_6d(obj, require_all=strict_curriculum))
        errs.extend(check_bilingual_and_compliance(obj, require_all=strict_curriculum))
    elif kind in ("seminar", "debate", "simulation", "elective"):
        errs.extend(check_curriculum_6d(obj, require_all=False))
        errs.extend(check_bilingual_and_compliance(obj, require_all=False))
        for extra_list in ("green_resources", "external_further_reading"):
            refs = obj.get(extra_list)
            if isinstance(refs, list):
                for idx, ref in enumerate(refs):
                    if isinstance(ref, dict):
                        sub_errs = check_bilingual_and_compliance({"open_source_ref": ref}, require_all=False)
                        errs.extend(f"{extra_list}[{idx}]: {e}" for e in sub_errs)
    if kind == "card":
        body = obj.get("body_md", "")
        non_ws = len(re.sub(r"\s", "", body))
        if non_ws > 300:
            errs.append(f"body_md 去空白字符 {non_ws} > 300（超过一屏上限）")
        if body.count("\n\n") > 3:
            errs.append(f"body_md 段落数 {body.count(chr(10)*2) + 1} > 4（超过一屏上限）")
        do_it = obj.get("do_it") or {}
        tool = do_it.get("tool")
        is_ai = obj.get("domain") in ("ai", "ai_tools") or obj.get("strand") == "ai_thread"
        if is_ai and not tool:
            errs.append("AI 类卡 do_it.tool 必须为非空规范工具名")
        if tool is not None:
            if not isinstance(tool, str) or not is_canonical_tool(tool):
                errs.append(f"do_it.tool={tool!r} 不是 D6 规范工具名（仅允许 8 个规范名或两步组合）")
            elif "造物台·工具卡" in tool and obj.get("tracks") == ["junior"]:
                errs.append("造物台·工具卡 仅对 senior 开放，不能配置为仅 junior 适用")

        # 验一验三条硬规则（docs/content-format.md §1）
        check_it = obj.get("check_it") or {}
        method = check_it.get("method")
        c_text = str(check_it.get("text") or "")
        pass_signal = str(check_it.get("pass_signal") or "")
        if method == "real_person" and REAL_PERSON_PRACTICE_SUBSTITUTE_RE.search(c_text + " " + pass_signal):
            errs.append("check_it 违反硬规则②（method=real_person 不允许用练习场/AI角色/分身代替真人）")
        if PRESET_OUTCOME_RE.search(pass_signal) and not DUAL_BRANCH_GUARD_RE.search(pass_signal):
            errs.append(f"check_it.pass_signal 违反硬规则①（不预设结果）：{pass_signal!r}")
        if SUBJECTIVE_ONLY_RE.match(pass_signal.strip()):
            errs.append(f"check_it.pass_signal 违反硬规则③（须能被第三方复核，不能仅为主观感受）：{pass_signal!r}")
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
        hc_mode = hc.get("mode")
        fixed_fact_ids = set()
        if hc_mode == "fixed":
            for fact in hc.get("facts", []):
                fixed_fact_ids.add(fact.get("id"))
                if fact.get("reveal_rule_id") not in rule_ids:
                    errs.append(f"hidden_card.facts.{fact.get('id')} 引用了不存在的 reveal_rule_id={fact.get('reveal_rule_id')}")
        stance = obj.get("stance")
        if stance:
            key_ids = [k.get("id") for k in stance.get("keys", [])]
            if len(key_ids) != len(set(key_ids)):
                errs.append("stance.keys.id 存在重复")
            for k in stance.get("keys", []):
                has_fids = "requires_fact_ids" in k
                has_cats = "requires_categories" in k
                if has_fids and has_cats:
                    errs.append(f"stance.keys.{k.get('id')} 同时填了 requires_fact_ids 和 requires_categories（必须互斥）")
                if hc_mode == "fixed":
                    if not has_fids:
                        errs.append(f"hidden_card.mode=fixed 时 stance.keys.{k.get('id')} 必须使用 requires_fact_ids")
                    else:
                        bad = set(k.get("requires_fact_ids", [])) - fixed_fact_ids
                        if bad:
                            errs.append(f"stance.keys.{k.get('id')} 引用了不存在的 fact_id: {sorted(bad)}")
                elif hc_mode == "generated":
                    if not has_cats:
                        errs.append(f"hidden_card.mode=generated 时 stance.keys.{k.get('id')} 必须使用 requires_categories")
    elif kind == "lecture":
        acts = obj.get("acts", [])
        if not (1 <= len(acts) <= 3):
            errs.append(f"lecture.acts 数量为 {len(acts)}，必须在 1–3 幕之间")
        for idx, act in enumerate(acts, 1):
            nar = str(act.get("narration") or "")
            non_ws = len(re.sub(r"\s", "", nar))
            if non_ws > 120:
                errs.append(f"lecture.acts[{idx}].narration 去空白字符 {non_ws} > 120")
    elif kind == "range":
        for field in ("broken_prompt", "symptom", "pass_rule", "hint_ladder_id"):
            if not str(obj.get(field) or "").strip():
                errs.append(f"range.{field} 不能为空")
        if strict_curriculum and not str(obj.get("fault_type") or "").strip():
            errs.append("strict-audit 要求 range 必须填写 fault_type")
    elif kind == "track":
        st_nums = [s.get("station") for s in obj.get("stations", [])]
        if st_nums != [1, 2, 3, 4, 5, 6]:
            errs.append(f"stations 必须按顺序覆盖 1..6，实际为 {st_nums}")
        ar = obj.get("age_range") or {}
        if ar.get("min", 0) >= ar.get("max", 0):
            errs.append("age_range.min 必须小于 age_range.max")
    return errs


def validate_object(validators: dict, obj: dict, kind: str = None, strict_curriculum: bool = False) -> list[str]:
    k = kind or detect_kind(obj)
    if k not in validators:
        return [f"无法识别对象类型: {k}"]
    errs = []
    for e in sorted(validators[k].iter_errors(obj), key=lambda x: list(x.path)):
        loc = ".".join(str(p) for p in e.path) or "<root>"
        errs.append(f"[schema:{k} @ {loc}] {e.message}")
    errs.extend(f"[semantic:{k}] {m}" for m in semantic_checks(k, obj, strict_curriculum=strict_curriculum))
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
    base_role = json.loads((EXAMPLES_DIR / "role-s2-polite-user.json").read_text(encoding="utf-8"))
    base_lecture = json.loads((EXAMPLES_DIR / "lec-ai-hallucination.json").read_text(encoding="utf-8"))
    base_range = json.loads((EXAMPLES_DIR / "range-ai-hallucination.json").read_text(encoding="utf-8"))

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

    # === D6 新增反向拦截用例 ===
    # 13. AI 卡使用非规范工具名（如开放聊天框/外部工具）
    c8 = copy.deepcopy(ai_card)
    c8["do_it"]["tool"] = "AI 对话工具"
    cases.append(("D6_AI卡非规范工具名", "card", c8))

    # 14. 验一验规则②：real_person 允许用练习场代替真人
    c9 = copy.deepcopy(base_card)
    c9["check_it"]["text"] = "找 1 个真人或在练习场找 AI 角色问一遍。"
    cases.append(("D6_验一验用练习场替真人", "card", c9))

    # 15. 验一验规则①：pass_signal 预设好结果
    c10 = copy.deepcopy(base_card)
    c10["check_it"]["method"] = "data"
    c10["check_it"]["pass_signal"] = "利润是正数"
    cases.append(("D6_验一验预设正利润结果", "card", c10))

    # 16. ②–⑤ 站用户角色卡缺少 stance
    ro1 = copy.deepcopy(base_role)
    del ro1["stance"]
    cases.append(("D6_用户角色卡缺stance", "role", ro1))

    # 17. generated 模式角色卡 stance.keys 误用 requires_fact_ids
    ro2 = copy.deepcopy(base_role)
    ro2["stance"]["keys"][0] = {
        "id": "k-past-behavior",
        "trigger": "asks_past_behavior",
        "requires_fact_ids": ["f1"],
        "once": True,
    }
    cases.append(("D6_generated角色误用requires_fact_ids", "role", ro2))

    # 18. stance.keys 同时填写 requires_fact_ids 与 requires_categories（违反互斥）
    ro3 = copy.deepcopy(base_role)
    ro3["stance"]["keys"][0]["requires_fact_ids"] = ["f1"]
    cases.append(("D6_stance_key互斥冲突", "role", ro3))

    # 19. lecture 单幕 narration 超 120 字
    lec1 = copy.deepcopy(base_lecture)
    lec1["acts"][0]["narration"] = "讲" * 125
    cases.append(("D6_讲堂narration超120字", "lecture", lec1))

    # 20. lecture 超过 3 幕
    lec2 = copy.deepcopy(base_lecture)
    lec2["acts"].append(copy.deepcopy(lec2["acts"][0]))
    cases.append(("D6_讲堂超过3幕", "lecture", lec2))

    # 21. range id 前缀不合规
    rg1 = copy.deepcopy(base_range)
    rg1["id"] = "bad-range-01"
    cases.append(("D6_靶场id前缀违规", "range", rg1))

    # 22. D12 大纲 6 维元数据：非法 unit
    c11 = copy.deepcopy(base_card)
    c11["unit"] = "X9"
    cases.append(("D12_非法大纲unit编码", "card", c11))

    # 23. D12 大纲 6 维元数据：非法 event_ids / week_ids / age_tracks
    c12 = copy.deepcopy(base_card)
    c12["event_ids"] = ["99"]
    cases.append(("D12_非法event_ids超范围", "card", c12))

    c13 = copy.deepcopy(base_card)
    c13["week_ids"] = ["W15"]
    cases.append(("D12_非法week_ids超范围", "card", c13))

    c14 = copy.deepcopy(base_card)
    c14["age_tracks"] = ["unknown_track"]
    cases.append(("D12_非法age_tracks值", "card", c14))

    # 24-26. D13 双语契约、开源协议红线与内部标签红线
    c15 = copy.deepcopy(base_card)
    c15["open_source_ref"] = {"source": "non-commercial-book", "license": "CC-BY-NC-SA"}
    cases.append(("D13_非商用开源协议拦截", "card", c15))

    c16 = copy.deepcopy(base_card)
    c16["title_en"] = "混杂中文 Title"
    cases.append(("D13_英文标题混杂中文拦截", "card", c16))

    c17 = copy.deepcopy(base_card)
    c17["summary"] = "面向AI教育出海的商业卡"
    cases.append(("D13_禁用内部业务标签拦截", "card", c17))

    # 27-30. 六大支柱与双绿许可扩展反向拦截
    c18 = copy.deepcopy(base_card)
    c18["open_source_ref"] = {
        "source": "External NC Textbook",
        "license": "External-Link-Only",
        "usage_scope": "external_link_only",
    }
    cases.append(("D14_external_link_only缺URL拦截", "card", c18))

    c19 = copy.deepcopy(base_card)
    c19["open_source_ref"] = {
        "source": "Misdeclared Adapt",
        "license": "External-Link-Only",
        "usage_scope": "adapted_permissive",
        "url": "https://example.com/book",
    }
    cases.append(("D14_adapted_permissive禁标External-Link-Only", "card", c19))

    c20 = copy.deepcopy(base_card)
    c20["pillar_type"] = "unknown_pillar"
    cases.append(("D14_非法pillar_type拦截", "card", c20))

    sem_bad = {
        "id": "sem-bad-tts",
        "type": "seminar",
        "version": "1.0.0",
        "status": "draft",
        "locale": "zh-CN",
        "updated_at": "2026-12-23",
        "authors": ["arkhe"],
        "title": "测试讨论课",
        "summary": "摘要",
        "pillar_type": "case_seminar",
        "tts_text": "违规自动朗读",
    }
    cases.append(("D14_seminar含tts_text拦截", "seminar", sem_bad))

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


def filter_legacy_d0_role_doc_err(kind: str, obj: dict, errs: list[str]) -> list[str]:
    """docs/content-format.md 与 docs/station-2-spec.md 为 D0 历史冻结文档，其中的 role 示例早于 D6 stance。"""
    if kind == "role" and obj.get("id") in ("role-s2-example", "role-s2-polite-user"):
        return [e for e in errs if "'stance' is a required property" not in e]
    return errs


def main():
    parser = argparse.ArgumentParser(description="校验 contracts/ 下所有 JSON Schema 与示例")
    parser.add_argument(
        "--audit-cards",
        type=Path,
        default=None,
        help="可选：只读审计外部知识卡目录（如 ./content/cards）",
    )
    parser.add_argument(
        "--audit-dir",
        type=Path,
        default=None,
        help="可选：只读递归审计 content/ 目录（自动识别 card/rubric/template/hints/role/lecture/range/golden）",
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

    # 2. docs/content-format.md（全部 JSON 块）
    print("=== [2/4] 校验 docs/content-format.md（全部 JSON 块） ===")
    cf_path = REPO_ROOT / "docs/content-format.md"
    cf_blocks = extract_md_json_blocks(cf_path)
    for idx, items in cf_blocks:
        for obj in items:
            kind = detect_kind(obj)
            label = obj.get("id") or obj.get("case_id") or f"block-{idx}"
            raw_errs = validate_object(validators, obj, kind=kind)
            errs = filter_legacy_d0_role_doc_err(kind, obj, raw_errs)
            note = " [D0 doc snapshot: pre-D6 stance]" if len(errs) < len(raw_errs) else ""
            if errs:
                hard_errors.extend(f"content-format.md block {idx} ({label}): {e}" for e in errs)
                print(f"  FAIL block {idx} ({kind}: {label}): {errs}")
            else:
                print(f"  OK   block {idx} ({kind}: {label}){note}")

    # 3. docs/station-2-spec.md（全部 8 个 JSON 块，含 24 条黄金对话）
    print("=== [3/4] 校验 docs/station-2-spec.md（全部 8 个 JSON 块 / 31 个对象） ===")
    s2_path = REPO_ROOT / "docs/station-2-spec.md"
    s2_blocks = extract_md_json_blocks(s2_path)
    for idx, items in s2_blocks:
        block_errs = []
        kinds = set()
        had_d0_note = False
        for obj in items:
            kind = detect_kind(obj)
            kinds.add(kind)
            raw_errs = validate_object(validators, obj, kind=kind)
            errs = filter_legacy_d0_role_doc_err(kind, obj, raw_errs)
            if len(errs) < len(raw_errs):
                had_d0_note = True
            if errs:
                label = obj.get("id") or f"block-{idx}"
                block_errs.extend(f"{label}: {e}" for e in errs)
        note = " [D0 doc snapshot: pre-D6 stance]" if had_d0_note else ""
        if block_errs:
            hard_errors.extend(f"station-2-spec.md block {idx}: {e}" for e in block_errs)
            print(f"  FAIL block {idx} ({'/'.join(sorted(kinds))}, {len(items)} items): {block_errs[:3]}")
        else:
            label = items[0].get("id") if len(items) == 1 else f"{len(items)} items"
            print(f"  OK   block {idx} ({'/'.join(sorted(kinds))}: {label}){note}")

    # 4. 反向测试套件
    print("=== [4/4] 反向测试（预期全部准确报错拦截） ===")
    neg_ok, neg_total, neg_fail = run_negative_tests(validators)
    hard_errors.extend(neg_fail)
    print(f"反向测试结果：{neg_ok}/{neg_total} 项准确拦截")

    # 4.5 自动扫描新增六大支柱目录（存在且非空时自动校验，空/增量构建阶段不报错）
    if not args.audit_dir:
        content_root = REPO_ROOT / "content"
        for sub in NEW_PILLAR_DIRS:
            sub_dir = content_root / sub
            if not sub_dir.is_dir():
                continue
            sub_files = sorted(sub_dir.glob("*.json"))
            if not sub_files:
                continue
            print(f"=== [新增支柱自动校验] content/{sub}/ ({len(sub_files)} 份) ===")
            for p in sub_files:
                obj = json.loads(p.read_text(encoding="utf-8"))
                kind = detect_kind(obj)
                errs = validate_object(validators, obj, kind=kind, strict_curriculum=False)
                if errs:
                    hard_errors.extend(f"content/{sub}/{p.name}: {e}" for e in errs)
                    print(f"  FAIL {p.name} ({kind}): {errs}")
                else:
                    print(f"  OK   {p.name} ({kind})")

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
        en_cnt = 0
        dir_diffs = []
        by_kind = {}
        by_unit = {}
        for p in all_files:
            obj = json.loads(p.read_text(encoding="utf-8"))
            kind = detect_kind(obj)
            by_kind[kind] = by_kind.get(kind, 0) + 1
            u = obj.get("unit")
            if u:
                by_unit[u] = by_unit.get(u, 0) + 1
            if has_bilingual_en_fields(obj):
                en_cnt += 1
            rel = p.relative_to(args.audit_dir)
            errs = validate_object(validators, obj, kind=kind, strict_curriculum=args.strict_audit)
            if errs:
                dir_diffs.append((str(rel), errs))
                print(f"  DIFF {rel} ({kind}): {'; '.join(errs)}")
            else:
                ok_cnt += 1
                print(f"  OK   {rel} ({kind})")
        print(
            f"外部 content/ 只读交叉校验汇总：{ok_cnt}/{len(all_files)} 完全通过，"
            f"{len(dir_diffs)} 存在契约差异；has_en_fields={en_cnt}/{len(all_files)}；"
            f"分布={by_kind}；单元={dict(sorted(by_unit.items()))}"
        )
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
