import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface, ContextCategory } from 'claude-code'

import type { Fill, Group } from '../types'

const fill = atom({ plugin: 'context-meter', key: 'fill' } as const, null)

const BAR_CELLS = 30

/** Each group: its label, the category whose /context color it takes, and its members. */
const GROUPS = [
  { label: 'Messages', colorOf: 'messages', ids: ['messages'] },
  {
    label: 'Tools and MCP',
    colorOf: 'mcp_tools',
    ids: ['system_tools', 'mcp_tools', 'mcp_instructions', 'skills', 'custom_agents'],
  },
  { label: 'System', colorOf: 'system_prompt', ids: ['system_prompt', 'memory_files'] },
]

/** Sums /context's in-context rows into the three groups; unknown rows count as System. */
export function toGroups(categories: ContextCategory[]): Group[] {
  const used = categories.filter(c => c.kind === 'used')
  const groupOf = (c: ContextCategory) =>
    GROUPS.find(g => c.id && g.ids.includes(c.id)) ?? GROUPS[2]
  return GROUPS.map(g => {
    const members = used.filter(c => groupOf(c) === g)
    const color = (members.find(c => c.id === g.colorOf) ?? members[0])?.color ?? 'inactive'
    return { label: g.label, tokens: members.reduce((n, c) => n + c.tokens, 0), color }
  }).filter(g => g.tokens > 0)
}

/** Reads usage the way /context measures it (local estimate, no API call). */
async function refresh($: EngineInterface) {
  const { context } = await $.session.usage({ breakdown: 'summary' })
  const b = context.breakdown
  if (!b) return
  const next: Fill = {
    tokens: b.totalTokens,
    max: b.rawMaxTokens,
    percent: b.percentage,
    groups: toGroups(b.categories),
  }
  await update($, fill, () => next)
}

/** Bar cells per group (at least one each) and the cells left for free space. */
export function cells(groups: Group[], max: number): { counts: number[]; rest: number } {
  const counts = groups.map(g => Math.max(1, Math.round((g.tokens / max) * BAR_CELLS)))
  const rest = Math.max(0, BAR_CELLS - counts.reduce((a, b) => a + b, 0))
  return { counts, rest }
}

const k = (n: number) => `${Math.round(n / 1000)}k`

/** Fixed hues for the graphical bar, legible in light and dark mode. */
const HEX: Record<string, string> = {
  Messages: '#7F77DD',
  'Tools and MCP': '#1D9E75',
  System: '#888780',
}
const hex = (g: Group) => HEX[g.label] ?? '#888780'

const BAR_W = 280
const BAR_H = 6

/** A rounded bar, one segment per group over a faint track, as an SVG string. */
export function barSvg(groups: Group[], max: number): string {
  let x = 0
  const segments = groups.map(g => {
    const w = Math.max(2, (g.tokens / max) * BAR_W)
    const rect = `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${BAR_H}" fill="${hex(g)}"/>`
    x += w
    return rect
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_W}" height="${BAR_H}" viewBox="0 0 ${BAR_W} ${BAR_H}">` +
    `<clipPath id="r"><rect width="${BAR_W}" height="${BAR_H}" rx="${BAR_H / 2}"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${BAR_W}" height="${BAR_H}" fill="#88878033"/>${segments.join('')}</g></svg>`
  )
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  /** session.compact returns before the summary replaces the transcript; its rows mark that. */
  on('session.append', { door: 'compaction' }, async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const f = await read($, fill)
    if (e.props.hasSurvey || f === null) return next(e)
    const groups = f.groups ?? []
    const total = `${k(f.tokens)} / ${k(f.max)} (${f.percent}%)`

    if (e.surface !== 'terminal') {
      const { Box, Text, Svg } = $.ui.resolve(e)
      return (
        <Box flexDirection="column" rowGap="xs">
          <Box flexDirection="row" alignItems="center" columnGap="sm">
            <Svg source={barSvg(groups, f.max)} alt={`Context ${total}`} width={BAR_W} height={BAR_H} />
            <Text size="footnote" tabular dimColor>
              {total}
            </Text>
          </Box>
          <Box flexDirection="row" columnGap="md">
            {groups.map(g => (
              <Text size="caption">
                <Text color={hex(g)}>●</Text>
                <Text dimColor>
                  {' '}
                  {g.label} {k(g.tokens)}
                </Text>
              </Text>
            ))}
          </Box>
        </Box>
      )
    }

    const { Box, Text } = $.ui.resolve(e)
    const { counts, rest } = cells(groups, f.max)

    return (
      <Box flexDirection="column">
        <Text>
          {groups.map((g, i) => (
            <Text color={g.color}>{'━'.repeat(counts[i] ?? 1)}</Text>
          ))}
          <Text dimColor>{'─'.repeat(rest)}</Text>
          <Text dimColor>
            {'  '}
            {total}
          </Text>
        </Text>
        <Text>
          {groups.map(g => (
            <Text>
              <Text color={g.color}>●</Text>
              <Text dimColor>
                {' '}
                {g.label} {k(g.tokens)}
                {'   '}
              </Text>
            </Text>
          ))}
        </Text>
      </Box>
    )
  })
}
