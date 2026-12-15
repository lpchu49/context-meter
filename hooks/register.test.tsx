import { expect, test } from 'claude-code/testing'
import { ringColor, ringSvg } from './register'
import type { ContextCategory, ContextCategoryId, ContextCategoryKind, SessionContextBreakdown, SessionAppendInput } from 'claude-code'

const BAND = {
  plugin: 'context-meter',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

const row = (id: ContextCategoryId, tokens: number, color: string, kind: ContextCategoryKind): ContextCategory =>
  ({ id, name: id, tokens, color, kind, isDeferred: kind === 'deferred' })

const CATEGORIES = [
  row('system_prompt', 11800, 'inactive', 'used'),
  row('system_tools', 15700, 'inactive', 'used'),
  row('mcp_tools', 25300, 'cyan_FOR_SUBAGENTS_ONLY', 'used'),
  row('mcp_instructions', 4600, 'cyan_FOR_SUBAGENTS_ONLY', 'used'),
  row('mcp_tools_deferred', 227400, 'inactive', 'deferred'),
  row('memory_files', 1600, 'warning', 'used'),
  row('skills', 9900, 'warning', 'used'),
  row('messages', 106500, 'purple_FOR_SUBAGENTS_ONLY', 'used'),
  row('free_space', 191600, 'promptBorder', 'free'),
  row('autocompact_buffer', 33000, 'inactive', 'buffer'),
]

test('desktop card: percent, free space and totals over the bar; pressing it shows the legend', async ($, on) => {
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: {
        tokens: 180000,
        window: 1000000,
        percent: 18,
        breakdown: { totalTokens: 175400, rawMaxTokens: 400000, maxTokens: 400000, percentage: 44, categories: CATEGORIES } as unknown as SessionContextBreakdown,
      },
    },
  }))
  on('turn.complete', () => ({ text: 'ok' }))

  await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Context window/ })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /^44% used$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^175\.4K \/ 400K$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Svg' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /● Messages/ })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /191\.6K left before auto-compact$/ })).toBeTruthy()

  await ui.press({ key: 'context-meter' })
  expect(await ui.find({ type: 'Text', text: /● Messages 106\.5K/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /● MCP 25\.3K/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /● Tools 15\.7K/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /● System 11\.8K/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /● Other 16\.1K/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /● Buffer 33K/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /deferred/i })).toBeFalsy()
  await ui.unmount()
})

test('a value saved by an earlier version (no groups) still draws the total', async ($, on) => {
  on('state.get', { key: 'fill' }, () => ({
    value: { value: { tokens: 130200, max: 400000, percent: 33, slices: [] }, version: 1 },
  }))

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^33% used$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^130\.2K \/ 400K$/ })).toBeTruthy()
  await ui.press({ key: 'context-meter' })
  expect(await ui.find({ type: 'Text', text: /left before auto-compact/ })).toBeFalsy()
  await ui.unmount()
})

test('the desktop draws the bar as an SVG; the terminal keeps the text bar', async ($, on) => {
  on('state.get', () => ({
    value: {
      value: {
        tokens: 241000, max: 400000, percent: 60,
        groups: [
          { label: 'Messages', tokens: 170000, color: 'x' },
          { label: 'Tools and MCP', tokens: 56000, color: 'x' },
          { label: 'System', tokens: 15000, color: 'x' },
        ],
      },
      version: 1,
    },
  }))

  const desk = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const svg = await desk.find({ type: 'Svg' })
  expect(svg).toBeTruthy()
  expect(await desk.find({ type: 'Text', text: /^241K \/ 400K$/ })).toBeTruthy()
  await desk.unmount()

  const term = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await term.find({ type: 'Svg' })).toBeFalsy()
  expect(await term.find({ type: 'Text', text: /━/ })).toBeTruthy()
  await term.unmount()
})

test('the bar drops to the compacted total once the compaction row lands', async ($, on) => {
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      rateLimits: [],
      context: {
        tokens: 44643,
        window: 1000000,
        percent: 4,
        breakdown: { totalTokens: 44643, rawMaxTokens: 400000, maxTokens: 400000, percentage: 11, categories: CATEGORIES } as unknown as SessionContextBreakdown,
      },
    },
  }))
  const message = { type: 'system', name: 'compact_boundary', content: [] } as const

  await $.session.append({ message, door: 'compaction', origin: { kind: 'engine' }, uuid: 'u1' } as unknown as SessionAppendInput)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^11% used$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^44\.6K \/ 400K$/ })).toBeTruthy()
  await ui.unmount()
})

test('the ring fills to the percentage', () => {
  const C = 2 * Math.PI * 6
  expect(ringSvg(64)).toContain(`stroke-dasharray="${(0.64 * C).toFixed(2)} ${C.toFixed(2)}"`)
  expect(ringSvg(0)).toContain(`stroke-dasharray="0.00 ${C.toFixed(2)}"`)
  expect(ringSvg(140)).toContain(`stroke-dasharray="${C.toFixed(2)} ${C.toFixed(2)}"`)
})

test('collapsed: each segment has a hover card and a brighter copy shown over it on hover', async ($, on) => {
  on('state.get', { key: 'fill' }, () => ({
    value: {
      value: {
        tokens: 139500, max: 400000, percent: 35,
        groups: [
          { label: 'Messages', tokens: 106500, color: '#4D8AE6' },
          { label: 'Buffer', tokens: 33000, color: '#5E5E5E' },
        ],
      },
      version: 1,
    },
  }))

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  type Node = { type?: string; props?: Record<string, unknown>; hover?: { scope?: string; display?: string; top?: number }; children?: unknown[] }
  const walk = (n: unknown): Node[] =>
    n && typeof n === 'object' ? [n as Node, ...((n as Node).children ?? []).flatMap(walk)] : []
  const root = (await ui.findAll({ type: 'Box' }))[0]
  const nodes = walk({ type: 'Box', children: root?.children })

  const segs = nodes.filter(n => String(n.props?.key ?? '').startsWith('context-meter-seg-'))
  expect(segs.length).toBe(2)
  for (const [seg, tip] of [[segs[0], 'Messages 106.5K (27%)'], [segs[1], 'Buffer 33K (8%)']] as const) {
    const placed = walk(seg).filter(n => n.props?.position === 'absolute')
    const card = placed.find(n => !n.hover?.scope)
    expect(card?.props?.display).toBe('none')
    expect(card?.hover?.display).toBe('flex')
    expect(JSON.stringify(card)).toContain(tip)

    const glow = placed.find(n => n.hover?.scope && n.hover.display === 'flex')
    expect(glow?.props?.display).toBe('none')
    expect(JSON.stringify(glow)).toContain('"Svg"')
    const trigger = placed.find(n => n.hover?.scope === glow?.hover?.scope && n !== glow)
    expect(trigger?.hover?.top).toBe(0)
    expect([trigger?.props?.top, trigger?.props?.bottom, trigger?.props?.left, trigger?.props?.right]).toEqual([0, 0, 0, 0])
  }
  const scopes = segs.map(seg => walk(seg).find(n => n.hover?.scope)?.hover?.scope)
  expect(new Set(scopes).size).toBe(2)

  expect(segs.map(seg => seg.props?.flexGrow)).toEqual([2663, 825])
  const track = nodes.find(n => n.type === 'Box' && n.children?.length === 1 && JSON.stringify(n).includes('"alt":"Context '))
  expect(track?.props?.flexGrow).toBe(10000 - 2663 - 825)
  expect(nodes.some(n => n.props?.display === 'none' && JSON.stringify(n).includes('● Messages'))).toBe(false)
  await ui.unmount()
})

test('collapsed: the totals row sits above the bar, not beside it', async ($, on) => {
  on('state.get', { key: 'fill' }, () => ({
    value: { value: { tokens: 95500, max: 400000, percent: 24, groups: [{ label: 'Messages', tokens: 95500, color: '#4D8AE6' }] }, version: 1 },
  }))

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const root = (await ui.findAll({ type: 'Box' }))[0]
  expect(root?.props.flexDirection).toBe('column')
  const [top, bar] = (root?.children ?? []) as { children?: unknown[] }[]
  expect(JSON.stringify(top)).toContain('24% used')
  expect(JSON.stringify(top)).toContain('"key":"context-meter"')
  expect(JSON.stringify(top)).not.toContain('context-meter-seg-')
  expect(JSON.stringify(bar)).toContain('context-meter-seg-Messages')
  await ui.unmount()
})

test('the ring turns amber, then red, as usage nears the auto-compact point', () => {
  const at = (tokens: number, free: number) => ringColor({ tokens, free, max: 400000, percent: 0 })
  expect(at(100000, 267000)).toBe('#9C9C9C')
  expect(at(230000, 137000)).toBe('#D9A33A')
  expect(at(300000, 67000)).toBe('#E5534B')
  expect(ringColor({ tokens: 330000, max: 400000, percent: 82 })).toBe('#E5534B')
})

test('the chevron is one drawn shape, flipped when open, sitting right beside the totals', async ($, on) => {
  on('state.get', { key: 'fill' }, () => ({
    value: { value: { tokens: 204800, max: 400000, percent: 51, groups: [{ label: 'Messages', tokens: 204800, color: '#4D8AE6' }] }, version: 1 },
  }))
  type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
  const walk = (n: unknown): Node[] =>
    n && typeof n === 'object' ? [n as Node, ...((n as Node).children ?? []).flatMap(walk)] : []
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const toggle = async () => {
    const root = (await ui.findAll({ type: 'Box' }))[0]
    const nodes = walk({ type: 'Box', children: root?.children })
    const group = nodes.find(n => n.type === 'Box' && (n.children as Node[] | undefined)?.some(c => c.type === 'Button'))
    const svg = walk(group).find(n => n.type === 'Svg')
    return { group, source: String(svg?.props?.source ?? '') }
  }

  const closed = await toggle()
  expect(closed.group?.props?.columnGap).toBeUndefined()
  expect(JSON.stringify(closed.group)).toContain('204.8K / 400K')
  expect(closed.source).toContain('<path')
  await ui.press({ key: 'context-meter' })
  const opened = await toggle()
  expect(opened.source).not.toBe(closed.source)
  expect(opened.source.replace(/<path[^>]*>/, '')).toBe(closed.source.replace(/<path[^>]*>/, ''))
  await ui.unmount()
})

const SAVED = {
  value: { value: { tokens: 300000, max: 400000, percent: 75, free: 67000, groups: [{ label: 'Messages', tokens: 300000, color: '#4D8AE6' }] }, version: 1 },
}

test('compact: only when expanded, and only after a confirm', async ($, on) => {
  on('state.get', { key: 'fill' }, () => SAVED)
  const calls: unknown[] = []
  on('session.compact', (_$, e) => {
    calls.push(e)
    return { skip: 'test' }
  })
  on('ui.toast', () => ({ value: undefined }))

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact' })).toBeFalsy()

  await ui.press({ key: 'context-meter' })
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact' })).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact-confirm' })).toBeFalsy()

  await ui.press({ key: 'context-meter-compact' })
  expect(calls.length).toBe(0)
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact' })).toBeFalsy()
  await ui.press({ key: 'context-meter-compact-cancel' })
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact-confirm' })).toBeFalsy()
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact' })).toBeTruthy()

  await ui.press({ key: 'context-meter-compact' })
  await ui.press({ key: 'context-meter-compact-confirm' })
  expect(calls.length).toBe(1)
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact-confirm' })).toBeFalsy()
  await ui.unmount()
})

test('compact: a skipped compaction says why', async ($, on) => {
  on('state.get', { key: 'fill' }, () => SAVED)
  on('session.compact', () => ({ skip: 'blocked by a hook' }))
  const toasts: unknown[] = []
  on('ui.toast', (_$, e) => {
    toasts.push(e)
    return { value: undefined }
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'context-meter' })
  await ui.press({ key: 'context-meter-compact' })
  await ui.press({ key: 'context-meter-compact-confirm' })
  expect(JSON.stringify(toasts)).toContain('blocked by a hook')
  await ui.unmount()
})

test('compact: no button while a turn runs', async ($, on) => {
  on('state.get', { key: 'fill' }, () => SAVED)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, isWorking: true } })
  await ui.press({ key: 'context-meter' })
  expect(await ui.find({ type: 'Text', text: /● Messages/ })).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 'context-meter-compact' })).toBeFalsy()
  await ui.unmount()
})
