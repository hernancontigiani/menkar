import type { MenuItemConstructorOptions } from 'electron'

export interface MenuSettings {
  readonly label: string
  open(): void
}

// A Mac's menu bar, made of the system's roles. No item carries one of Menkar's own keys: the page
// handles those, so a key never runs twice. Edit's copy and paste are the system's, for the text
// fields; the terminal takes the same keys first and stops them there.
export function macMenu(settings: MenuSettings): MenuItemConstructorOptions[] {
  return [
    {
      role: 'appMenu',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: settings.label, click: () => settings.open() },
        { type: 'separator' },
        { role: 'hide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      role: 'editMenu',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      role: 'windowMenu',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }],
    },
  ]
}
