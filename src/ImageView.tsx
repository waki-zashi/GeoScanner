import { useMemo, useState } from 'react'
import { CRS, latLng } from 'leaflet'

import type { Dataset } from './data'
import { getFieldStyle } from './fieldStyles'

type ImageViewProps = {
  bounds: Dataset['bounds']
  fields: Dataset['fields']
  observation: Dataset['observations'][number]
  showContours: boolean
  selectedFieldId: string | null
  onFieldSelect: (id: string) => void
}

type FieldGeometry = Dataset['fields']['features'][number]['geometry']

function createImageProjection(
  [west, south, east, north]: Dataset['bounds'],
  width: number,
  height: number,
) {
  const projection = CRS.EPSG3857
  const topLeft = projection.project(latLng(north, west))
  const bottomRight = projection.project(latLng(south, east))

  return ([lon, lat]: number[]) => {
    const point = projection.project(latLng(lat, lon))
    const x = ((point.x - topLeft.x) / (bottomRight.x - topLeft.x)) * width
    const y = ((topLeft.y - point.y) / (topLeft.y - bottomRight.y)) * height
    return `${x} ${y}`
  }
}

function polygonPath(geometry: FieldGeometry, project: (point: number[]) => string) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  return polygons
    .flatMap((polygon) =>
      polygon.map((ring) => `M ${ring.map(project).join(' L ')} Z`),
    )
    .join(' ')
}

export function ImageView({
  bounds,
  fields,
  observation,
  showContours,
  selectedFieldId,
  onFieldSelect,
}: ImageViewProps) {
  const [imageFailed, setImageFailed] = useState(false)
  const { width, height, imageUrl } = observation
  const outlines = useMemo(() => {
    const project = createImageProjection(bounds, width, height)
    return fields.features.map((field) => ({
      id: field.id,
      name: field.properties.name,
      path: polygonPath(field.geometry, project),
    }))
  }, [bounds, fields, width, height])

  return (
    <>
      <svg
        className="scene-image"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="Контуры полей на спутниковом снимке"
      >
        <image
          href={imageUrl}
          width={width}
          height={height}
          aria-hidden="true"
          onError={() => setImageFailed(true)}
        />
        {showContours && outlines.map(({ id, name, path }) => {
          const selected = selectedFieldId === id
          const style = getFieldStyle(observation.results[id], selected)
          return (
            <path
              key={id}
              className="image-field"
              d={path}
              stroke={style.color}
              strokeWidth={style.weight}
              strokeDasharray={style.dashArray || undefined}
              fill={style.fillColor}
              fillOpacity={style.fillOpacity}
              fillRule="evenodd"
              vectorEffect="non-scaling-stroke"
              role="button"
              tabIndex={0}
              aria-label={name}
              aria-pressed={selected}
              onClick={() => onFieldSelect(id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onFieldSelect(id)
                }
              }}
            >
              <title>{name}</title>
            </path>
          )
        })}
      </svg>
      {imageFailed && (
        <p className="map-error" role="alert">
          Снимок за эту дату недоступен.
        </p>
      )}
    </>
  )
}
