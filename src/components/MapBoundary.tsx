'use client'

import { Component, type ReactNode } from 'react'
import { useLang } from './LangContext'

function Broken() {
  return <p className="panel">{useLang().t.map.broken}</p>
}

/** If the map can't load or breaks, the rest of the screen keeps working. */
export class MapBoundary extends Component<{ children: ReactNode; onBreak: () => void }, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError = () => ({ broken: true })

  componentDidCatch() {
    this.props.onBreak()
  }

  render() {
    return this.state.broken ? <Broken /> : this.props.children
  }
}
