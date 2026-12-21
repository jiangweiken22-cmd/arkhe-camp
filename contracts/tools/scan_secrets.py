#!/usr/bin/env python3
"""门禁 8 前半段：全仓跟踪文件密钥泄漏扫描（0 泄漏）。

README 长期声称门禁 8 做「密钥扫描 0 泄漏 + 设计线框截图巡检」，但此前只有
`design/tools/shoot.mjs`（纯截图），密钥扫描完全没有实现。本脚本补上那一半。

只扫 `git ls-files` 跟踪的文本文件 —— 未跟踪文件进不了仓库，`.env` 已被 .gitignore 挡住，
扫它们只会制造噪音。

断言两件事：
  [1] 真实密钥 = 0：OpenAI/Anthropic/AWS/GitHub/Slack/Google 令牌、私钥 PEM 块、
      形如 `password = "真值"` 的硬编码口令。
  [2] 占位符必须仍是占位符：`.env.example` 里的 `LLM_API_KEY` 等必须保持
      `sk-your-key-here` / `change-me-*` 这类占位形态，防止有人把真 key 填进示例文件后提交。

ponytail: 纯标准库、正则匹配、单文件只读。不做熵值分析 —— 真实泄漏基本都有可识别前缀，
熵值阈值在 base64 资产与长 hash 上误报率太高，等正则真漏了再加。
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

# (名称, 正则) —— 只匹配带可识别前缀/结构的真实凭据形态
PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("OpenAI/兼容网关密钥", re.compile(r"\bsk-(?:proj-|live-)?[A-Za-z0-9_-]{24,}\b")),
    ("Anthropic 密钥", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{24,}\b")),
    ("AWS Access Key ID", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("GitHub Token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b")),
    ("Slack Token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}\b")),
    ("Google API Key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("私钥 PEM 块", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----")),
    (
        "硬编码口令赋值",
        re.compile(
            r"""(?ix)
            \b(?:password|passwd|secret|api[_-]?key|access[_-]?token)\b
            \s*[:=]\s*
            ["'](?!\s*$)(?P<val>[^"'\s]{8,})["']
            """
        ),
    ),
]

# 占位符白名单：这些值出现在上面任何模式里都不算泄漏
PLACEHOLDER = re.compile(
    r"(?i)^(?:"
    r"sk-your-key-here|sk-\.\.\.|sk-xxx+|your[_-]?(?:api[_-]?)?key|"
    r"change-?me(?:-[a-z0-9-]+)?|placeholder|example|dummy|test|changeit|"
    r"\$\{[^}]+\}|<[^>]+>|\*{3,}|x{8,}"
    r")$"
)

# 示例环境文件中必须保持占位形态的变量
MUST_STAY_PLACEHOLDER = ("LLM_API_KEY", "LITELLM_API_KEY", "PB_ADMIN_PASSWORD", "ARKHEOS_API_TOKEN")
ENV_EXAMPLE_FILES = (".env.example", "deploy/.env.remote.example")

# 故意携带假凭据的测试夹具：这些文件的全部命中是考题本身，不是泄漏。
# ponytail: 按文件白名单而非放宽正则 —— 放宽正则会让真泄漏一起溜过去。
# 新增条目必须写明理由，并且只放「断言检测器能认出密钥」这一类夹具。
FIXTURE_ALLOWLIST: dict[str, str] = {
    "tutor/golden/gold-d11-25.json":
        "黄金用例考题：代码透视镜必须认出 HTML 里硬编码的假密钥并告警",
    "tutor/src/eval-golden.ts":
        "单元测试夹具：向 explainBuildCodeDeterministic 注入假密钥与假口令，断言 security_warnings 触发",
}

TEXT_SUFFIXES = {
    ".py", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".md", ".css",
    ".html", ".sh", ".yml", ".yaml", ".toml", ".example", ".gitignore", ".gitkeep",
}


def tracked_text_files() -> list[Path]:
    out = subprocess.run(
        ["git", "ls-files", "-z"], cwd=REPO_ROOT, capture_output=True, text=True, check=True
    ).stdout
    files = []
    for rel in out.split("\0"):
        if not rel:
            continue
        p = REPO_ROOT / rel
        if not p.is_file():
            continue
        if p.suffix.lower() in TEXT_SUFFIXES or p.name.startswith(".env"):
            files.append(p)
    return files


def scan_file(path: Path) -> list[str]:
    hits = []
    rel = path.relative_to(REPO_ROOT)
    if str(rel) in FIXTURE_ALLOWLIST:
        return hits
    try:
        text = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return hits
    for lineno, line in enumerate(text.splitlines(), 1):
        for name, pat in PATTERNS:
            m = pat.search(line)
            if not m:
                continue
            val = m.groupdict().get("val") or m.group(0)
            if PLACEHOLDER.match(val.strip()):
                continue
            # 遮蔽命中值，报告本身不得成为新的泄漏点
            masked = val[:4] + "*" * max(len(val) - 8, 4) + val[-4:] if len(val) > 12 else "****"
            hits.append(f"{rel}:{lineno}: [{name}] {masked}")
    return hits


def check_allowlist_fresh() -> list[str]:
    """豁免只有在文件确实仍含假凭据时才成立，否则是该删掉的死规则。"""
    problems = []
    for rel in FIXTURE_ALLOWLIST:
        path = REPO_ROOT / rel
        if not path.exists():
            problems.append(f"{rel} 已不存在，请从 FIXTURE_ALLOWLIST 删除该豁免")
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            problems.append(f"{rel} 无法以文本读取，豁免可能已失效")
            continue
        if not any(pat.search(text) for _, pat in PATTERNS):
            problems.append(
                f"{rel} 已不含任何假凭据夹具，豁免已过期，请从 FIXTURE_ALLOWLIST 删除"
            )
    return problems


def check_env_example() -> list[str]:
    """.env.example 与 deploy/.env.remote.example 的敏感变量必须存在且仍是占位符。"""
    problems = []
    for rel in ENV_EXAMPLE_FILES:
        path = REPO_ROOT / rel
        if not path.exists():
            problems.append(f"{rel} 缺失（示例配置是本地/远程部署入口，不应缺失）")
            continue
        problems.extend(scan_file(path))
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            stripped = line.strip()
            if stripped.startswith("#") or "=" not in stripped:
                continue
            key, _, val = stripped.partition("=")
            if key.strip() in MUST_STAY_PLACEHOLDER:
                v = val.strip().strip("\"'")
                if v and not PLACEHOLDER.match(v):
                    problems.append(
                        f"{rel}:{lineno}: {key.strip()} 不再是占位符（疑似填入真实值）"
                    )
    return problems


def run_negative_tests() -> tuple[int, int]:
    """反向自检：造出的假凭据必须被认出，占位符必须被放过。"""
    must_catch = [
        ("OpenAI 风格密钥", 'LLM_API_KEY="sk-' + "a1B2c3D4e5F6g7H8i9J0k1L2" + '"'),
        ("Anthropic 密钥", "key = 'sk-ant-" + "api03-AAAAbbbbCCCCddddEEEEffff" + "'"),
        ("AWS Access Key", "aws_key: AKIA" + "IOSFODNN7EXAMPLE"[:16]),
        ("GitHub Token", "token=ghp_" + "A" * 36),
        ("Slack Token", "slack=xoxb-" + "1234567890-abcdefghij"),
        ("私钥 PEM", "-----BEGIN " + "RSA PRIVATE KEY-----"),
        ("硬编码口令", 'password = "' + "Tr0ub4dor" + '&3xKcd"'),
    ]
    must_pass = [
        ("占位 sk-your-key-here", "LLM_API_KEY=sk-your-key-here"),
        ("占位 change-me-local", 'PB_ADMIN_PASSWORD="change-me-local"'),
        ("环境变量插值", 'api_key = "${LLM_API_KEY}"'),
        ("普通长 hash 不误报", "sha = '9f8c7b6a5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f00'"),
    ]

    def hit(line: str) -> str | None:
        for name, pat in PATTERNS:
            m = pat.search(line)
            if not m:
                continue
            val = m.groupdict().get("val") or m.group(0)
            if PLACEHOLDER.match(val.strip()):
                continue
            return name
        return None

    ok = 0
    total = len(must_catch) + len(must_pass)
    for name, line in must_catch:
        got = hit(line)
        if got:
            ok += 1
            print(f"  PASS [CAUGHT] 注入{name} -> {got}")
        else:
            print(f"  FAIL [MISSED] 注入{name} 未被识别")
    for name, line in must_pass:
        got = hit(line)
        if got is None:
            ok += 1
            print(f"  PASS [CLEAN] {name} 未误报")
        else:
            print(f"  FAIL [FALSE-POSITIVE] {name} 被误判为 {got}")
    return ok, total


def main() -> int:
    files = tracked_text_files()
    print(f"=== [1/4] 扫描 {len(files)} 个 git 跟踪文本文件 ===")
    hits: list[str] = []
    for path in files:
        hits.extend(scan_file(path))
    for h in hits:
        print(f"  FAIL {h}")
    print(f"  疑似泄漏 {len(hits)} 处（门禁 = 0）")

    print("=== [2/4] .env.example 占位符完整性 ===")
    env_problems = check_env_example()
    for p in env_problems:
        print(f"  FAIL {p}")
    print(f"  示例配置问题 {len(env_problems)} 处（门禁 = 0）")

    print("=== [3/4] 夹具白名单时效性（过期豁免必须删除） ===")
    stale = check_allowlist_fresh()
    for s in stale:
        print(f"  FAIL {s}")
    for rel, why in FIXTURE_ALLOWLIST.items():
        if not any(rel in s for s in stale):
            print(f"  OK   {rel} —— {why}")
    print(f"  过期豁免 {len(stale)} 条（门禁 = 0）")

    print("=== [4/4] 反向故障注入自检（预期全部准确识别且零误报） ===")
    neg_ok, neg_total = run_negative_tests()
    print(f"  反向自检：{neg_ok}/{neg_total} 项通过")

    failed = len(hits) + len(env_problems) + len(stale) + (neg_total - neg_ok)
    print()
    if failed:
        print(f"SECRET SCAN GATE FAILED ({failed} 项)")
        return 1
    print(f"SECRET SCAN GATE PASSED (0 泄漏 / 0 示例回填 / 反向自检 {neg_ok}/{neg_total})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
