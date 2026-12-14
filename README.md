# context-meter

**For the Claude desktop app (Code tab).** A mod that keeps context usage on screen above the chat box, so you can run `/compact` yourself before autocompact kicks in.

## Why

- **The desktop app has no always-on context display.** To see how full the context window is mid-conversation, you have to type `/context`.
- **Autocompaction can arrive without warning,** in the middle of an important task, and summarize away details you still needed.
- **This mod shows the number all the time,** so you can compact at a moment you choose.

## What it shows

![Illustration of the context card: ring, bar with 197.8K / 400K (49%) at its end and the legend expanded](assets/illustration.svg)

*Illustration drawn with the mod's colors and sizes; in the app the text uses the app's own font and colors.*

- Styled after the desktop `/context` card: a small ring that fills with the percentage, a segmented bar in its colors with the total at its end, e.g. `197.8K / 400K (49%)`, against the autocompact window
- One line by default; hover a segment to see its name and size, or click the total to show the legend: Messages, MCP (tools), Tools (built-in), System (prompt), Other, Buffer (autocompact)
- Local estimate only, no API calls; updates after each turn and after compaction
- Tried in the desktop app only; the mobile app (a Mac session opened by Remote Control: bar, total and legend stacked), the terminal (as a text bar) and VS Code are supported in code but untested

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
