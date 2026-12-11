// The e2e suite opens real windows. It may only where the screen is nobody's: inside xvfb-run on
// Linux, and on macOS, which has none, where the workflow says so. Neither stands for the other.
import { afterEach, describe, expect, test, vi } from 'vitest'
import { ensureDisplay } from '../../e2e/display'
import { MAC, refuseOnAPersonsScreen } from '../../e2e/system'

const OWN = MAC ? 'MENKAR_E2E_ISOLATED' : 'MENKAR_E2E_XVFB'
const OTHER = MAC ? 'MENKAR_E2E_XVFB' : 'MENKAR_E2E_ISOLATED'

describe('a run that would open its windows on a person’s screen', () => {
  afterEach(() => vi.unstubAllEnvs())

  test('is refused, also with the other system’s variable set', () => {
    vi.stubEnv(OWN, undefined)
    vi.stubEnv(OTHER, '1')
    expect(refuseOnAPersonsScreen).toThrow('refusing to open a window here')
  })

  test('is let through with this system’s own', () => {
    vi.stubEnv(OWN, '1')
    expect(refuseOnAPersonsScreen).not.toThrow()
  })

  test.runIf(MAC)('is refused too by what starts the app without the launcher', async () => {
    vi.stubEnv(OWN, undefined)
    await expect(ensureDisplay()).rejects.toThrow('refusing to open a window here')
  })
})
