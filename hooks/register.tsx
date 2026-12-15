import { atom, read, update } from 'claude-code'
import type { Register, EngineInterface, ContextCategory } from 'claude-code'

import type { Fill, Group } from '../types'

const fill = atom({ plugin: 'context-meter', key: 'fill' } as const, null)
const open = atom({ plugin: 'context-meter', key: 'open' } as const, false)
const confirming = atom({ plugin: 'context-meter', key: 'confirming' } as const, false)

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
    free: b.categories.filter(c => c.kind === 'free').reduce((n, c) => n + c.tokens, 0),
  }
  await update($, fill, () => next)
}

/** Tokens as /context writes them: 189.2K, 400K. */
export const fmt = (n: number) => `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`

const BAR_H = 8
const GAP = 1.5

/** A #RRGGBB color mixed a third of the way to white. */
export const lighten = (hex: string) =>
  `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) + (255 - parseInt(hex.slice(i, i + 2), 16)) / 3).toString(16).padStart(2, '0')).join('')}`

/**
 * One segment's pill, stretching to whatever width its box gives it (no viewBox, so
 * percentages resolve against the drawn size), with GAP px left clear on its right.
 * The first segment gets a round left end.
 */
export function pillSvg(color: string, isFirst: boolean): string {
  const body = isFirst
    ? `<rect width="8" height="${BAR_H}" rx="4" fill="${color}"/><rect x="4" height="${BAR_H}" rx="2" style="width:calc(100% - ${GAP + 4}px)" fill="${color}"/>`
    : `<rect height="${BAR_H}" rx="2" style="width:calc(100% - ${GAP}px)" fill="${color}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${BAR_H}">${body}</svg>`
}

/** The free track: a round right end, its left end drawn past the edge so it stays square. */
const TRACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${BAR_H}"><rect x="-8" height="${BAR_H}" rx="4" style="width:calc(100% + 8px)" fill="${TRACK}"/></svg>`

/** A share of the window in ten-thousandths, the finest flexGrow the engine takes. */
const grow = (tokens: number, max: number) => Math.round((tokens / max) * 10000)

/** Wide enough to fill any box; the desktop caps an Svg at its box's width. */
const STRETCH = 4096

/** How close usage is to the auto-compact point (used plus free space): grey, then amber from 60%, red from 80%. */
export function ringColor(f: Fill): string {
  const used = f.free === undefined ? f.tokens / f.max : f.tokens / (f.tokens + f.free)
  return used >= 0.8 ? '#E5534B' : used >= 0.6 ? '#D9A33A' : '#9C9C9C'
}

/** A segment's hover card: Messages 106.5K (27%). */
const tip = (g: Group, max: number) => `${g.label} ${fmt(g.tokens)} (${Math.round((g.tokens / max) * 100)}%)`

/** A small ring drawn clockwise from the top to the percentage. */
export function ringSvg(percent: number, color = '#9C9C9C'): string {
  const C = 2 * Math.PI * 6
  const filled = (Math.min(100, Math.max(0, percent)) / 100) * C
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke-width="2">' +
    `<circle cx="8" cy="8" r="6" stroke="${TRACK}"/>` +
    `<path d="M8 2a6 6 0 1 1 0 12a6 6 0 1 1 0-12" stroke="${color}" stroke-linecap="round" stroke-dasharray="${filled.toFixed(2)} ${C.toFixed(2)}"/></svg>`
  )
}

/** One chevron shape, pointing down, or up when open. */
const chevron = (isOpen: boolean) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#8C8C8C" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' +
  `<path d="${isOpen ? 'M3 7.5l3-3 3 3' : 'M3 4.5l3 3 3-3'}"/></svg>`

/** Bar cells per group for the terminal (at least one each) and the cells left over. */
export function cells(groups: Group[], max: number, width = 30): { counts: number[]; rest: number } {
  const counts = groups.map(g => Math.max(1, Math.round((g.tokens / max) * width)))
  const rest = Math.max(0, width - counts.reduce((a, b) => a + b, 0))
  return { counts, rest }
}

/** Compacts as /compact does; a hook's veto, or a turn that started meanwhile, is said in a toast. */
async function compactNow($: EngineInterface) {
  await update($, confirming, () => false)
  const result = await $.session.compact().catch((err: Error) => ({ skip: err.message }))
  if ('skip' in result) $.ui.toast(`Not compacted: ${result.skip}`)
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
      const isConfirming = await read($, confirming)
      return (
        <Box flexDirection="column" rowGap="sm" width="100%">
          <Box flexDirection="row" alignItems="center" columnGap="sm">
            <Svg source={ringSvg(f.percent, ringColor(f))} alt="" width={16} height={16} />
            <Text size="footnote">{`${f.percent}% used`}</Text>
            {f.free === undefined ? null : (
              <Text size="footnote" dimColor>
                {`·  ${fmt(f.free)} left before auto-compact`}
              </Text>
            )}
            <Box flexGrow={1} />
            <Box flexDirection="row" alignItems="center">
              <Text size="footnote" tabular dimColor>
                {`${fmt(f.tokens)} / ${fmt(f.max)}`}
              </Text>
              {/* A card Button: the padding gives its hover highlight room around the chevron. */}
              <Button key="context-meter" plain label={isOpen ? 'Hide legend' : 'Show legend'} onPress={async () => {
                  await update($, confirming, () => false)
                  await update($, open, v => !v)
                }}>
                <Box padding="xs">
                  <Svg source={chevron(isOpen)} alt="" width={12} height={12} />
                </Box>
              </Button>
            </Box>
          </Box>
          <Box flexDirection="row" width="100%">
            {groups.map((group, i) => (
              /**
               * A keyed Box per segment, growing by its tokens so the bar spans the band; its pill an image so the pointer stays
               * on the page. Hovering it lifts its card; the transparent cover on top lights the
               * segment's group (its no-op `top` gives it the hover rule a group needs), revealing a lighter pill.
               */
              <Box key={`context-meter-seg-${group.label}`} width={0} flexGrow={grow(group.tokens, f.max)} minWidth={0.5}>
                <Svg source={pillSvg(group.color, i === 0)} alt={tip(group, f.max)} width={STRETCH} height={BAR_H} />
                <Box position="absolute" display="none" hover={{ display: 'flex' }}>
                  <Text size="caption">{tip(group, f.max)}</Text>
                </Box>
                <Box
                  position="absolute"
                  top={0}
                  left={0}
                  width="100%"
                  display="none"
                  hover={{ scope: `context-meter-${group.label}`, display: 'flex' }}
                >
                  <Svg source={pillSvg(lighten(group.color), i === 0)} alt="" width={STRETCH} height={BAR_H} />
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
            ))}
            <Box width={0} flexGrow={Math.max(0, 10000 - groups.reduce((n, g) => n + grow(g.tokens, f.max), 0))}>
              <Svg source={TRACK_SVG} alt={`Context ${total}`} width={STRETCH} height={BAR_H} />
            </Box>
          </Box>
          {isOpen ? (
            <Box flexDirection="row" alignItems="center" columnGap="sm">
              {groups.map(g => (
                <Text size="caption">
                  <Text color={g.color}>●</Text>
                  <Text dimColor>
                    {' '}
                    {g.label} {fmt(g.tokens)}
                  </Text>
                </Text>
              ))}
              <Box flexGrow={1} />
              {/* Compaction cannot run mid-turn and cannot be undone: hidden while working, two presses otherwise. */}
              {e.props.isWorking ? null : isConfirming ? (
                <Box flexDirection="row" alignItems="center" columnGap="sm">
                  <Text size="caption" dimColor>
                    Summarize the conversation?
                  </Text>
                  <Button key="context-meter-compact-cancel" plain onPress={() => update($, confirming, () => false)}>
                    <Text size="caption">Cancel</Text>
                  </Button>
                  <Button key="context-meter-compact-confirm" variant="primary" onPress={() => compactNow($)}>
                    Compact
                  </Button>
                </Box>
              ) : (
                <Button key="context-meter-compact" plain onPress={() => update($, confirming, () => true)}>
                  <Text size="caption">Compact</Text>
                </Button>
              )}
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
