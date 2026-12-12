// Quitting on macOS, where the app outlives its last window (plan 49, 3.5, D8). Given the system as
// a parameter, so Linux's CI holds both.
import { expect, test } from 'vitest'
import { Closing } from '../../src/main/closing'

test('quit, one window, confirmed: the app ends', () => {
  const closing = new Closing()
  closing.quitAsked()
  expect(closing.quitsWithLastWindow('darwin')).toBe(true)
})

test('quit, cancelled, then the window closed: the app stays', () => {
  const closing = new Closing()
  closing.quitAsked()
  closing.quitCancelled()
  expect(closing.quitsWithLastWindow('darwin')).toBe(false)
})

test('the last window closed with no quit asked: the app stays on macOS, and ends on Linux', () => {
  const closing = new Closing()
  expect(closing.quitsWithLastWindow('darwin')).toBe(false)
  expect(closing.quitsWithLastWindow('linux')).toBe(true)
  closing.quitCancelled()
  expect(closing.quitsWithLastWindow('linux')).toBe(true)
})

test('last window closed: nothing is saved over the file it left', () => {
  const closing = new Closing()
  expect(closing.savesHeld).toBe(false)
  closing.lastWindowClosing()
  expect(closing.savesHeld).toBe(true)
})

test('last window closed, reopened from the Dock: a change made then is saved again', () => {
  const closing = new Closing()
  closing.lastWindowClosing()
  closing.windowOpened()
  expect(closing.savesHeld).toBe(false)
})
