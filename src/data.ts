import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'

type FieldGeometry = Polygon | MultiPolygon
type FieldProperties = { name: string }
type Field = Feature<FieldGeometry, FieldProperties> & { id: string }
type Fields = Omit<FeatureCollection<FieldGeometry, FieldProperties>, 'features'> & {
  features: Field[]
}

type CropCode = 'wheat' | 'corn' | 'sunflower'
type FieldResult =
  | { status: 'labeled'; cropCode: CropCode }
  | { status: 'needs_review'; cropCode: null }

type Observation = {
  id: string
  date: string
  imagePath: string
  width: number
  height: number
  sceneId: string
  stacUrl: string
  results: Record<string, FieldResult>
}

type DatasetManifest = {
  id: string
  title: string
  bounds: [west: number, south: number, east: number, north: number]
  imageCrs: 'EPSG:3857'
  geometryCrs: 'EPSG:4326'
  fieldsPath: string
  classificationMode: 'mock'
  attribution: string
  licenseUrl: string
  observations: Observation[]
}

export type Dataset = Omit<DatasetManifest, 'observations'> & {
  fields: Fields
  observations: (Observation & { imageUrl: string })[]
}

async function fetchJson<T>(url: URL, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) {
    throw new Error(`Не удалось загрузить ${url.pathname} (HTTP ${response.status}).`)
  }
  return response.json()
}

export async function loadDemoDataset(signal: AbortSignal): Promise<Dataset> {
  const manifestUrl = new URL(
    `${import.meta.env.BASE_URL}demo/rostov/dataset.json`,
    document.baseURI,
  )
  const manifest = await fetchJson<DatasetManifest>(manifestUrl, signal)
  if (!Array.isArray(manifest.observations) || manifest.observations.length === 0) {
    throw new Error('В демо-наборе отсутствуют даты съёмки.')
  }

  const fieldsUrl = new URL(manifest.fieldsPath, manifestUrl)
  const fields = await fetchJson<Fields>(fieldsUrl, signal)
  if (fields.type !== 'FeatureCollection' || !Array.isArray(fields.features)) {
    throw new Error('Файл не содержит коллекцию полей.')
  }

  return {
    ...manifest,
    fields,
    observations: manifest.observations.map((observation) => ({
      ...observation,
      imageUrl: new URL(observation.imagePath, manifestUrl).href,
    })),
  }
}
