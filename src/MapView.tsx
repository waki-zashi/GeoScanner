import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { KeyboardEvent, Ref } from 'react'
import { LocateFixed, Map as MapIcon } from 'lucide-react'
import { control, divIcon, geoJSON, imageOverlay, latLngBounds, map as createMap, marker, point, Polygon, tileLayer } from 'leaflet'
import type { GeoJSON, Map as LeafletMap } from 'leaflet'
import 'leaflet/dist/leaflet.css'

import type { Dataset } from './data'
import { getFieldStyle } from './fieldStyles'
import { rostovBounds, rostovNavigationBounds, streetTiles } from './rostovMap'

export type MapViewHandle = {
  focusField: (id: string, frameField?: boolean) => void
}

type MapViewProps = {
  ref?: Ref<MapViewHandle>
  bounds: Dataset['bounds']
  fields: Dataset['fields']
  imageUrl: string
  source: Dataset['source']
  observationCount: number
  onOpenImage: () => void
  results: Dataset['observations'][number]['results']
  showContours: boolean
  selectedFieldId: string | null
  onFieldSelect: (id: string) => void
}

function toMapBounds([west, south, east, north]: Dataset['bounds']) {
  return latLngBounds([south, west], [north, east])
}

function fitRegion(map: LeafletMap) {
  map.fitBounds(rostovBounds, { padding: [22, 22], animate: false })
}

function fitScene(map: LeafletMap, bounds: Dataset['bounds']) {
  map.fitBounds(toMapBounds(bounds), { padding: [14, 14], animate: false })
}

export function MapView({
  ref,
  bounds,
  fields,
  imageUrl,
  source,
  observationCount,
  onOpenImage,
  results,
  showContours,
  selectedFieldId,
  onFieldSelect,
}: MapViewProps) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const fieldsLayerRef = useRef<GeoJSON | null>(null)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)
  const [tilesIncomplete, setTilesIncomplete] = useState(false)
  const isRegional = source === 'demo'

  useImperativeHandle(ref, () => ({
    focusField(id, frameField = false) {
      const map = mapRef.current
      const field = fieldsLayerRef.current?.getLayers().find(
        (layer) => layer instanceof Polygon && layer.feature?.id === id,
      )
      if (!map || !(field instanceof Polygon)) return

      map.invalidateSize({ pan: false })
      if (frameField) {
        map.fitBounds(field.getBounds(), { padding: [40, 40], maxZoom: 16, animate: false })
        return
      }

      if (isRegional && map.getZoom() < map.getBoundsZoom(toMapBounds(bounds), false, point(28, 28))) {
        fitScene(map, bounds)
        return
      }

      const fieldBounds = field.getBounds()
      if (!map.getBounds().intersects(fieldBounds)) {
        map.fitBounds(fieldBounds, {
          padding: [40, 40],
          maxZoom: Math.max(map.getZoom(), 16),
          animate: false,
        })
      }
    },
  }), [bounds, isRegional])

  useEffect(() => {
    const element = container.current
    if (!element) return

    const map = createMap(element, {
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.125,
      trackResize: false,
      zoomAnimation: false,
      fadeAnimation: false,
      inertia: false,
      keyboard: false,
      maxBounds: isRegional ? rostovNavigationBounds : undefined,
      maxBoundsViscosity: isRegional ? 1 : 0,
      minZoom: isRegional ? 5 : undefined,
    })
    mapRef.current = map

    control.zoom({
      zoomInTitle: 'Приблизить',
      zoomOutTitle: 'Отдалить',
    }).addTo(map)
    control.scale({ imperial: false }).addTo(map)

    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
        map.invalidateSize({ debounceMoveend: true })
      }
    })
    observer.observe(element)

    return () => {
      observer.disconnect()
      map.remove()
      mapRef.current = null
    }
  }, [isRegional])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (isRegional) fitRegion(map)
    else fitScene(map, bounds)
  }, [bounds, isRegional])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !isRegional) return

    const credit = control.attribution({ prefix: false }).addTo(map)
    const streets = tileLayer(streetTiles.url, {
      attribution: streetTiles.attribution,
      referrerPolicy: 'strict-origin-when-cross-origin',
      noWrap: true,
      updateWhenIdle: true,
      keepBuffer: 1,
      maxZoom: 19,
    })

    let failed = false
    streets.on('loading', () => { failed = false })
    streets.on('tileerror', () => { failed = true })
    streets.on('load', () => setTilesIncomplete(failed))
    streets.addTo(map)

    return () => {
      streets.remove()
      streets.off('loading tileerror load')
      credit.remove()
    }
  }, [isRegional])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !isRegional) return

    const pin = document.createElement('button')
    pin.type = 'button'
    pin.className = 'scene-pin-button'
    pin.textContent = `Снимки · ${observationCount}`
    pin.setAttribute('aria-label', 'Открыть снимки участка под Зерноградом')
    function open(event: MouseEvent) {
      event.stopPropagation()
      onOpenImage()
    }
    pin.addEventListener('click', open)

    // The two observations cover the same footprint, so they share one pin.
    const scene = marker(toMapBounds(bounds).getCenter(), {
      icon: divIcon({
        className: 'scene-pin',
        html: pin,
        iconSize: [106, 34],
        iconAnchor: [53, 40],
      }),
      keyboard: false,
      autoPanOnFocus: false,
    }).addTo(map)

    return () => {
      scene.remove()
      pin.removeEventListener('click', open)
    }
  }, [bounds, isRegional, observationCount, onOpenImage])

  useEffect(() => {
    const map = mapRef.current
    if (!map || isRegional) return

    const raster = imageOverlay(imageUrl, toMapBounds(bounds), {
      alt: 'Спутниковый снимок участка',
    })
    raster.on('error', () => setFailedImageUrl(imageUrl))
    raster.on('load', () => setFailedImageUrl(null))
    raster.addTo(map)

    return () => {
      // Leaflet detaches map listeners in the layer's remove event.
      raster.remove()
      raster.off('load error')
    }
  }, [bounds, imageUrl, isRegional])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const layer = geoJSON(fields, {
      onEachFeature: (feature, field) => {
        const id = feature.id
        if (typeof id !== 'string') return

        // Leaflet treats string tooltips as HTML.
        const label = document.createElement('span')
        label.textContent = feature.properties.name
        field.bindTooltip(label)
        field.on('click', () => onFieldSelect(id))
      },
    })
    fieldsLayerRef.current = layer

    return () => {
      layer.remove()
      fieldsLayerRef.current = null
    }
  }, [fields, isRegional, onFieldSelect])

  useEffect(() => {
    const map = mapRef.current
    const layer = fieldsLayerRef.current
    if (!map || !layer) return

    if (showContours) layer.addTo(map)
    else layer.remove()
  }, [fields, isRegional, onFieldSelect, showContours])

  useEffect(() => {
    const layer = fieldsLayerRef.current
    if (!layer) return

    layer.setStyle((feature) => {
      const id = feature?.id
      return getFieldStyle(typeof id === 'string' ? results[id] : undefined, id === selectedFieldId)
    })
    if (showContours && selectedFieldId) {
      layer.eachLayer((field) => {
        if (field instanceof Polygon && field.feature?.id === selectedFieldId) field.bringToFront()
      })
    }
  }, [fields, isRegional, onFieldSelect, results, selectedFieldId, showContours])

  function showRegion() {
    const map = mapRef.current
    if (map) fitRegion(map)
  }

  function showScene() {
    const map = mapRef.current
    if (map) fitScene(map, bounds)
  }

  function moveByKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const map = mapRef.current
    if (!map || event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return

    const offsets = {
      ArrowLeft: [-80, 0],
      ArrowRight: [80, 0],
      ArrowUp: [0, -80],
      ArrowDown: [0, 80],
    } as const
    const offset = offsets[event.key as keyof typeof offsets]
    if (offset) {
      event.preventDefault()
      map.panBy([offset[0], offset[1]], { animate: false })
    } else if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault()
      map.setZoom(map.getZoom() + (event.key === '-' ? -1 : 1), { animate: false })
    }
  }

  return (
    <>
      <div className="map-frame">
        <div
          ref={container}
          className="scene-map"
          role="region"
          aria-label={isRegional ? 'Карта Ростовской области' : 'Карта сельскохозяйственных полей'}
          tabIndex={0}
          onKeyDown={moveByKeyboard}
        />
        <div className="map-actions">
          {isRegional && (
            <button className="map-reset" type="button" onClick={showRegion}>
              <MapIcon aria-hidden="true" />
              Вся область
            </button>
          )}
          <button className="map-reset" type="button" onClick={showScene}>
            <LocateFixed aria-hidden="true" />
            {isRegional ? 'К полям' : 'К снимку'}
          </button>
        </div>
      </div>
      {isRegional && tilesIncomplete && (
        <p className="map-error" role="status">
          Подложка загрузилась не полностью. Снимки доступны по метке.
        </p>
      )}
      {!isRegional && failedImageUrl === imageUrl && (
        <p className="map-error" role="alert">
          Снимок за эту дату недоступен.
        </p>
      )}
    </>
  )
}
