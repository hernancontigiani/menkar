// Whether the app ends when its last window closes. On macOS an app stays in the Dock with no window,
// and ends only when it was asked to quit (Cmd+Q, the Dock, logging out). Each window still asks
// about its unsaved files and running sessions first, and a question cancelled cancels the quit:
// Electron gives up a quit whose window refused to close, so the last close quits again.
export class Closing {
  #quitting = false
  // From the last window's close, its layout is the file's: a later save would write the window
  // away. A window opened again (from the Dock) lifts that.
  #lastClosed = false

  quitAsked(): void {
    this.#quitting = true
  }

  quitCancelled(): void {
    this.#quitting = false
  }

  get quitNoted(): boolean {
    return this.#quitting
  }

  quitsWithLastWindow(system: string): boolean {
    return system !== 'darwin' || this.#quitting
  }

  lastWindowClosing(): void {
    this.#lastClosed = true
  }

  windowOpened(): void {
    this.#lastClosed = false
  }

  get savesHeld(): boolean {
    return this.#lastClosed
  }
}

export const closing = new Closing()
