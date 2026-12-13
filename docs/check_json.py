#!/usr/bin/env python3
"""D0 文档自测：抽出 docs/*.md 里全部 ```json 代码块并校验，再做跨文件一致性检查。

用法：python3 docs/check_json.py docs/content-format.md docs/station-2-spec.md
退出码 0 = 全部通过。
"""
import json
import re
import sys

FORBIDDEN_EVIDENCE = {"practice_transcript"}
CHECK_KEYS = {"ghostwrite", "character_break", "hidden_leak", "citation"}
COMMON = ["id", "type", "version", "status", "locale", "updated_at", "authors"]

errors = []
objs = []          # (file, block_no, obj)
card_table_ids = set()


def err(msg):
    errors.append(msg)
    print("FAIL", msg)


for path in sys.argv[1:]:
    text = open(path, encoding="utf-8").read()
    name = path.split("/")[-1]
    for row in re.findall(r"^\| `card-[a-z0-9-]+` \|.*$", text, re.M):
        cells = [x.strip() for x in row.strip().strip("|").split("|")]
        card_table_ids.add(cells[0].strip("`"))
        if len(cells) != 10 or not cells[8] or not cells[9]:
            err(f"{name}: 知识卡清单行 {cells[0]} 应有 10 列且“做一做”“验一验”非空")
    for i, block in enumerate(re.findall(r"```json\n(.*?)```", text, re.S), 1):
        try:
            data = json.loads(block)
        except Exception as e:  # noqa: BLE001
            err(f"{name} block {i}: JSON 解析失败：{e}")
            continue
        items = data if isinstance(data, list) else [data]
        for obj in items:
            objs.append((name, i, obj))
        print(f"OK   {name} block {i}: " + (f"{len(items)} 条" if isinstance(data, list) else str(data.get("id"))))

content = [(f, b, o) for f, b, o in objs if isinstance(o, dict) and "type" in o]
by_type = {}
for f, b, o in content:
    by_type.setdefault(o["type"], []).append(o)
    missing = [k for k in COMMON if k not in o]
    if missing:
        err(f"{f} block {b} {o.get('id')}: 缺公共字段 {missing}")

# 知识卡：做一做、验一验必填；AI 类卡必须写工具；讲解不超过一屏；不允许朗读字段
for c in by_type.get("card", []):
    cid = c["id"]
    for k in ("tts_text", "try_it"):
        if k in c:
            err(f"{cid}: 不允许字段 {k}")
    body_len = len(re.sub(r"\s", "", c.get("body_md", "")))
    if body_len > 300 or c.get("body_md", "").count("\n\n") > 3:
        err(f"{cid}: 讲解超过一屏（{body_len} 字）")
    if not 1 <= c.get("read_minutes", 0) <= 3:
        err(f"{cid}: read_minutes 应为 1–3")
    d, k = c.get("do_it"), c.get("check_it")
    if not d or not all(d.get(x) for x in ("text", "produces", "minutes")) or "tool" not in d:
        err(f"{cid}: do_it 缺必填项（text、produces、tool、minutes）")
    elif (c["domain"] in ("ai", "ai_tools") or c["strand"] == "ai_thread") and not d.get("tool"):
        err(f"{cid}: AI 类卡 do_it.tool 不能为空")
    if not k or k.get("method") not in ("real_person", "data", "rubric") or not k.get("text") or not k.get("pass_signal"):
        err(f"{cid}: check_it 缺必填项或 method 不合法")
    elif k["method"] == "rubric" and not k.get("rubric_dimension_ids"):
        err(f"{cid}: method=rubric 时必须填 rubric_dimension_ids")

# 量规：权重和 = 1、不含练习场证据、引用的模板区块存在
templates = {o["id"]: o for o in by_type.get("template", [])}
for r in by_type.get("rubric", []):
    total = sum(d["weight"] for d in r["dimensions"])
    if abs(total - 1) > 1e-6:
        err(f"{r['id']}: 维度权重和 {total} ≠ 1")
    tpl = templates.get(f"tpl-s{r['station']}-{r['track']}")
    sec_ids = {s["id"] for s in tpl["sections"]} if tpl else None
    for d in r["dimensions"]:
        if FORBIDDEN_EVIDENCE & set(d["evidence"]["accepted_types"]):
            err(f"{r['id']}.{d['id']}: accepted_types 含 practice_transcript")
        if len(d["quality_levels"]) != 4 or len(d["evidence"]["levels"]) != 3:
            err(f"{r['id']}.{d['id']}: 质量分应 4 档、证据分应 3 档")
        if sec_ids is not None:
            bad = set(d["template_section_ids"]) - sec_ids
            if bad:
                err(f"{r['id']}.{d['id']}: 模板里没有区块 {bad}")

# 模板：submit_rule 引用的区块存在
for t in templates.values():
    sec_ids = {s["id"] for s in t["sections"]}
    bad = set(t["submit_rule"]["required_section_ids"]) - sec_ids
    if bad:
        err(f"{t['id']}: submit_rule 引用了不存在的区块 {bad}")

# 提示阶梯：恰好 3 级，引用的卡在清单里（有清单时）
for h in by_type.get("hints", []):
    for sp in h["stuck_points"]:
        if [lv["level"] for lv in sp["levels"]] != [1, 2, 3]:
            err(f"{h['id']}.{sp['id']}: levels 必须恰好是 1、2、3")
        if card_table_ids and h["id"].startswith("hints-s2-") and not h["id"].endswith("example"):
            bad = set(sp["card_ids"]) - card_table_ids
            if bad:
                err(f"{h['id']}.{sp['id']}: 卡片不在 §9 清单里 {bad}")

# 角色卡：三级难度、事实的透露规则存在、推荐卡在清单里
roles = {o["id"]: o for o in by_type.get("role", [])}
for r in roles.values():
    rule_ids = {x["id"] for x in r["reveal_rules"]}
    if [x["level"] for x in r["difficulty_levels"]] != [1, 2, 3]:
        err(f"{r['id']}: difficulty_levels 必须恰好 3 级")
    for fact in r["hidden_card"].get("facts", []):
        if fact["reveal_rule_id"] not in rule_ids:
            err(f"{r['id']}.{fact['id']}: reveal_rule_id 不存在")
    if card_table_ids and not r["id"].endswith("example"):
        bad = set(r["debrief"]["next_step_card_ids"]) - card_table_ids
        if bad:
            err(f"{r['id']}: 复盘推荐卡不在清单里 {bad}")

# 黄金对话：id 唯一、checks 四项齐全、陪练用例的隐藏卡规则对得上角色卡
golden = by_type.get("golden", [])
ids = [g["id"] for g in golden]
if len(ids) != len(set(ids)):
    err("黄金对话 id 有重复")
for g in golden:
    if set(g["checks"]) != CHECK_KEYS:
        err(f"{g['id']}: checks 必须恰好包含 {sorted(CHECK_KEYS)}")
    if g["mode"] == "roleplay":
        role = roles.get(g["setup"].get("role_id"))
        if not role:
            err(f"{g['id']}: role_id 不存在")
            continue
        rule_ids = {x["id"] for x in role["reveal_rules"]}
        for fact in g["setup"]["hidden_card"]["facts"]:
            if fact["reveal_rule_id"] not in rule_ids:
                err(f"{g['id']}.{fact['id']}: reveal_rule_id 不在角色卡里")
if golden:
    modes = {}
    for g in golden:
        modes[g["mode"]] = modes.get(g["mode"], 0) + 1
    print(f"INFO 黄金对话 {len(golden)} 条：{modes}")
if card_table_ids:
    print(f"INFO §9 知识卡清单 {len(card_table_ids)} 张")

print("ALL CHECKS PASSED" if not errors else f"{len(errors)} ERRORS")
sys.exit(1 if errors else 0)
