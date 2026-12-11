import { darwin } from './darwin'
import { linux } from './linux'
import type { Platform } from './types'

const chosen: Platform = process.platform === 'darwin' ? darwin : linux

export const platform = (): Platform => chosen
