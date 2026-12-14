import { Component, ReactNode } from 'react'
import { log } from '../store'

/**
 * Keeps one part of the window working when another part fails: if a view throws while
 * drawing, only that view shows the error, with a button to try again, and the board,
 * tabs, menus and every other view carry on.
 */
export class Guard extends Component<{ name: string; resetKey?: unknown; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) { return { error } }

  componentDidCatch(error: Error) {
    try { log(`${this.props.name}: ${error.message}`) } catch { /* logging must not throw */ }
    console.error(error)
  }

  componentDidUpdate(prev: { resetKey?: unknown }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="guard" role="alert">
        <b>{this.props.name} ran into a problem.</b>
        <span className="dim">{this.state.error.message}</span>
        <button onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    )
  }
}
