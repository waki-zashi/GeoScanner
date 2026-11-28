import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Ref } from 'react'
import { control, geoJSON, imageOverlay, latLngBounds, map as createMap, Polygon } from 'leaflet'
import type { GeoJSON, Map as LeafletMap } from 'leaflet'
import 'leaflet/dist/leaflet.css'

import type { Dataset } from './data'
import { getFieldStyle } from './fieldStyles'

export type MapViewHandle = {
  focusField: (id: string) => void
}

type MapViewProps = {
  ref?: Ref<MapViewHandle>
  bounds: Dataset['bounds']
  fields: Dataset['fields']
  imageUrl: string
  results: Dataset['observations'][number]['results']
  showContours: boolean
  selectedFieldId: string | null
  onFieldSelect: (id: string) => void
}

function toMapBounds([west, south, east, north]: Dataset['bounds']) {
  return latLngBounds([south, west], [north, east])
}

function fitScene(map: LeafletMap, bounds: Dataset['bounds']) {
  map.fitBounds(toMapBounds(bounds), { padding: [24, 24], animate: false })
}

export function MapView({
  ref,
  bounds,
  fields,
  imageUrl,
  results,
  showContours,
  selectedFieldId,
  onFieldSelect,
}: MapViewProps) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const fieldsLayerRef = useRef<GeoJSON | null>(null)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)

  useImperativeHandle(ref, () => ({
    focusField(id) {
      const map = mapRef.current
      const field = fieldsLayerRef.current?.getLayers().find(
        (layer) => layer instanceof Polygon && layer.feature?.id === id,
      )
      if (!map || !(field instanceof Polygon)) return

      const fieldBounds = field.getBounds()
      if (!map.getBounds().intersects(fieldBounds)) {
        map.fitBounds(fieldBounds, {
          padding: [40, 40],
          maxZoom: Math.max(map.getZoom(), 16),
          animate: false,
        })
      }
    },
  }), [])

  useEffect(() => {
    const element = container.current
    if (!element) return

    const map = createMap(element, {
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.25,
      trackResize: false,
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
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (map) fitScene(map, bounds)
  }, [bounds])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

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
  }, [bounds, imageUrl])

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
  }, [fields, onFieldSelect])

  useEffect(() => {
    const map = mapRef.current
    const layer = fieldsLayerRef.current
    if (!map || !layer) return

    if (showContours) layer.addTo(map)
    else layer.remove()
  }, [fields, onFieldSelect, showContours])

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
  }, [fields, onFieldSelect, results, selectedFieldId, showContours])

  return (
    <>
      <div className="map-frame">
        <div
          ref={container}
          className="scene-map"
          role="region"
          aria-label="Карта сельскохозяйственных полей"
        />
        <button
          className="map-reset"
          type="button"
          onClick={() => {
            const map = mapRef.current
            if (map) fitScene(map, bounds)
          }}
        >
          К снимку
        </button>
      </div>
      {failedImageUrl === imageUrl && (
        <p className="map-error" role="alert">
          Снимок за эту дату недоступен.
        </p>
      )}
    </>
  )
}
