# context-meter

A Claude Code mod that shows context usage above the prompt, so you can run `/compact` yourself before autocompact kicks in.

- Total against the autocompact window, e.g. `175k / 400k (44%)`, matching `/context`
- Colored bar and legend: Messages, Tools and MCP, System
- Local estimate only, no API calls; updates after each turn and after compaction

## Install

In Claude Code:

```
/plugin install context-meter --marketplace lpchu49/context-meter
```

Or from a shell:

```bash
claude plugin install context-meter --marketplace lpchu49/context-meter
```

Run `/reload-plugins` in chats that were already open.
