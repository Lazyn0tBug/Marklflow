#!/usr/bin/env python3
"""仓库脚本门禁 PreToolUse hook：拒绝绕开 package.json 直接调工具。

**package.json 是一等公民** ⇒⇒ 仓库把检查的步骤写成脚本 ⇒⇒ 每一步自带该有的
前置（构建、格式、lint 链）⇒⇒ 绕开脚本直接 `npx playwright` 会跳过这些前置，
测的是上一次的产物 ⇒⇒ 失败时又看不出是哪一步的前提没满足 ⇒⇒ ⇒④

**被包的工具从脚本表里推出来** ⇒⇒ 脚本的命令位置上出现过哪个工具 ⇒⇒ 哪个
工具就有脚本负责 ⇒⇒ 直接调它 ⇒⇒ 拦 ⇒⇒ 仓库里没有对应脚本的工具 ⇒⇒ 不拦 ⇒⇒ ⇒④
⇒⇒ ⇒⇒ 脚本表改了 ⇒⇒ 门禁跟着改 ⇒⇒ 不用两边各维护一份 ⇒⇒ ⇒④

判定方式：命令按 `&&` / `||` / `;` / `|` 切成段 ⇒⇒ 只看每段的头一个词 ⇒⇒
命令位置上的调用才会被拦 ⇒⇒ 提交说明、字符串、heredoc 正文里提到这些名字
不算 ⇒⇒ 免得拦下正当命令 ⇒⇒ ⇒④

另外拦下 `git commit/push --no-verify`：提交与推送钩子（.githooks/）是本地那一道门，
代理不该跳过它。

拒绝时 exit 2 并把 stderr 反馈给模型：反馈里给出该走的脚本。
任何内部异常一律放行（fail-open），避免 hook 自身故障卡死会话；但会打印
一行警告，让故障可见。
"""
import json
import os
import re
import sys

_SPLIT = re.compile(r"&&|\|\||;|\||\(")
_HEAD = re.compile(r"^\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(\S+)")
# 这些是"跑脚本的壳"，不是工具本身 ⇒⇒ 不算被包的工具
_RUNNERS = {"bun", "bunx", "npx", "node", "sh", "bash", "cd", "echo", "printf", "python3"}


def read_scripts(root):
    """脚本名 ⇒⇒ 命令字符串 ⇒⇒（仓库的步骤就是这些）"""
    try:
        with open(os.path.join(root, "package.json"), encoding="utf-8") as handle:
            return json.load(handle).get("scripts", {}) or {}
    except Exception:  # noqa: BLE001
        return {}


def head_token(segment):
    match = _HEAD.match(segment)
    return match.group(1) if match else ""


def wrapped_tools(scripts):
    """被脚本包住的工具 ⇒⇒ 工具名 ⇒⇒ 该走的脚本名"""
    tools = {}
    for name, command in scripts.items():
        if not isinstance(command, str):
            continue
        for segment in _SPLIT.split(command):
            token = head_token(segment)
            if not token:
                continue
            base = token.split("/")[-1]
            if base in _RUNNERS:
                rest = segment[segment.index(token) + len(token) :].strip().split()
                tool = rest[0] if rest else ""
            else:
                tool = base
            if tool and tool not in _RUNNERS and tool not in tools:
                tools[tool] = name
    return tools


def command_parts(command):
    """命令里真正是命令的部分：heredoc 正文、引号里的字、命令替换都不算"""
    cut = len(command)
    for marker in ("<<", "'", '"', "`"):
        index = command.find(marker)
        if index >= 0:
            cut = min(cut, index)
    return command[:cut]


def offending(command, tools):
    """返回 (被拦的工具, 命中的那一段)，没有就返回 None"""
    for segment in _SPLIT.split(command_parts(command)):
        token = head_token(segment)
        if not token:
            continue
        base = token.split("/")[-1]
        if base in ("npx", "bunx"):
            rest = segment[segment.index(token) + len(token) :].strip().split()
            # **跳过标志** ⇒⇒ `npx --no-install playwright` 调的还是那个工具 ⇒⇒ ⇒④
            while rest and rest[0].startswith("-"):
                rest = rest[1:]
            tool = rest[0] if rest else ""
        else:
            tool = base
        if tool in tools:
            return tool, segment.strip()
    return None


_NO_VERIFY = re.compile(r"\bgit\b[^;&|]*?\b(commit|push)\b(?P<rest>[^;&|]*)")


def skips_git_hooks(command):
    """`git commit/push --no-verify`（或 `git commit -n`）：跳过提交与推送钩子"""
    for match in _NO_VERIFY.finditer(command_parts(command)):
        flags = match.group("rest").split()
        if "--no-verify" in flags:
            return True
        if match.group(1) == "commit" and any(
            flag.startswith("-") and not flag.startswith("--") and "n" in flag[1:] for flag in flags
        ):
            return True
    return False


def deny(message):
    sys.stderr.write(message.rstrip() + "\n")
    sys.exit(2)


def main():
    try:
        raw = sys.stdin.read()
    except Exception:  # noqa: BLE001  fail-open
        return
    try:
        data = json.loads(raw) if raw.strip() else {}
    except Exception:  # noqa: BLE001  fail-open
        print("repo-scripts hook: 读不到工具输入，放行", file=sys.stderr)
        return
    if data.get("tool_name") != "Bash":
        return
    command = (data.get("tool_input") or {}).get("command") or ""
    if not command:
        return
    if skips_git_hooks(command):
        deny(
            "仓库脚本门禁：不要跳过提交与推送钩子（--no-verify）。\n"
            "  钩子在提交前自动排版，在推送前按改动跑对应的 lane，跳过它就是把问题留给 CI。\n"
            "  钩子拦下时，修好报出的问题再提交或推送；确实要跳过，请用户自己执行。"
        )
    root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    tools = wrapped_tools(read_scripts(root))
    hit = offending(command, tools)
    if hit is None:
        return
    tool, segment = hit
    deny(
        "仓库脚本门禁：这条命令绕开了 package.json 里定义的步骤。\n"
        f"  命令：{segment[:200]}\n"
        f"  该走：bun run {tools[tool]}\n"
        f"  为什么：那个脚本自带这一步该有的前置（构建、格式、lint 链），绕开就测了上一次的产物。"
    )


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception:  # noqa: BLE001  fail-open
        print("repo-scripts hook: 自身异常，放行", file=sys.stderr)
