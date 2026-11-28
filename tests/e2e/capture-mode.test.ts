import { describe, expect, test } from 'vitest'
import { captureMode, RAW, RELEASE_INSTANT } from '../../e2e/captures/mode'

const TREE = '/work/menkar'

// `npm run captures` photographs this tree for the site; a packaged build is photographed only
// into a folder of its own, for the release check, so the site never gets a packaged image.
describe('npm run captures still photographs only the tree', () => {
  test('with neither variable, the tree into RAW at the fixed instant', () => {
    expect(captureMode({}, TREE)).toEqual({ out: RAW, appPath: TREE, instant: 'fixed' })
  })

  test('a packaged build without MENKAR_CAPTURE_OUT is refused', () => {
    expect(() => captureMode({ MENKAR_E2E_EXECUTABLE: '/opt/Menkar/menkar' }, TREE)).toThrow(
      /MENKAR_CAPTURE_OUT/,
    )
  })

  test('MENKAR_CAPTURE_OUT without a packaged build is refused', () => {
    expect(() => captureMode({ MENKAR_CAPTURE_OUT: '/tmp/shots' }, TREE)).toThrow(
      /MENKAR_E2E_EXECUTABLE/,
    )
  })

  test("with both, the package's app.asar into that folder", () => {
    expect(
      captureMode(
        { MENKAR_E2E_EXECUTABLE: '/opt/Menkar/menkar', MENKAR_CAPTURE_OUT: '/tmp/shots' },
        TREE,
      ),
    ).toEqual({
      out: '/tmp/shots',
      appPath: '/opt/Menkar/resources/app.asar',
      instant: RELEASE_INSTANT,
    })
  })
})
