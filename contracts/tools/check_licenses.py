#!/usr/bin/env python3
"""ArkheCamp 双绿开源许可与外链防火墙自动门禁（Python 3 纯标准库，零外部依赖）。

扫描范围：
  1. content/** 全部 JSON 资产（cards / lectures / ranges / templates / rubrics / hints / roles
     以及 seminars / debates / simulations / electives）
  2. tutor/corpus/pedagogy-biz-corpus.json（150 条权威教研/经管双语语料库）
  3. web/src/data/coursePaths.ts 与 web/src/data/curriculumCatalog.ts（存在时自动扫描）

强制断言：
  [1] 严禁任何 CC BY-NC / CC-BY-NC / CC BY-ND / CC-BY-ND / GPL- / AGPL- 被声明为改编内容
      （usage_scope == "adapted_permissive" 或非外链声明中的受限协议）。
  [2] 所有 open_source_ref.license 与语料条目 license 必须落在严格 SPDX 白名单：
      Original / MIT / Apache-2.0 / BSD-3-Clause / ISC / CC0-1.0 / CC-BY-3.0 / CC-BY-4.0 / External-Link-Only
  [3] 所有 external_link_only 条目必须具备合法 https:// URL 与简明导语（<= 320 字符）。
  [4] 内置反向故障注入自检，证明门禁真实生效且零误报。

用法：
    python3 contracts/tools/check_licenses.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
CONTENT_DIR = REPO_ROOT / "content"
CORPUS_PATH = REPO_ROOT / "tutor" / "corpus" / "pedagogy-biz-corpus.json"
TS_TARGETS = (
    REPO_ROOT / "web" / "src" / "data" / "coursePaths.ts",
    REPO_ROOT / "web" / "src" / "data" / "curriculumCatalog.ts",
)

ALLOWED_LICENSES = frozenset(
    {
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
)

PERMISSIVE_ADAPT_LICENSES = frozenset(
    {
        "MIT",
        "Apache-2.0",
        "BSD-3-Clause",
        "ISC",
        "CC0-1.0",
        "CC-BY-3.0",
        "CC-BY-4.0",
    }
)

ALLOWED_USAGE_SCOPES = frozenset(
    {
        "original",
        "adapted_permissive",
        "external_link_only",
    }
)

RESTRICTED_LICENSE_RE = re.compile(
    r"(?i)\b(?:CC[\s-]*BY[\s-]*NC(?:[\s-]*(?:SA|ND))?|CC[\s-]*BY[\s-]*ND|A?GPL(?:-[0-9.]+)?)\b"
)
HTTPS_URL_RE = re.compile(r"^https://[^\s\"']+$")
MAX_EXTERNAL_SUMMARY_CHARS = 320


def check_ref_object(ref: dict[str, Any], loc: str) -> list[str]:
    """校验单条 open_source_ref / green_resource / external_further_reading 引用对象。"""
    errs: list[str] = []
    lic = ref.get("license")
    scope = ref.get("usage_scope")
    url = ref.get("url")

    if not isinstance(lic, str) or lic not in ALLOWED_LICENSES:
        errs.append(f"{loc}: license={lic!r} 不在严格 SPDX 白名单中")
        return errs

    if scope is not None and scope not in ALLOWED_USAGE_SCOPES:
        errs.append(f"{loc}: usage_scope={scope!r} 非法")

    if scope == "adapted_permissive":
        if lic not in PERMISSIVE_ADAPT_LICENSES:
            errs.append(
                f"{loc}: usage_scope='adapted_permissive' 不允许使用 license={lic!r}"
            )
        for text_key in ("source", "adaptation_note", "summary"):
            val = ref.get(text_key)
            if isinstance(val, str) and RESTRICTED_LICENSE_RE.search(val):
                errs.append(
                    f"{loc}.{text_key}: adapted_permissive 声明中命中受限许可关键字 ({RESTRICTED_LICENSE_RE.search(val).group(0)!r})"
                )

    if scope == "external_link_only" or lic == "External-Link-Only":
        if not isinstance(url, str) or not HTTPS_URL_RE.match(url.strip()):
            errs.append(f"{loc}: external_link_only 条目缺少合法 https:// URL（实际为 {url!r}）")
        for sum_key in ("adaptation_note", "summary", "summary_en", "summary_zh", "note_en", "note_zh"):
            sv = ref.get(sum_key)
            if isinstance(sv, str) and len(sv.strip()) > MAX_EXTERNAL_SUMMARY_CHARS:
                errs.append(
                    f"{loc}.{sum_key}: external_link_only 摘要长度 {len(sv.strip())} > {MAX_EXTERNAL_SUMMARY_CHARS}"
                )

    return errs


def check_content_asset(obj: dict[str, Any], rel_path: str) -> list[str]:
    errs: list[str] = []

    if "open_source_ref" in obj and obj["open_source_ref"] is not None:
        ref = obj["open_source_ref"]
        if isinstance(ref, dict):
            errs.extend(check_ref_object(ref, f"{rel_path}::open_source_ref"))
        else:
            errs.append(f"{rel_path}::open_source_ref 必须为对象")

    for list_key in ("green_resources", "external_further_reading", "open_source_refs", "resources"):
        items = obj.get(list_key)
        if not isinstance(items, list):
            continue
        for idx, item in enumerate(items):
            if isinstance(item, dict) and ("license" in item or "usage_scope" in item):
                errs.extend(check_ref_object(item, f"{rel_path}::{list_key}[{idx}]"))
                if list_key == "green_resources":
                    lic = item.get("license")
                    if lic == "External-Link-Only" or item.get("usage_scope") == "external_link_only":
                        errs.append(
                            f"{rel_path}::green_resources[{idx}] 不得混入 external_link_only 资源"
                        )

    courses = obj.get("courses")
    if isinstance(courses, list):
        for idx, course in enumerate(courses):
            if not isinstance(course, dict):
                errs.append(f"{rel_path}::courses[{idx}] 必须为对象")
                continue
            cid = course.get("id") or course.get("code") or f"course#{idx}"
            course_loc = f"{rel_path}::courses[{idx}]({cid})"
            ref = course.get("open_source_ref")
            if not isinstance(ref, dict):
                errs.append(f"{course_loc}: 缺少合法 open_source_ref 对象")
            else:
                errs.extend(check_ref_object(ref, f"{course_loc}.open_source_ref"))

            ext_list = course.get("external_further_reading")
            if ext_list is not None:
                if not isinstance(ext_list, list):
                    errs.append(f"{course_loc}.external_further_reading 必须为数组")
                else:
                    for eidx, ext in enumerate(ext_list):
                        if not isinstance(ext, dict):
                            errs.append(f"{course_loc}.external_further_reading[{eidx}] 必须为对象")
                            continue
                        eloc = f"{course_loc}.external_further_reading[{eidx}]"
                        if ext.get("license") != "External-Link-Only":
                            errs.append(
                                f"{eloc}: external_further_reading 条目必须声明 license='External-Link-Only'（实际为 {ext.get('license')!r}）"
                            )
                        errs.extend(check_ref_object(ext, eloc))
    return errs


def check_corpus_entry(entry: dict[str, Any], idx: int) -> list[str]:
    errs: list[str] = []
    eid = entry.get("id") or f"entry#{idx}"
    loc = f"pedagogy-biz-corpus.json::{eid}"

    lic = entry.get("license")
    scope = entry.get("usage_scope")
    url = entry.get("url")

    if not isinstance(lic, str) or lic not in ALLOWED_LICENSES:
        errs.append(f"{loc}: 缺少或非法 license={lic!r}")
    if not isinstance(scope, str) or scope not in ALLOWED_USAGE_SCOPES:
        errs.append(f"{loc}: 缺少或非法 usage_scope={scope!r}")

    if scope == "adapted_permissive":
        if lic not in PERMISSIVE_ADAPT_LICENSES:
            errs.append(f"{loc}: adapted_permissive 禁止使用 license={lic!r}")
        for field in ("source_citation", "theory_anchor", "theory_anchor_en"):
            val = entry.get(field)
            if isinstance(val, str) and RESTRICTED_LICENSE_RE.search(val):
                errs.append(
                    f"{loc}.{field}: adapted_permissive 条目引用了受限协议 ({RESTRICTED_LICENSE_RE.search(val).group(0)!r})"
                )

    if scope == "external_link_only" or lic == "External-Link-Only":
        if not isinstance(url, str) or not HTTPS_URL_RE.match(url.strip()):
            errs.append(f"{loc}: external_link_only 条目必须带合法 https:// URL（实际为 {url!r}）")
        for sum_key in ("theory_anchor_en", "theory_anchor"):
            sv = entry.get(sum_key)
            if isinstance(sv, str) and len(sv.strip()) > MAX_EXTERNAL_SUMMARY_CHARS:
                errs.append(
                    f"{loc}.{sum_key}: external_link_only 摘要长度 {len(sv.strip())} > {MAX_EXTERNAL_SUMMARY_CHARS}"
                )

    if isinstance(url, str) and url.strip() and not HTTPS_URL_RE.match(url.strip()):
        errs.append(f"{loc}: url={url!r} 必须为 https:// 链接")

    return errs


# 匹配 TS 对象字面量中的 license / usageScope / usage_scope 声明（跳过类型联合定义）
TS_LICENSE_PROP_RE = re.compile(r"""\blicense\s*:\s*(['"])([^'"]+)\1""")
TS_USAGE_SCOPE_RE = re.compile(r"""\b(?:usageScope|usage_scope)\s*:\s*(['"])([^'"]+)\1""")
TS_URL_PROP_RE = re.compile(r"""\burl\s*:\s*(['"])([^'"]*)\1""")
TS_SUMMARY_PROP_RE = re.compile(
    r"""\b(?:summary|summaryEn|summaryZh|noteEn|noteZh|adaptationNote|adaptation_note)\s*:\s*(['"])([^'"]*)\1"""
)
TS_TYPE_LINE_RE = re.compile(r"^\s*(?:export\s+)?(?:type|interface)\b|\|\s*['\"]")


def _extract_enclosing_object(lines: list[str], line_idx: int) -> str:
    """提取包含第 line_idx 行的最小大括号对象字面量范围，避免相邻对象字段串扰。"""
    # 向上寻找当前对象字面量的起始 '{'
    start = line_idx
    depth = 0
    for i in range(line_idx, max(-1, line_idx - 30), -1):
        seg = lines[i]
        # 仅在当前行上方才统计闭合括号；当前行上从左到 license 前不回退跨对象
        if i < line_idx:
            depth += seg.count("}") - seg.count("{")
            if depth < 0:
                start = i
                break
        elif "{" in seg and "}" not in seg.split("{", 1)[1]:
            start = i
            break
    else:
        start = max(0, line_idx - 6)

    # 向下寻找与起始 '{' 配对的 '}'
    end = line_idx
    balance = 0
    started = False
    for j in range(start, min(len(lines), start + 40)):
        seg = lines[j]
        for ch in seg:
            if ch == "{":
                balance += 1
                started = True
            elif ch == "}":
                balance -= 1
                if started and balance <= 0:
                    end = j
                    return "\n".join(lines[start : end + 1])
        end = j
    return "\n".join(lines[start : end + 1])


def scan_ts_source(text: str, rel_path: str) -> list[str]:
    """扫描 TS 数据文件中的开源许可声明与 external_link_only 约束。"""
    errs: list[str] = []
    lines = text.splitlines()
    for idx, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("//") or stripped.startswith("*") or TS_TYPE_LINE_RE.search(line):
            continue

        window = _extract_enclosing_object(lines, idx)

        m_lic = TS_LICENSE_PROP_RE.search(line)
        if m_lic:
            lic_val = m_lic.group(2).strip()
            m_scope = TS_USAGE_SCOPE_RE.search(window)
            scope_val = m_scope.group(2).strip() if m_scope else None

            if lic_val not in ALLOWED_LICENSES:
                errs.append(
                    f"{rel_path}:{idx + 1}: license={lic_val!r} 不在严格 SPDX 白名单中"
                )
            if scope_val == "adapted_permissive" and lic_val not in PERMISSIVE_ADAPT_LICENSES:
                errs.append(
                    f"{rel_path}:{idx + 1}: adapted_permissive 禁止使用 license={lic_val!r}"
                )
            if scope_val == "adapted_permissive" and RESTRICTED_LICENSE_RE.search(lic_val):
                errs.append(
                    f"{rel_path}:{idx + 1}: adapted_permissive 命中受限协议 {lic_val!r}"
                )

            if scope_val == "external_link_only" or lic_val == "External-Link-Only":
                m_url = TS_URL_PROP_RE.search(window)
                if not m_url or not HTTPS_URL_RE.match(m_url.group(2).strip()):
                    errs.append(
                        f"{rel_path}:{idx + 1}: external_link_only 条目缺少合法 https:// url"
                    )
                for m_sum in TS_SUMMARY_PROP_RE.finditer(window):
                    sval = m_sum.group(2).strip()
                    if len(sval) > MAX_EXTERNAL_SUMMARY_CHARS:
                        errs.append(
                            f"{rel_path}:{idx + 1}: external_link_only 摘要长度 {len(sval)} > {MAX_EXTERNAL_SUMMARY_CHARS}"
                        )

        m_scope_only = TS_USAGE_SCOPE_RE.search(line)
        if m_scope_only and m_scope_only.group(2).strip() == "adapted_permissive":
            if RESTRICTED_LICENSE_RE.search(window):
                hit = RESTRICTED_LICENSE_RE.search(window).group(0)
                errs.append(
                    f"{rel_path}:{idx + 1}: adapted_permissive 块内检测到受限协议标记 {hit!r}"
                )

    return errs


def run_negative_tests() -> tuple[int, int]:
    """反向故障注入自检：证明门禁必拦受限协议、超长外链摘要与缺 URL，且干净样本零误报。"""
    cases_catch: list[tuple[str, list[str]]] = [
        (
            "content adapted_permissive 混入 CC BY-NC-SA",
            check_content_asset(
                {
                    "open_source_ref": {
                        "source": "NC Textbook",
                        "license": "CC-BY-NC-SA-4.0",
                        "usage_scope": "adapted_permissive",
                        "url": "https://example.com/nc",
                    }
                },
                "fake/nc.json",
            ),
        ),
        (
            "content adapted_permissive 混入 GPL-3.0",
            check_content_asset(
                {
                    "open_source_ref": {
                        "source": "GPL Repo",
                        "license": "GPL-3.0",
                        "usage_scope": "adapted_permissive",
                        "url": "https://github.com/example/gpl",
                    }
                },
                "fake/gpl.json",
            ),
        ),
        (
            "content adapted_permissive 文本藏匿 CC BY-ND",
            check_content_asset(
                {
                    "open_source_ref": {
                        "source": "CORE Econ (CC BY-ND 4.0)",
                        "license": "MIT",
                        "usage_scope": "adapted_permissive",
                        "url": "https://books.core-econ.org/",
                    }
                },
                "fake/nd.json",
            ),
        ),
        (
            "content external_link_only 缺少 https URL",
            check_content_asset(
                {
                    "open_source_ref": {
                        "source": "OpenStax 2026",
                        "license": "External-Link-Only",
                        "usage_scope": "external_link_only",
                        "url": "http://insecure.example.com",
                    }
                },
                "fake/no-https.json",
            ),
        ),
        (
            "content external_link_only 摘要超 320 字符",
            check_content_asset(
                {
                    "open_source_ref": {
                        "source": "MIT OCW",
                        "license": "External-Link-Only",
                        "usage_scope": "external_link_only",
                        "url": "https://ocw.mit.edu/",
                        "adaptation_note": "A" * 340,
                    }
                },
                "fake/long-summary.json",
            ),
        ),
        (
            "corpus adapted_permissive 混入 AGPL-3.0",
            check_corpus_entry(
                {
                    "id": "fake-agpl",
                    "license": "AGPL-3.0",
                    "usage_scope": "adapted_permissive",
                    "url": "https://github.com/example/agpl",
                    "theory_anchor": "AGPL test",
                    "theory_anchor_en": "AGPL test",
                    "source_citation": "AGPL-3.0",
                },
                0,
            ),
        ),
        (
            "TS 源码 adapted_permissive 声明 CC BY-NC",
            scan_ts_source(
                """
                const bad = {
                  source: 'MIT OCW',
                  license: 'CC-BY-NC-SA-4.0',
                  usageScope: 'adapted_permissive',
                  url: 'https://ocw.mit.edu/',
                };
                """,
                "fake/bad.ts",
            ),
        ),
        (
            "TS 源码 external_link_only 缺 https URL",
            scan_ts_source(
                """
                const badLink = {
                  source: 'Restricted Course',
                  license: 'External-Link-Only',
                  usageScope: 'external_link_only',
                  noteEn: 'Short summary',
                };
                """,
                "fake/bad-link.ts",
            ),
        ),
        (
            "catalog courses[] adapted_permissive 混入 CC-BY-NC-SA",
            check_content_asset(
                {
                    "schema_version": "1.0.0",
                    "pillar_type": "knowledge_frontier",
                    "courses": [
                        {
                            "id": "KNW-02-999",
                            "open_source_ref": {
                                "source": "NC repo",
                                "license": "CC-BY-NC-SA-4.0",
                                "usage_scope": "adapted_permissive",
                                "url": "https://github.com/example/nc",
                            },
                        }
                    ],
                },
                "content/catalog/fake-nc.json",
            ),
        ),
        (
            "catalog courses[] external_further_reading 缺少 https URL",
            check_content_asset(
                {
                    "schema_version": "1.0.0",
                    "pillar_type": "lab_practicum",
                    "courses": [
                        {
                            "id": "LAB-01-999",
                            "open_source_ref": {
                                "source": "karpathy/micrograd",
                                "license": "MIT",
                                "usage_scope": "adapted_permissive",
                                "url": "https://github.com/karpathy/micrograd",
                            },
                            "external_further_reading": [
                                {
                                    "title": "Bad Link",
                                    "url": "http://insecure.example.com",
                                    "license": "External-Link-Only",
                                    "summary": "Short note.",
                                }
                            ],
                        }
                    ],
                },
                "content/catalog/fake-ext.json",
            ),
        ),
    ]

    cases_clean: list[tuple[str, list[str]]] = [
        (
            "catalog courses[] 合法 MIT 与 External-Link-Only 外链",
            check_content_asset(
                {
                    "schema_version": "1.0.0",
                    "pillar_type": "knowledge_frontier",
                    "courses": [
                        {
                            "id": "KNW-02-001",
                            "open_source_ref": {
                                "source": "stanford-cs336/assignment1-basics",
                                "license": "MIT",
                                "usage_scope": "adapted_permissive",
                                "url": "https://github.com/stanford-cs336/assignment1-basics",
                            },
                            "external_further_reading": [
                                {
                                    "title": "Optional study notes",
                                    "url": "https://github.com/datawhalechina/diy-llm",
                                    "license": "External-Link-Only",
                                    "summary": "Optional external reading link.",
                                }
                            ],
                        }
                    ],
                },
                "content/catalog/clean-catalog.json",
            ),
        ),
        (
            "content 合法 CC-BY-4.0 改编",
            check_content_asset(
                {
                    "open_source_ref": {
                        "source": "UMN OTL Van Cleave Logic",
                        "license": "CC-BY-4.0",
                        "usage_scope": "adapted_permissive",
                        "url": "https://open.umn.edu/opentextbooks/textbooks/introduction-to-logic-and-critical-thinking",
                    }
                },
                "fake/clean-ccby.json",
            ),
        ),
        (
            "content 合法 external_link_only 短导语 + https",
            check_content_asset(
                {
                    "open_source_ref": {
                        "source": "Datawhale hello-agents",
                        "license": "External-Link-Only",
                        "usage_scope": "external_link_only",
                        "url": "https://github.com/datawhalechina/hello-agents",
                        "adaptation_note": "External non-commercial reading link only.",
                    }
                },
                "fake/clean-ext.json",
            ),
        ),
        (
            "TS 合法 MIT 与 External-Link-Only 混合",
            scan_ts_source(
                """
                export type AllowedLic = 'MIT' | 'Apache-2.0' | 'CC-BY-4.0' | 'External-Link-Only';
                const ok1 = {
                  source: 'karpathy/micrograd',
                  license: 'MIT',
                  usageScope: 'adapted_permissive',
                  url: 'https://github.com/karpathy/micrograd',
                };
                const ok2 = {
                  source: 'MIT OCW 15.390',
                  license: 'External-Link-Only',
                  usageScope: 'external_link_only',
                  url: 'https://ocw.mit.edu/courses/15-390-new-enterprises-spring-2013/',
                  noteEn: 'Optional external reading link.',
                };
                """,
                "fake/clean.ts",
            ),
        ),
    ]

    ok = 0
    total = len(cases_catch) + len(cases_clean)
    for name, errs in cases_catch:
        if errs:
            ok += 1
            print(f"  PASS [CAUGHT] {name} -> {errs[0]}")
        else:
            print(f"  FAIL [MISSED] {name} 未被拦截")
    for name, errs in cases_clean:
        if not errs:
            ok += 1
            print(f"  PASS [CLEAN]  {name} 零误报")
        else:
            print(f"  FAIL [FALSE-POSITIVE] {name}: {errs}")
    return ok, total


def main() -> int:
    all_errors: list[str] = []

    # 1. 扫描 content/** 全部 JSON 资产（含 content/catalog/**/*.json 千课目录）
    content_files = sorted(CONTENT_DIR.rglob("*.json")) if CONTENT_DIR.is_dir() else []
    catalog_dir = CONTENT_DIR / "catalog"
    catalog_files = sorted(catalog_dir.rglob("*.json")) if catalog_dir.is_dir() else []
    catalog_courses_scanned = 0
    print(
        f"=== [1/4] 扫描 content/** ({len(content_files)} 份 JSON 资产，其中 content/catalog/ {len(catalog_files)} 份) ==="
    )
    content_errs: list[str] = []
    for path in content_files:
        rel = str(path.relative_to(REPO_ROOT))
        try:
            obj = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            content_errs.append(f"{rel}: JSON 解析失败: {exc}")
            continue
        if isinstance(obj, dict):
            if catalog_dir.is_dir() and path.is_relative_to(catalog_dir) and isinstance(obj.get("courses"), list):
                catalog_courses_scanned += len(obj["courses"])
            content_errs.extend(check_content_asset(obj, rel))
    for e in content_errs:
        print(f"  FAIL {e}")
    print(
        f"  content/** 违规 {len(content_errs)} 处（门禁 = 0；catalog 已扫描 {catalog_courses_scanned} 门课程）"
    )
    all_errors.extend(content_errs)

    # 2. 扫描 tutor/corpus/pedagogy-biz-corpus.json
    print("=== [2/4] 扫描 tutor/corpus/pedagogy-biz-corpus.json ===")
    corpus_errs: list[str] = []
    if not CORPUS_PATH.is_file():
        corpus_errs.append("缺少 tutor/corpus/pedagogy-biz-corpus.json")
    else:
        doc = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
        entries = doc.get("entries") if isinstance(doc, dict) else None
        if not isinstance(entries, list) or not entries:
            corpus_errs.append("pedagogy-biz-corpus.json entries 必须为非空数组")
        else:
            print(f"  共检查 {len(entries)} 条双语语料许可元数据")
            for idx, entry in enumerate(entries):
                if isinstance(entry, dict):
                    corpus_errs.extend(check_corpus_entry(entry, idx))
                else:
                    corpus_errs.append(f"entries[{idx}] 非对象")
    for e in corpus_errs:
        print(f"  FAIL {e}")
    print(f"  语料库违规 {len(corpus_errs)} 处（门禁 = 0）")
    all_errors.extend(corpus_errs)

    # 3. 扫描前端课程目录 TS（coursePaths.ts & curriculumCatalog.ts）
    print("=== [3/4] 扫描前端课程目录 TS（coursePaths.ts / curriculumCatalog.ts） ===")
    ts_errs: list[str] = []
    scanned_ts = 0
    for ts_path in TS_TARGETS:
        if not ts_path.is_file():
            print(f"  SKIP {ts_path.relative_to(REPO_ROOT)}（暂不存在）")
            continue
        scanned_ts += 1
        rel = str(ts_path.relative_to(REPO_ROOT))
        errs = scan_ts_source(ts_path.read_text(encoding="utf-8"), rel)
        ts_errs.extend(errs)
        print(f"  {'OK  ' if not errs else 'FAIL'} {rel} ({len(errs)} 处违规)")
    for e in ts_errs:
        print(f"  FAIL {e}")
    print(f"  已扫描 {scanned_ts} 份 TS 课程数据文件，违规 {len(ts_errs)} 处（门禁 = 0）")
    all_errors.extend(ts_errs)

    # 4. 反向故障注入自检
    print("=== [4/4] 反向故障注入自检（预期全部准确拦截且干净样本零误报） ===")
    neg_ok, neg_total = run_negative_tests()
    print(f"  反向自检：{neg_ok}/{neg_total} 项通过")

    failed = len(all_errors) + (neg_total - neg_ok)
    print()
    if failed:
        print(f"LICENSE GATE FAILED ({failed} 项)")
        return 1
    print(
        f"LICENSE GATE PASSED (content={len(content_files)} / corpus=ok / ts={scanned_ts} / "
        f"0 违规 / 反向自检 {neg_ok}/{neg_total})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
