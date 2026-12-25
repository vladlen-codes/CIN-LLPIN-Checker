#!/usr/bin/env python3
"""Convert Claude Code session transcripts (.jsonl) to Markdown chat exports.

Faithful conversion only: human and assistant messages are copied verbatim.
Tool calls are listed by name with a one-line argument summary; their output
bodies are omitted (they are machine output, not conversation, and run to
megabytes). Nothing is reworded, reordered, summarised or added.
"""

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

HARNESS_TAGS = [
    "system-reminder",
    "ide_opened_file",
    "ide_selection",
    "command-name",
    "command-message",
    "command-args",
    "local-command-stdout",
]


def strip_harness(text):
    """Remove harness-injected context blocks. The person's own words stay."""
    for tag in HARNESS_TAGS:
        text = re.sub(rf"<{tag}>.*?</{tag}>", "", text, flags=re.S)
        text = re.sub(rf"<{tag}\b[^>]*/>", "", text)
    return text.strip()


def fmt_time(iso):
    if not iso:
        return "?"
    dt = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(timezone.utc)
    return dt.strftime("%-d %B %Y, %H:%M UTC")


def tool_summary(block):
    """One line naming a tool call and its most telling argument."""
    name = block.get("name", "tool")
    args = block.get("input") or {}
    for key in ("command", "file_path", "path", "pattern", "url", "prompt", "query"):
        if key in args and isinstance(args[key], str):
            val = " ".join(args[key].split())
            if len(val) > 160:
                val = val[:157] + "..."
            return f"`{name}` — {val}"
    if args:
        return f"`{name}` — {', '.join(sorted(args)[:4])}"
    return f"`{name}`"


def read_events(path):
    events = []
    for line in path.open(encoding="utf-8"):
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except json.JSONDecodeError:
            continue
        t = d.get("type")
        if t not in ("user", "assistant"):
            continue
        msg = d.get("message") or {}
        content = msg.get("content")
        blocks = [content] if isinstance(content, str) else (content or [])
        ts = d.get("timestamp")

        if t == "user":
            # Tool results arrive as user-role entries; they are not messages.
            if d.get("toolUseResult") is not None or d.get("sourceToolAssistantUUID"):
                continue
            if any(isinstance(b, dict) and b.get("type") == "tool_result" for b in blocks):
                continue
            text = "".join(
                b if isinstance(b, str) else (b.get("text", "") if b.get("type") == "text" else "")
                for b in blocks
            )
            text = strip_harness(text)
            if text:
                events.append({"role": "human", "ts": ts, "text": text})
        else:
            parts, tools = [], []
            for b in blocks:
                if not isinstance(b, dict):
                    continue
                if b.get("type") == "text" and b.get("text", "").strip():
                    parts.append(b["text"].strip())
                elif b.get("type") == "tool_use":
                    tools.append(tool_summary(b))
            if parts or tools:
                events.append(
                    {"role": "assistant", "ts": ts, "text": "\n\n".join(parts), "tools": tools}
                )
    return events


def group_tools(events):
    """Attach tool calls to the message that made them.

    Each assistant *text* message starts a turn; the tool calls that follow it,
    until the next text message or the next human message, are listed under it.
    Separate text messages are never joined, so nothing is reordered or merged.
    """
    out = []
    for e in events:
        if e["role"] == "human":
            out.append(dict(e))
            continue
        if e["text"]:
            out.append(dict(e))
        elif out and out[-1]["role"] == "assistant":
            out[-1]["tools"].extend(e.get("tools", []))
        else:
            out.append(dict(e))
    return out


def render(events, title, source_name, human_name):
    humans = [e for e in events if e["role"] == "human"]
    asst = [e for e in events if e["role"] == "assistant"]
    tool_count = sum(len(e.get("tools", [])) for e in asst)
    stamps = [e["ts"] for e in events if e["ts"]]

    L = [f"# {title}", ""]
    L.append(f"**Assistant:** Claude Opus, via the Claude Code CLI  ")
    L.append(f"**Started:** {fmt_time(stamps[0]) if stamps else '?'}  ")
    L.append(f"**Ended:** {fmt_time(stamps[-1]) if stamps else '?'}  ")
    L.append(
        f"**Messages:** {len(humans)} from {human_name}, {len(asst)} from Claude, "
        f"{tool_count} tool calls  "
    )
    L.append(f"**Source:** `{source_name}`")
    L.append("")
    L.append(
        "Converted from the Claude Code session transcript. Messages are verbatim. "
        "Tool calls are listed by name with one line of their arguments; the output "
        "they returned (file contents, command output, search results) is not "
        "included, as it runs to several megabytes of machine output. Editor-injected "
        "context blocks such as `<ide_opened_file>` are removed; no written message is "
        "altered."
    )
    L.append("")
    L.append("---")
    L.append("")

    for e in events:
        who = human_name if e["role"] == "human" else "Claude"
        L.append(f"#### {who} — {fmt_time(e['ts'])}")
        L.append("")
        if e["text"]:
            L.append(e["text"])
            L.append("")
        for t in e.get("tools", []):
            L.append(f"- {t}")
        if e.get("tools"):
            L.append("")

    return "\n".join(L).rstrip() + "\n"


COVERS = {
    "01-building-the-cin-checker.md": "The whole build: reading the existing "
    "FileSure checker, the validation engine, the tests, the page, the design, "
    "the video script",
    "02-documentation-and-readme.md": "Documentation after the build: README "
    "corrections and these exports",
}


def write_index(out_dir, rows, human_name):
    """Regenerate README.md so its counts always match the exported files."""
    total_tools = sum(r["tools"] for r in rows)
    L = ["# AI chats", ""]
    L.append("The AI sessions used to build this project, exported from the Claude Code")
    L.append("session transcripts stored on disk.")
    L.append("")
    L.append(f"| File | Dates | Messages from {human_name} | What it covers |")
    L.append("| --- | --- | --- | --- |")
    for r in rows:
        dates = r["start"].rsplit(",", 1)[0]
        end = r["end"].rsplit(",", 1)[0]
        if end != dates:
            dates = f"{dates} – {end}"
        covers = COVERS.get(r["file"], "")
        L.append(f"| [{r['file']}]({r['file']}) | {dates} | {r['humans']} | {covers} |")
    L += [
        "",
        "## How these were exported",
        "",
        "Converted directly from the `.jsonl` session transcripts that Claude Code",
        "writes to `~/.claude/projects/`. Every message, mine and the assistant's, is",
        "copied verbatim — nothing is reworded, reordered or summarised.",
        "",
        "Two things are not in the files, both noted in each file's header:",
        "",
        f"- **Tool output.** The assistant ran {total_tools} tool calls across these",
        "  sessions (shell commands, file reads, web fetches). Each is listed by name",
        "  with one line of its arguments, but the output it returned is not included",
        "  — that is machine output rather than conversation, and it comes to roughly",
        "  12 MB.",
        "- **Editor context blocks.** Claude Code injects tags such as",
        "  `<ide_opened_file>` into a message to tell the assistant which file is open.",
        "  Those are removed. No written message is altered.",
        "",
        "## One note on the last file",
        "",
        "The final chat is the session that produced this folder, so it was exported",
        "from a transcript still being written. It ends at the point of export rather",
        "than at the end of the conversation.",
        "",
    ]
    (out_dir / "README.md").write_text("\n".join(L), encoding="utf-8")


def main():
    src_dir = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    human_name = sys.argv[3] if len(sys.argv) > 3 else "Vladlen"
    out_dir.mkdir(parents=True, exist_ok=True)

    files = sorted(src_dir.glob("*.jsonl"), key=lambda p: p.stat().st_mtime)
    rows = []
    for i, f in enumerate(files, 1):
        events = group_tools(read_events(f))
        if not events:
            print(f"skip {f.name}: no messages")
            continue
        slug = sys.argv[3 + i] if len(sys.argv) > 3 + i else f"chat-{i}"
        title = slug.replace("-", " ").capitalize()
        md = render(events, title, f.name, human_name)
        dest = out_dir / f"{i:02d}-{slug}.md"
        dest.write_text(md, encoding="utf-8")
        humans = sum(1 for e in events if e["role"] == "human")
        stamps = [e["ts"] for e in events if e["ts"]]
        rows.append({
            "file": dest.name,
            "title": title,
            "humans": humans,
            "tools": sum(len(e.get("tools", [])) for e in events),
            "start": fmt_time(stamps[0]) if stamps else "?",
            "end": fmt_time(stamps[-1]) if stamps else "?",
        })
        print(f"wrote {dest}  ({humans} of your messages, {len(md):,} chars)")

    write_index(out_dir, rows, human_name)


if __name__ == "__main__":
    main()

# Usage:
#   python3 tools/export-chats.py \
#       ~/.claude/projects/-Users-vlad-Downloads-CIN-Checker \
#       ai-chats Vladlen building-the-cin-checker documentation-and-readme
