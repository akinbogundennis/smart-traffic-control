import { Component } from 'react'

// Catches failures inside the 3D renderer only (lazy import rejection or a
// render-time error) and reports them, so the shell can switch to the 2D
// fallback while the rest of the dashboard keeps running.

export default class SceneErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    if (import.meta.env?.DEV) console.warn('[3D] scene failed, using 2D fallback:', error)
    this.props.onError?.(error)
  }

  render() {
    // Unmounting the failed subtree lets its resources clean up.
    if (this.state.failed) return null
    return this.props.children
  }
}
