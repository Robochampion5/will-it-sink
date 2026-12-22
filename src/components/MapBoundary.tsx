'use client'

import { Component, type ReactNode } from 'react'

/** If the map can't load or breaks, the rest of the screen keeps working. */
export class MapBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError = () => ({ broken: true })

  render() {
    return this.state.broken ? <p className="panel">The map couldn&apos;t load. Everything else still works.</p> : this.props.children
  }
}
