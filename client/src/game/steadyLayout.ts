/**
 * Which layout the page has, kept while the player types (13.6). A keyboard on the screen makes the page short, which by
 * its size alone looks like a phone held sideways: the layout would change under the box being typed in, and take
 * the half-written message with it. So a change of height only never counts while a box is being typed in; turning the
 * device changes the width and always does. Plain, so it is tested without a browser.
 */
export interface LayoutPorts {
  /** Whether the page's size asks for the layout now. */
  matches: () => boolean;
  width: () => number;
  /** Whether a text box has the focus, so a keyboard may be up. */
  typing: () => boolean;
}

export class SteadyLayout {
  private readonly heard = new Set<() => void>();
  private held: { on: boolean; width: number } | null = null;

  constructor(private readonly ports: LayoutPorts) {}

  /** With nobody listening nothing would say that it changed: the size is asked each time. */
  now = (): boolean => (this.held && this.heard.size > 0 ? this.held.on : this.ports.matches());

  /** The page's size changed. */
  resized = (): void => {
    if (!this.held) return;
    const width = this.ports.width();
    if (this.ports.typing() && width === this.held.width) return;
    const was = this.held.on;
    this.held = { on: this.ports.matches(), width };
    if (this.held.on !== was) for (const changed of [...this.heard]) changed();
  };

  subscribe = (changed: () => void): (() => void) => {
    if (this.heard.size === 0) this.held = { on: this.ports.matches(), width: this.ports.width() };
    this.heard.add(changed);
    return () => this.heard.delete(changed);
  };
}
