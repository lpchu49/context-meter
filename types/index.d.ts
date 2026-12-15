export type Group = { label: string; tokens: number; color: string }
export type Fill = { tokens: number; max: number; percent: number; groups?: Group[]; free?: number }

declare module 'claude-code' {
  interface PluginState {
    'context-meter': { fill: Fill | null; open: boolean; confirming: boolean }
  }
}
