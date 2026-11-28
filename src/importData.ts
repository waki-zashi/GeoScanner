import type { Dataset } from './data'

type Coordinate = 'west' | 'south' | 'east' | 'north'
export type ImportField = 'image' | 'geojson' | 'date' | Coordinate
export type ImportErrors = Partial<Record<ImportField, string>>
export type ImportFormValues = Record<Coordinate, string> & {
  image: File | null
  geojson: File | null
  date: string
}

type ImportInput = {
  image: File
  geojson: File
  date: string
  bounds: Dataset['bounds']
}

type CheckedForm =
  | { input: ImportInput; errors: null }
  | { input: null; errors: ImportErrors }

type Field = Dataset['fields']['features'][number]
type FieldGeometry = Field['geometry']
type FieldResults = Dataset['observations'][number]['results']

const mebibyte = 1024 * 1024
const maxImageSide = 4096
const maxFeatures = 200
const maxLatitude = 85.0511

export class ImportError extends Error {
  constructor(readonly field: ImportField, message: string) {
    super(message)
  }
}

function checkCoordinate(text: string, limit: number, label: string, reject: (message: string) => void) {
  const normalized = text.trim().replace(',', '.')
  const value = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized) ? Number(normalized) : NaN
  if (!Number.isFinite(value) || Math.abs(value) > limit) {
    const formattedLimit = String(limit).replace('.', ',')
    reject(`Укажите ${label} от −${formattedLimit} до ${formattedLimit} в градусах.`)
    return NaN
  }
  return value
}

function validDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000')) return false
  const normalized = new Date(date)
  return Number.isFinite(normalized.getTime()) && normalized.toISOString().slice(0, 10) === date
}

export function checkImportForm(values: ImportFormValues): CheckedForm {
  const errors: ImportErrors = {}
  const { image, geojson, date } = values
  if (!image) errors.image = 'Выберите снимок JPG или PNG.'
  else if (!/\.(?:jpe?g|png)$/i.test(image.name)) errors.image = 'Выберите JPG или PNG.'
  else if (image.size > 10 * mebibyte) errors.image = 'Размер снимка превышает 10 МиБ.'

  if (!geojson) errors.geojson = 'Выберите файл с контурами полей.'
  else if (!/\.(?:geojson|json)$/i.test(geojson.name)) errors.geojson = 'Выберите файл .geojson или .json.'
  else if (geojson.size > mebibyte) errors.geojson = 'Размер GeoJSON превышает 1 МиБ.'

  if (!validDate(date)) errors.date = 'Укажите дату съёмки.'

  const west = checkCoordinate(values.west, 180, 'долготу', (message) => { errors.west = message })
  const south = checkCoordinate(values.south, maxLatitude, 'широту', (message) => { errors.south = message })
  const east = checkCoordinate(values.east, 180, 'долготу', (message) => { errors.east = message })
  const north = checkCoordinate(values.north, maxLatitude, 'широту', (message) => { errors.north = message })

  if (west >= east) errors.east = 'Восточная долгота должна быть больше западной.'
  if (south >= north) errors.north = 'Северная широта должна быть больше южной.'

  if (!image || !geojson || Object.keys(errors).length) return { input: null, errors }
  return { input: { image, geojson, date, bounds: [west, south, east, north] }, errors: null }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validPosition(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 2 && value.length <= 3
    && value.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= maxLatitude
}

function readRing(value: unknown, bounds: Dataset['bounds'], fieldName: string) {
  if (!Array.isArray(value) || value.length < 4 || !value.every(validPosition)) {
    throw new ImportError('geojson', `${fieldName} содержит некорректные координаты кольца.`)
  }
  const first = value[0]
  const last = value[value.length - 1]
  if (first.length !== last.length || !first.every((coordinate, index) => coordinate === last[index])) {
    throw new ImportError('geojson', `${fieldName} содержит незамкнутый контур.`)
  }

  const [west, south, east, north] = bounds
  if (value.some(([lon, lat]) => lon < west || lon > east || lat < south || lat > north)) {
    throw new ImportError('geojson', `${fieldName} выходит за границы снимка. Проверьте углы или обрежьте контур.`)
  }

  const [lon, lat] = first
  let twiceArea = 0
  for (let index = 1; index < value.length - 1; index++) {
    const [ax, ay] = value[index]
    const [bx, by] = value[index + 1]
    twiceArea += (ax - lon) * (by - lat) - (bx - lon) * (ay - lat)
  }
  if (twiceArea === 0) throw new ImportError('geojson', `${fieldName} содержит кольцо нулевой площади.`)
  return value
}

function readPolygon(value: unknown, bounds: Dataset['bounds'], fieldName: string) {
  if (!Array.isArray(value) || !value.length) {
    throw new ImportError('geojson', `${fieldName} содержит пустой полигон.`)
  }
  return value.map((ring: unknown) => readRing(ring, bounds, fieldName))
}

function readGeometry(value: unknown, bounds: Dataset['bounds'], fieldName: string): FieldGeometry {
  if (isRecord(value) && value.type === 'Polygon') {
    return { type: 'Polygon', coordinates: readPolygon(value.coordinates, bounds, fieldName) }
  }
  if (isRecord(value) && value.type === 'MultiPolygon' && Array.isArray(value.coordinates) && value.coordinates.length) {
    return {
      type: 'MultiPolygon',
      coordinates: value.coordinates.map((polygon: unknown) => readPolygon(polygon, bounds, fieldName)),
    }
  }
  throw new ImportError('geojson', `${fieldName} должно иметь геометрию Polygon или MultiPolygon.`)
}

function readId(value: unknown, fieldName: string) {
  if (value === undefined) return null
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  throw new ImportError('geojson', `${fieldName} содержит некорректный идентификатор.`)
}

function readFields(value: unknown, bounds: Dataset['bounds']): Dataset['fields'] {
  if (!isRecord(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features)) {
    throw new ImportError('geojson', 'Файл должен содержать GeoJSON FeatureCollection.')
  }
  if (!value.features.length) throw new ImportError('geojson', 'В файле нет полей.')
  if (value.features.length > maxFeatures) {
    throw new ImportError('geojson', 'В одном файле можно открыть до 200 полей.')
  }

  // Reserve explicit IDs first, including those after features without IDs.
  const used = new Set<string>()
  const records = value.features.map((item: unknown, index: number) => {
    const defaultName = `Поле ${String(index + 1).padStart(2, '0')}`
    if (!isRecord(item) || item.type !== 'Feature') {
      throw new ImportError('geojson', `${defaultName} должно быть объектом Feature.`)
    }
    const name = isRecord(item.properties) && typeof item.properties.name === 'string'
      ? item.properties.name.trim() || defaultName
      : defaultName
    const id = readId(item.id, name)
    if (id !== null) {
      if (used.has(id)) throw new ImportError('geojson', `Идентификатор «${id}» встречается несколько раз.`)
      used.add(id)
    }
    return { id, name, geometry: readGeometry(item.geometry, bounds, name) }
  })

  let nextNumber = 1
  const features: Field[] = records.map(({ id, name, geometry }) => {
    if (id === null) {
      do {
        id = `F-${String(nextNumber++).padStart(2, '0')}`
      } while (used.has(id))
      used.add(id)
    }
    return { type: 'Feature', id, properties: { name }, geometry }
  })
  return { type: 'FeatureCollection', features }
}

function mockResults(fields: Field[]): FieldResults {
  const cropOrder = ['wheat', 'corn', 'sunflower'] as const
  return Object.fromEntries(fields.map((field, index) => [
    field.id,
    index === 3
      ? { cropCode: null, status: 'needs_review' }
      : { cropCode: cropOrder[index % cropOrder.length], status: 'labeled' },
  ]))
}

async function readJson(file: File): Promise<unknown> {
  try {
    return JSON.parse(await file.text())
  } catch {
    throw new ImportError('geojson', 'Файл не открылся как JSON. Проверьте содержимое GeoJSON.')
  }
}

async function checkImageSignature(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const pngHeader = [137, 80, 78, 71, 13, 10, 26, 10]
  const isPng = pngHeader.every((byte, index) => bytes[index] === byte)
  const isJpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  const extensionMatches = /\.png$/i.test(file.name) ? isPng : isJpeg
  if (!extensionMatches) throw new ImportError('image', 'Снимок не открылся. Проверьте файл JPG или PNG.')
}

async function decodeImage(url: string) {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    throw new ImportError('image', 'Снимок не открылся. Попробуйте другой файл.')
  }

  const { naturalWidth: width, naturalHeight: height } = image
  if (width > maxImageSide || height > maxImageSide) {
    throw new ImportError('image', 'Размер снимка превышает 4096 px по одной из сторон.')
  }
  return { width, height }
}

export async function prepareLocalDataset(input: ImportInput, signal: AbortSignal): Promise<Dataset> {
  await checkImageSignature(input.image)
  signal.throwIfAborted()
  const json = await readJson(input.geojson)
  signal.throwIfAborted()
  const fields = readFields(json, input.bounds)

  const imageUrl = URL.createObjectURL(input.image)
  try {
    const dimensions = await decodeImage(imageUrl)
    signal.throwIfAborted()
    return {
      id: imageUrl,
      title: input.image.name,
      source: 'local',
      bounds: input.bounds,
      imageCrs: 'EPSG:3857',
      geometryCrs: 'EPSG:4326',
      classificationMode: 'mock',
      fields,
      observations: [{
        id: input.date,
        date: input.date,
        imageUrl,
        ...dimensions,
        results: mockResults(fields.features),
      }],
    }
  } catch (error) {
    URL.revokeObjectURL(imageUrl)
    throw error
  }
}
