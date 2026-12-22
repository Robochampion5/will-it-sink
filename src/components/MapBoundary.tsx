'use client'

import { Component, type ReactNode } from 'react'

/** If the map can't load or breaks, the rest of the screen keeps working. */
export class MapBoundary extends Component<{ children: ReactNode; onBreak: () => void }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError = () => ({ broken: true })

  componentDidCatch() {
    this.props.onBreak()
  }

  render() {
    return this.state.broken ? <p className="panel">The map couldn&apos;t load.</p> : this.props.children
  }
}
