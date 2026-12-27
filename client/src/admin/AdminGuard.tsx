/** Shows a message in place of a dashboard that crashed, and tries again. */
import { Component, type ReactNode } from "react";

export const RETRY_MS = 5000;

/**
 * Begins the dashboard again when it can't show what it got. For a while after a new version goes live, the page can be new
 * and the game server still the old one (Cloudflare changes them one after the other), whose answer lacks what is new.
 */
export class AdminGuard extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };
  private timer: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError(): { crashed: boolean } {
    return { crashed: true };
  }

  override componentDidCatch(error: Error): void {
    console.error(error);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.setState({ crashed: false }), RETRY_MS);
  }

  override componentWillUnmount(): void {
    clearTimeout(this.timer);
  }

  override render(): ReactNode {
    return this.state.crashed ? <NotYet /> : this.props.children;
  }
}

const NotYet = () => (
  <main className="admin admin__login">
    <div className="admin__card" role="status">
      <h1>One moment</h1>
      <p>The dashboard got an answer it can’t show. That happens for a few minutes when a new version has just gone live. It tries again by itself every few seconds.</p>
      <button className="admin__button" onClick={() => location.reload()}>
        Reload the page
      </button>
      <p>If it is still like this after ten minutes, something else is wrong.</p>
    </div>
  </main>
);
