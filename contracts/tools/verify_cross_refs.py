#!/usr/bin/env python3
"""门禁 2：全量 content/ 交叉引用闭合核验（0 悬空引用、0 孤岛卡）。

README 长期声称「交叉引用 100% 闭合、0 孤岛卡」，但此前没有任何可运行命令来证明它。
本脚本就是那条命令，只读扫描 content/ 全量资产并断言四件事：

  [1] 悬空引用 = 0：所有跨资产引用（card.related_cards / lecture.related_cards /
      lecture.range_id / range.related_cards / range.lecture_id / range.hint_ladder_id /
      range.debrief.next_step_card_ids / role.stance.keys[].hidden_card）都必须指向真实
      存在的资产 id；card.check_it.rubric_dimension_ids 必须命中某份量规的 dimensions[].id；
      card.stuck_point_ids 必须命中某份提示阶梯的 stuck_points[].id。
  [2] 自引用 = 0：资产不得把自己列进 related_cards。
  [3] 孤岛卡 = 0：每张知识卡都必须至少被另一份资产引用一次（或自身引用了别人），
      不存在谁都够不着、自己也不连向任何人的死卡。
  [4] 双向可达：被引用的卡片档位（tracks）必须与引用方有交集，否则 junior 学习者会
      点进一张只对 senior 开放的卡（反之亦然）。

ponytail: 纯标准库、单文件、只读。schema 合法性归 validate_contracts.py 管，这里只管「指过去的东西在不在」。
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
CONTENT_DIR = REPO_ROOT / "content"


def load_assets() -> dict[str, dict]:
    assets: dict[str, dict] = {}
    for path in sorted(CONTENT_DIR.glob("*/*.json")):
        obj = json.loads(path.read_text(encoding="utf-8"))
        aid = obj.get("id")
        if not aid:
            raise SystemExit(f"FATAL {path}: 缺少 id 字段")
        if aid in assets:
            raise SystemExit(f"FATAL {path}: id 重复 {aid}（已存在于 {assets[aid]['__path']}）")
        obj["__path"] = str(path.relative_to(REPO_ROOT))
        assets[aid] = obj
    return assets


def iter_refs(obj: dict):
    """产出 (引用字段标签, 目标 id) —— 覆盖全部跨资产引用字段。"""
    kind = obj.get("type")

    for target in obj.get("related_cards", []) or []:
        yield "related_cards", target

    if kind == "lecture":
        if obj.get("range_id"):
            yield "range_id", obj["range_id"]

    if kind == "range":
        for field in ("lecture_id", "hint_ladder_id"):
            if obj.get(field):
                yield field, obj[field]
        debrief = obj.get("debrief") or {}
        for target in debrief.get("next_step_card_ids", []) or []:
            yield "debrief.next_step_card_ids", target

    if kind == "role":
        stance = obj.get("stance") or {}
        for key in stance.get("keys", []) or []:
            if key.get("hidden_card"):
                yield "stance.keys[].hidden_card", key["hidden_card"]


def sub_id_index(assets: dict[str, dict], kind: str, list_field: str) -> dict[str, list[str]]:
    """资产内部条目 id -> 拥有它的资产 id 列表（内部 id 在不同资产间可重名）。

    量规维度（rubric.dimensions[].id）与卡顿点（hints.stuck_points[].id）都不是独立资产，
    引用方只写条目 id，所以得先建这张反查表。
    """
    index: dict[str, list[str]] = defaultdict(list)
    for aid, obj in assets.items():
        if obj.get("type") != kind:
            continue
        for item in obj.get(list_field, []) or []:
            if item.get("id"):
                index[item["id"]].append(aid)
    return index


def check_closure(assets: dict[str, dict]) -> dict:
    """纯函数：对给定资产集做闭合核验，返回四类问题清单与统计。

    不碰磁盘，故障注入自检直接喂内存里的假资产集。
    """
    dim_index = sub_id_index(assets, "rubric", "dimensions")
    stuck_index = sub_id_index(assets, "hints", "stuck_points")
    cards = {aid for aid, o in assets.items() if o.get("type") == "card"}

    dangling: list[str] = []
    self_refs: list[str] = []
    track_gaps: list[str] = []
    referenced: set[str] = set()
    outbound: set[str] = set()
    ref_count = 0

    for aid, obj in assets.items():
        src_tracks = set(obj.get("tracks") or [])
        for label, target in iter_refs(obj):
            ref_count += 1
            if target == aid:
                self_refs.append(f"{obj['__path']}: {label} 自引用 {target}")
                continue
            if target not in assets:
                dangling.append(f"{obj['__path']}: {label} -> 不存在的 id `{target}`")
                continue
            referenced.add(target)
            outbound.add(aid)
            dst_tracks = set(assets[target].get("tracks") or [])
            if src_tracks and dst_tracks and not (src_tracks & dst_tracks):
                track_gaps.append(
                    f"{obj['__path']}: {label} -> `{target}` 档位无交集 "
                    f"({sorted(src_tracks)} vs {sorted(dst_tracks)})"
                )

        # 量规维度与卡顿点都是资产内部条目，引用方只写条目 id，查反查表
        check_it = obj.get("check_it") or {}
        inner = [
            ("check_it.rubric_dimension_ids", check_it.get("rubric_dimension_ids"), dim_index, "量规维度"),
            ("stuck_point_ids", obj.get("stuck_point_ids"), stuck_index, "提示阶梯卡顿点"),
        ]
        for label, targets, index, human in inner:
            for item_id in targets or []:
                ref_count += 1
                owners = index.get(item_id)
                if not owners:
                    dangling.append(f"{obj['__path']}: {label} -> 任何资产都没有{human} `{item_id}`")
                    continue
                outbound.add(aid)
                # 档位必须有交集，否则 junior 会点进只对 senior 开放的支架
                if src_tracks and not any(
                    not (dt := set(assets[o].get("tracks") or [assets[o].get("track")]) - {None})
                    or (src_tracks & dt)
                    for o in owners
                ):
                    track_gaps.append(
                        f"{obj['__path']}: {label} -> `{item_id}` 仅存在于档位不交集的 {owners}"
                        f"（本资产 {sorted(src_tracks)}）"
                    )

    islands = sorted(cards - referenced - outbound)
    return {
        "dangling": dangling,
        "self_refs": self_refs,
        "islands": [f"孤岛卡 {aid} ({assets[aid].get('__path', aid)})" for aid in islands],
        "track_gaps": track_gaps,
        "ref_count": ref_count,
        "asset_count": len(assets),
        "card_count": len(cards),
    }


# === 反向故障注入自检：证明门禁真的会拦，而不是永远绿 ===
# ponytail: 用最小假资产集注入 4 类故障，每类必须恰好触发对应那一类告警。
def _mini_assets() -> dict[str, dict]:
    return {
        "card-a": {"id": "card-a", "type": "card", "tracks": ["junior"], "__path": "card-a",
                   "related_cards": ["card-b"]},
        "card-b": {"id": "card-b", "type": "card", "tracks": ["junior"], "__path": "card-b",
                   "related_cards": ["card-a"]},
        "rubric-x": {"id": "rubric-x", "type": "rubric", "tracks": ["junior"], "__path": "rubric-x",
                     "dimensions": [{"id": "dim-ok"}]},
        "hints-x": {"id": "hints-x", "type": "hints", "tracks": ["junior"], "__path": "hints-x",
                    "stuck_points": [{"id": "sp-ok"}]},
    }


def run_negative_tests() -> tuple[int, int]:
    cases = []

    a = _mini_assets()
    a["card-a"]["related_cards"] = ["card-nope"]
    cases.append(("悬空 related_cards", a, "dangling"))

    a = _mini_assets()
    a["card-a"]["related_cards"] = ["card-a"]
    cases.append(("自引用 related_cards", a, "self_refs"))

    a = _mini_assets()
    a["card-a"]["related_cards"] = []
    a["card-b"]["related_cards"] = []
    cases.append(("孤岛卡（双向都不连）", a, "islands"))

    a = _mini_assets()
    a["card-b"]["tracks"] = ["senior"]
    cases.append(("related_cards 档位无交集", a, "track_gaps"))

    a = _mini_assets()
    a["card-a"]["check_it"] = {"rubric_dimension_ids": ["dim-nope"]}
    cases.append(("悬空量规维度", a, "dangling"))

    a = _mini_assets()
    a["card-a"]["stuck_point_ids"] = ["sp-nope"]
    cases.append(("悬空卡顿点", a, "dangling"))

    a = _mini_assets()
    a["hints-x"]["tracks"] = ["senior"]
    a["card-a"]["stuck_point_ids"] = ["sp-ok"]
    cases.append(("卡顿点档位无交集", a, "track_gaps"))

    # 干净基线必须零告警，否则说明检查器自己在误报
    clean = check_closure(_mini_assets())
    ok = 0
    total = len(cases) + 1
    if any(clean[k] for k in ("dangling", "self_refs", "islands", "track_gaps")):
        print(f"  FAIL [BASELINE] 干净基线被误报: {clean}")
    else:
        ok += 1
        print("  PASS [BASELINE] 干净最小资产集 0 告警")

    for name, bad_assets, expect_key in cases:
        res = check_closure(bad_assets)
        if res[expect_key]:
            ok += 1
            print(f"  PASS [CAUGHT] 注入{name} -> {expect_key}: {res[expect_key][0]}")
        else:
            print(f"  FAIL [MISSED] 注入{name} 未被 {expect_key} 拦截")
    return ok, total


def main() -> int:
    assets = load_assets()
    print(f"=== [1/5] 扫描 {len(assets)} 份 content/ 资产的跨资产引用 ===")
    res = check_closure(assets)
    print(f"  共解析 {res['ref_count']} 条引用")

    print("=== [2/5] 悬空引用与自引用 ===")
    for msg in res["dangling"] + res["self_refs"]:
        print(f"  FAIL {msg}")
    print(f"  悬空引用 {len(res['dangling'])} 条、自引用 {len(res['self_refs'])} 条（门禁均 = 0）")

    print("=== [3/5] 孤岛卡（既没人引用、自己也不引用任何资产） ===")
    for msg in res["islands"]:
        print(f"  FAIL {msg}")
    print(f"  孤岛卡 {len(res['islands'])} 张（门禁 = 0）")

    print("=== [4/5] 引用双方档位交集 ===")
    for msg in res["track_gaps"]:
        print(f"  FAIL {msg}")
    print(f"  档位断层 {len(res['track_gaps'])} 条（门禁 = 0）")

    print("=== [5/5] 反向故障注入自检（预期全部准确拦截） ===")
    neg_ok, neg_total = run_negative_tests()
    print(f"  反向自检：{neg_ok}/{neg_total} 项准确拦截")

    failed = sum(
        len(res[k]) for k in ("dangling", "self_refs", "islands", "track_gaps")
    ) + (neg_total - neg_ok)
    orphan_pct = (
        100.0 * (1 - len(res["islands"]) / res["card_count"]) if res["card_count"] else 100.0
    )
    print()
    print(
        f"资产 {res['asset_count']} 份 / 知识卡 {res['card_count']} 张 / "
        f"引用 {res['ref_count']} 条 / 非孤岛率 {orphan_pct:.1f}%"
    )
    if failed:
        print(f"CROSS-REFERENCE GATE FAILED ({failed} 项)")
        return 1
    print(
        "CROSS-REFERENCE CLOSURE GATE PASSED "
        f"(0 悬空 / 0 自引用 / 0 孤岛 / 0 档位断层 / 反向自检 {neg_ok}/{neg_total})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
