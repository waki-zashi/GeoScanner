import { useEffect, useRef, useState } from 'react'
import { control, geoJSON, imageOverlay, latLngBounds, map as createMap } from 'leaflet'
import type { GeoJSON, Map as LeafletMap, PathOptions } from 'leaflet'
import 'leaflet/dist/leaflet.css'

import type { Dataset } from './data'

type MapViewProps = {
  bounds: Dataset['bounds']
  fields: Dataset['fields']
  imageUrl: string
  selectedFieldId: string | null
  onFieldSelect: (id: string) => void
}

const fieldStyle: PathOptions = {
  color: '#fbbf24',
  weight: 2,
  fillColor: '#fbbf24',
  fillOpacity: 0.15,
}

const selectedStyle: PathOptions = {
  ...fieldStyle,
  color: '#fff',
  weight: 3,
  fillOpacity: 0.32,
}

function toMapBounds([west, south, east, north]: Dataset['bounds']) {
  return latLngBounds([south, west], [north, east])
}

function fitScene(map: LeafletMap, bounds: Dataset['bounds']) {
  map.fitBounds(toMapBounds(bounds), { padding: [24, 24], animate: false })
}

export function MapView({
  bounds,
  fields,
  imageUrl,
  selectedFieldId,
  onFieldSelect,
}: MapViewProps) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const fieldsLayerRef = useRef<GeoJSON | null>(null)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)

  useEffect(() => {
    const element = container.current
    if (!element) return

    const map = createMap(element, {
      attributionControl: false,
      zoomControl: false,
      zoomSnap: 0.25,
    })
    mapRef.current = map

    control.zoom({
      zoomInTitle: 'Приблизить',
      zoomOutTitle: 'Отдалить',
    }).addTo(map)
    control.scale({ imperial: false }).addTo(map)

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ debounceMoveend: true })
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
      raster.off()
      raster.remove()
    }
  }, [bounds, imageUrl])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const layer = geoJSON(fields, {
      style: fieldStyle,
      onEachFeature: (feature, field) => {
        const id = feature.id
        if (typeof id !== 'string') return

        // Leaflet treats string tooltips as HTML.
        const label = document.createElement('span')
        label.textContent = feature.properties.name
        field.bindTooltip(label)
        field.on('click', () => onFieldSelect(id))
      },
    }).addTo(map)
    fieldsLayerRef.current = layer

    return () => {
      layer.remove()
      fieldsLayerRef.current = null
    }
  }, [fields, onFieldSelect])

  useEffect(() => {
    fieldsLayerRef.current?.setStyle((feature) =>
      feature?.id === selectedFieldId ? selectedStyle : fieldStyle,
    )
  }, [fields, onFieldSelect, selectedFieldId])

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
          Снимок не загрузился. Контуры полей доступны на карте.
        </p>
      )}
    </>
  )
}
