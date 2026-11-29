import { Component, type ReactNode } from "react";

/**
 * Keeps W1 on screen when the night block cannot start: its chunk failed to load (offline, a
 * stale hash after a deploy) or it threw. The night is an extra; the bench, the run and the
 * results are the page, so the block's place is simply left empty.
 */
export class NightBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error("Night block failed to start", error);
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
