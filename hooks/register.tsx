import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface, ContextCategory } from 'claude-code'

import type { Fill, Group } from '../types'

const fill = atom({ plugin: 'context-meter', key: 'fill' } as const, null)
const open = atom({ plugin: 'context-meter', key: 'open' } as const, false)

/** The /context card's segments, in its order and colors; unknown used rows count as Other. */
const SEGMENTS = [
  { label: 'Messages', color: '#4D8AE6', ids: ['messages'] },
  { label: 'MCP', color: '#D76E38', ids: ['mcp_tools'] },
  { label: 'Tools', color: '#4BA58A', ids: ['system_tools'] },
  { label: 'System', color: '#C89132', ids: ['system_prompt'] },
  { label: 'Other', color: '#959595', ids: [] as string[] },
]
const BUFFER = { label: 'Buffer', color: '#5E5E5E' }
const TRACK = '#8080802E'

/** Sums /context's rows into its segments: used rows by id, then the autocompact buffer. */
export function toGroups(categories: ContextCategory[]): Group[] {
  const used = categories.filter(c => c.kind === 'used')
  const segmentOf = (c: ContextCategory) =>
    SEGMENTS.find(s => c.id && s.ids.includes(c.id)) ?? SEGMENTS[4]
  const groups = SEGMENTS.map(s => ({
    label: s.label,
    color: s.color,
    tokens: used.filter(c => segmentOf(c) === s).reduce((n, c) => n + c.tokens, 0),
  }))
  const buffer = categories.filter(c => c.kind === 'buffer').reduce((n, c) => n + c.tokens, 0)
  return [...groups, { ...BUFFER, tokens: buffer }].filter(g => g.tokens > 0)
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

/** Tokens as /context writes them: 189.2K, 400K. */
export const fmt = (n: number) => `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`

const BAR_W = 460
const BAR_H = 8
/** Hover group joining the bar to the legend it reveals while collapsed. */
const LEGEND_SCOPE = 'context-meter-legend'
const GAP = 1.5

/** Segments with a small gap and soft corners, inside a fully rounded bar over its track; a hovered segment lights up. */
export function barSvg(groups: Group[], max: number): string {
  let x = 0
  const pills = groups.map(g => {
    const w = Math.max(3, (g.tokens / max) * BAR_W - GAP)
    const pill = `<rect x="${x.toFixed(1)}" width="${w.toFixed(1)}" height="${BAR_H}" class="s" rx="2" fill="${g.color}"/>`
    x += w + GAP
    return pill
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_W}" height="${BAR_H}" viewBox="0 0 ${BAR_W} ${BAR_H}">` +
    '<style>.s:hover{filter:brightness(1.35)}</style>' +
    `<clipPath id="r"><rect width="${BAR_W}" height="${BAR_H}" rx="${BAR_H / 2}"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${BAR_W}" height="${BAR_H}" fill="${TRACK}"/>${pills.join('')}</g></svg>`
  )
}

/** A small ring drawn clockwise from the top to the percentage. */
export function ringSvg(percent: number): string {
  const C = 2 * Math.PI * 6
  const filled = (Math.min(100, Math.max(0, percent)) / 100) * C
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke-width="2">' +
    `<circle cx="8" cy="8" r="6" stroke="${TRACK}"/>` +
    `<path d="M8 2a6 6 0 1 1 0 12a6 6 0 1 1 0-12" stroke="#9C9C9C" stroke-linecap="round" stroke-dasharray="${filled.toFixed(2)} ${C.toFixed(2)}"/></svg>`
  )
}

/** A chevron pointing right, or down when open. */
const chevron = (isOpen: boolean) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#8C8C8C" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' +
  `<path d="${isOpen ? 'M3 4.5l3 3 3-3' : 'M4.5 3l3 3-3 3'}"/></svg>`

/** Bar cells per group for the terminal (at least one each) and the cells left over. */
export function cells(groups: Group[], max: number, width = 30): { counts: number[]; rest: number } {
  const counts = groups.map(g => Math.max(1, Math.round((g.tokens / max) * width)))
  const rest = Math.max(0, width - counts.reduce((a, b) => a + b, 0))
  return { counts, rest }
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
    const total = `${fmt(f.tokens)} / ${fmt(f.max)} (${f.percent}%)`

    if (e.surface !== 'terminal') {
      const { Box, Text, Svg, Button } = $.ui.resolve(e)
      const isOpen = await read($, open)
      return (
        <Box flexDirection="column" rowGap="sm" width="100%">
          <Box flexDirection="row" alignItems="center" columnGap="sm">
            <Svg source={ringSvg(f.percent)} alt="" width={16} height={16} />
            <Box hover={{ scope: LEGEND_SCOPE }}>
              <Svg source={barSvg(groups, f.max)} alt={`Context ${total}`} width={BAR_W} height={BAR_H} isInteractive />
            </Box>
            <Box flexGrow={1} />
            <Button key="context-meter" plain onPress={() => update($, open, v => !v)}>
              <Box flexDirection="row" alignItems="center" columnGap="sm" flexShrink={0}>
                <Text size="footnote" tabular dimColor>
                  {total}
                </Text>
                <Svg source={chevron(isOpen)} alt={isOpen ? 'Hide legend' : 'Show legend'} width={12} height={12} />
              </Box>
            </Button>
          </Box>
          <Box
            flexDirection="row"
            columnGap="sm"
            display={isOpen ? 'flex' : 'none'}
            hover={isOpen ? undefined : { scope: LEGEND_SCOPE, display: 'flex' }}
          >
            {groups.map(g => (
              <Text size="caption">
                <Text color={g.color}>●</Text>
                <Text dimColor>
                  {' '}
                  {g.label} {fmt(g.tokens)}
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
                {g.label} {fmt(g.tokens)}
                {'   '}
              </Text>
            </Text>
          ))}
        </Text>
      </Box>
    )
  })
}
