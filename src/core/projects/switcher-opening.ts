// Imports nothing: the renderer reads it.

// What the switcher does once main has sent its list of `count` entries; the list opens on the
// previous project, the second entry. Ctrl still held, or nothing to switch to: the list opens.
// Ctrl let go before the list arrived is a quick press: it jumps to that entry at once, as
// letting go of the open list does.
export function switcherOpening(
  count: number,
  held: boolean,
): { readonly kind: 'list' } | { readonly kind: 'jump'; readonly to: number } {
  return held || count === 0 ? { kind: 'list' } : { kind: 'jump', to: Math.min(1, count - 1) }
}
