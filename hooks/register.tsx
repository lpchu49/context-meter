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
const GAP = 1.5

type Span = { group: Group; x: number; w: number }

/** Where each segment's pill sits on the bar, left to right. */
function spans(groups: Group[], max: number): Span[] {
  let x = 0
  return groups.map(group => {
    const w = Math.max(3, (group.tokens / max) * BAR_W - GAP)
    const span = { group, x, w }
    x += w + GAP
    return span
  })
}

/** A #RRGGBB color mixed a third of the way to white. */
export const lighten = (hex: string) =>
  `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) + (255 - parseInt(hex.slice(i, i + 2), 16)) / 3).toString(16).padStart(2, '0')).join('')}`

/** Segments with a small gap and soft corners, inside a fully rounded bar over its track; the `lit` segment drawn lighter. */
export function barSvg(groups: Group[], max: number, lit?: Group): string {
  const pills = spans(groups, max).map(
    ({ group, x, w }) =>
      `<rect x="${x.toFixed(1)}" width="${w.toFixed(1)}" height="${BAR_H}" rx="2" fill="${group === lit ? lighten(group.color) : group.color}"/>`,
  )
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_W}" height="${BAR_H}" viewBox="0 0 ${BAR_W} ${BAR_H}">` +
    `<clipPath id="r"><rect width="${BAR_W}" height="${BAR_H}" rx="${BAR_H / 2}"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${BAR_W}" height="${BAR_H}" fill="${TRACK}"/>${pills.join('')}</g></svg>`
  )
}

/** The part of the whole bar from x to x + w, so slices side by side draw the bar unchanged. */
const sliceSvg = (bar: string, x: number, w: number) =>
  bar.replace(
    `width="${BAR_W}" height="${BAR_H}" viewBox="0 0 ${BAR_W} ${BAR_H}"`,
    `width="${w}" height="${BAR_H}" viewBox="${x} 0 ${w} ${BAR_H}"`,
  )

/** One slice per segment, cut on whole pixels mid-gap so no seam shows, then the free track; widths sum to the bar's. */
export function slices(groups: Group[], max: number): { group?: Group; x: number; w: number }[] {
  const cuts = spans(groups, max).map(({ group, x, w }) => ({ group, end: Math.min(BAR_W, Math.round(x + w + GAP / 2)) }))
  const parts = cuts.map(({ group, end }, i) => ({ group, x: cuts[i - 1]?.end ?? 0, w: end - (cuts[i - 1]?.end ?? 0) })).filter(p => p.w > 0)
  const end = cuts.at(-1)?.end ?? 0
  return end < BAR_W ? [...parts, { x: end, w: BAR_W - end }] : parts
}

/** A segment's hover card: Messages 106.5K (27%). */
const tip = (g: Group, max: number) => `${g.label} ${fmt(g.tokens)} (${Math.round((g.tokens / max) * 100)}%)`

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

    if (e.surface === 'mobile') {
      const { Box, Text, Svg } = $.ui.resolve(e)
      return (
        <Box flexDirection="column" rowGap="sm" width="100%">
          <Box flexDirection="row" alignItems="center" columnGap="sm">
            <Svg source={ringSvg(f.percent)} alt="" width={16} height={16} />
            <Text size="footnote" tabular dimColor>
              {total}
            </Text>
          </Box>
          <Svg source={barSvg(groups, f.max)} alt={`Context ${total}`} />
          <Box flexDirection="row" flexWrap="wrap" columnGap="sm">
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

    if (e.surface !== 'terminal') {
      const { Box, Text, Svg, Button } = $.ui.resolve(e)
      const isOpen = await read($, open)
      const bar = barSvg(groups, f.max)
      return (
        <Box flexDirection="column" rowGap="sm" width="100%">
          <Box flexDirection="row" alignItems="center" columnGap="sm">
            <Svg source={ringSvg(f.percent)} alt="" width={16} height={16} />
            <Box flexDirection="row" flexShrink={0}>
              {slices(groups, f.max).map(({ group, x, w }) =>
                group ? (
                  /**
                   * A keyed Box per segment, its slice an image so the pointer stays on the page.
                   * Hovering it lifts its card; the transparent cover on top lights the segment's
                   * group (its no-op `top` gives it the hover rule a group needs), revealing a lighter slice.
                   */
                  <Box key={`context-meter-seg-${group.label}`} flexShrink={0}>
                    <Svg source={sliceSvg(bar, x, w)} alt={tip(group, f.max)} width={w} height={BAR_H} />
                    <Box position="absolute" display="none" hover={{ display: 'flex' }}>
                      <Text size="caption">{tip(group, f.max)}</Text>
                    </Box>
                    <Box
                      position="absolute"
                      top={0}
                      left={0}
                      display="none"
                      hover={{ scope: `context-meter-${group.label}`, display: 'flex' }}
                    >
                      <Svg source={sliceSvg(barSvg(groups, f.max, group), x, w)} alt="" width={w} height={BAR_H} />
                    </Box>
                    <Box
                      position="absolute"
                      top={0}
                      bottom={0}
                      left={0}
                      right={0}
                      hover={{ scope: `context-meter-${group.label}`, top: 0 }}
                    />
                  </Box>
                ) : (
                  <Svg source={sliceSvg(bar, x, w)} alt={`Context ${total}`} width={w} height={BAR_H} />
                ),
              )}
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
          {isOpen ? (
            <Box flexDirection="row" columnGap="sm">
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
          ) : null}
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
