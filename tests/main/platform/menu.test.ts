// The menu bar: a Mac's, made of roles, with no item of Menkar's own keys; none on Linux.
import type { MenuItemConstructorOptions } from 'electron'
import { expect, test, vi } from 'vitest'
import { darwinOver } from '../../../src/main/platform/darwin'
import { linux } from '../../../src/main/platform/linux'
import { macMenu } from '../../../src/main/platform/menu'

const items = (menu: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions[] =>
  menu.flatMap((item) => [
    item,
    ...(Array.isArray(item.submenu) ? items(item.submenu as MenuItemConstructorOptions[]) : []),
  ])

test("a Mac's menu is Menkar, Edit and Window, of roles, and no item carries a key of its own", () => {
  const open = vi.fn()
  const menu = macMenu({ label: 'Settings', open })
  expect(menu.map((item) => item.role)).toEqual(['appMenu', 'editMenu', 'windowMenu'])
  const all = items(menu)
  expect(all.length).toBeGreaterThanOrEqual(15)
  expect(all.filter((item) => item.accelerator !== undefined)).toEqual([])
  const roles = all.map((item) => item.role).filter(Boolean)
  expect(roles).toEqual(expect.arrayContaining(['about', 'hide', 'quit', 'copy', 'paste']))
  // The system's Close Window would take Cmd+W, a tab's close.
  expect(roles).not.toContain('close')
  const settings = all.find((item) => item.label === 'Settings')
  settings?.click?.(undefined as never, undefined, undefined as never)
  expect(open).toHaveBeenCalledOnce()
})

test('Linux has no menu, and macOS has its own', () => {
  expect(linux.menu({ label: 'Settings', open: () => undefined })).toBeNull()
  const darwin = darwinOver({ run: async () => '', kill: () => undefined, typedFolder: () => '' })
  expect(darwin.menu({ label: 'Settings', open: () => undefined })).not.toBeNull()
})
