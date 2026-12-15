# context-meter

**For the Claude desktop app (Code tab).** A mod that keeps context usage on screen above the chat box, so you can run `/compact` yourself before autocompact kicks in.

## Why

- **The desktop app has no always-on context display.** To see how full the context window is mid-conversation, you have to type `/context`.
- **Autocompaction can arrive without warning,** in the middle of an important task, and summarize away details you still needed.
- **This mod shows the number all the time,** so you can compact at a moment you choose.

## What it shows

![Illustration of the context card: ring, bar with 197.8K / 400K (49%) at its end and the legend expanded](assets/illustration.svg)

*Illustration drawn with the mod's colors and sizes; in the app the text uses the app's own font and colors.*

- Styled after the desktop context popover: a ring and `49% used`, the total on the right (`197.8K / 400K`), and a segmented bar underneath, against the autocompact window
- Hover a segment to see its name and size; click the total to show the legend (Messages, MCP, Tools, System, Other, Buffer) and the space left before auto-compact
- Local estimate only, no API calls; updates after each turn and after compaction
- Tried in the desktop app only; the terminal (as a text bar) and VS Code are supported in code but untested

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
