// Whether the app ends when its last window closes. On macOS an app stays in the Dock with no window,
// and ends only when it was asked to quit (Cmd+Q, the Dock, logging out). Each window still asks
// about its unsaved files and running sessions first, and a question cancelled cancels the quit:
// Electron gives up a quit whose window refused to close, so the last close quits again.
export class Closing {
  #quitting = false

  quitAsked(): void {
    this.#quitting = true
  }

  quitCancelled(): void {
    this.#quitting = false
  }

  quitsWithLastWindow(system: string): boolean {
    return system !== 'darwin' || this.#quitting
  }
}

export const closing = new Closing()
