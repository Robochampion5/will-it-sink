import L from 'leaflet'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
// The design's map colours.
const COLOURS: Record<string, object> = {
  background: { 'background-color': '#f0f3f4' },
  water: { 'fill-color': '#bcd9ea' },
}

// The background is extra: on any failure the map stays a plain colour with our own lines and pins.
export async function addBackground(map: L.Map): Promise<void> {
  let gone = false
  map.on('unload', () => (gone = true))
  try {
    if (!document.createElement('canvas').getContext('webgl2')) return
    const [maplibre, { maplibreGL }, style] = await Promise.all([
      import('maplibre-gl'),
      import('@maplibre/maplibre-gl-leaflet'),
      fetch(STYLE_URL, { signal: AbortSignal.timeout(8000) }).then((reply) => {
        if (!reply.ok) throw new Error(`map style: ${reply.status}`)
        return reply.json()
      }),
    ])
    if (gone) return
    maplibre.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString())
    // Their labels are in Thai, so every text and icon layer goes.
    style.layers = style.layers
      .filter((layer: { type: string }) => layer.type !== 'symbol')
      .map((layer: { id: string; paint?: object }) => ({ ...layer, paint: { ...layer.paint, ...COLOURS[layer.id] } }))
    const background = maplibreGL({ style })
    background.addTo(map)
    // Decoration inside a map that has its own name. MapLibre would call it "Map" in English.
    const canvas = background.getMaplibreMap().getCanvas()
    canvas.setAttribute('aria-hidden', 'true')
    canvas.removeAttribute('aria-label')
    canvas.tabIndex = -1
    // A tile that fails to load just leaves a gap; without a listener MapLibre logs it as an error.
    background.getMaplibreMap().on('error', () => {})
  } catch (error) {
    console.warn('Map background not shown', error)
  }
}
