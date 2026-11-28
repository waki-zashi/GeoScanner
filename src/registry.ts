import Papa from 'papaparse'

import type { Dataset } from './data'
import { fieldCategory } from './fieldStyles'

type Field = Dataset['fields']['features'][number]
type CropCode = NonNullable<Dataset['observations'][number]['results'][string]['cropCode']>

export type Declaration = { fieldId: string; season: string; crop: string }
export type FieldReview = { checked: boolean; comment: string }

export const emptyReview: FieldReview = { checked: false, comment: '' }

export const verificationLabels = {
  match: 'Совпадает',
  mismatch: 'Возможное расхождение',
  insufficient_data: 'Недостаточно данных',
} as const

export type VerificationStatus = keyof typeof verificationLabels

export type RegistryRow = {
  field: Field
  season: string
  declaredCrop: string | null
  predictedCrop: string | null
  predictionDate: string | null
  status: VerificationStatus
  reason: string
  review: FieldReview
}

const demoDeclarations: Declaration[] = [
  { fieldId: 'F-01', season: '2024', crop: 'Пшеница' },
  { fieldId: 'F-02', season: '2024', crop: 'Пшеница' },
  { fieldId: 'F-03', season: '2024', crop: 'Подсолнечник' },
  { fieldId: 'F-04', season: '2024', crop: 'Кукуруза' },
]

const cropAliases = new Map<string, CropCode>([
  ['wheat', 'wheat'], ['пшеница', 'wheat'],
  ['corn', 'corn'], ['кукуруза', 'corn'],
  ['sunflower', 'sunflower'], ['подсолнечник', 'sunflower'],
])
const declarationColumns = ['field_id', 'season', 'declared_crop']
const maxCsvBytes = 1024 * 1024

export function declarationCropKey(crop: string) {
  const name = crop.normalize('NFC').toLowerCase()
  return cropAliases.get(name) ?? name
}

export function initialDeclarations(dataset: Dataset): Declaration[] {
  return dataset.source === 'demo' ? demoDeclarations : []
}

export function registryKey(fieldId: string, season: string) {
  return JSON.stringify([fieldId, season])
}

export async function readDeclarations(file: File, dataset: Dataset): Promise<Declaration[]> {
  if (!/\.csv$/i.test(file.name)) throw new Error('Выберите файл .csv.')
  if (file.size > maxCsvBytes) throw new Error('Размер CSV должен быть не больше 1 МиБ.')

  let csv: string
  try {
    csv = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw new Error('Не удалось прочитать файл. Сохраните его в кодировке UTF-8.')
  }

  const [firstLine] = csv.trimStart().split(/\r\n|\n|\r/, 1)
  const parsed = Papa.parse<string[]>(csv, {
    delimiter: firstLine.includes(';') ? ';' : ',',
    skipEmptyLines: 'greedy',
  })
  if (parsed.errors.length) throw new Error('Проверьте разделители и кавычки в CSV.')

  const [header, ...records] = parsed.data
  const columns = header?.map((cell) => cell.trim().toLowerCase()) ?? []
  if (columns.length !== declarationColumns.length ||
      declarationColumns.some((column) => !columns.includes(column))) {
    throw new Error('В заголовке CSV должны быть field_id, season и declared_crop.')
  }
  if (!records.length) throw new Error('Добавьте в CSV хотя бы одну запись о посеве.')

  const fieldColumn = columns.indexOf('field_id')
  const seasonColumn = columns.indexOf('season')
  const cropColumn = columns.indexOf('declared_crop')
  const knownFields = new Set(dataset.fields.features.map((field) => field.id))
  const knownSeasons = new Set(dataset.observations.map((item) => item.date.slice(0, 4)))
  const seen = new Set<string>()

  return records.map((cells, index) => {
    const record = `Запись ${index + 1}`
    if (cells.length !== columns.length) throw new Error(`${record}: ожидаются три значения.`)
    const fieldId = cells[fieldColumn].trim()
    const season = cells[seasonColumn].trim()
    const crop = cells[cropColumn].trim()
    if (!knownFields.has(fieldId)) {
      throw new Error(`${record}: поля «${fieldId || 'без ID'}» нет в открытом наборе.`)
    }
    if (!knownSeasons.has(season)) {
      throw new Error(`${record}: в наборе нет снимков за сезон «${season || 'без года'}».`)
    }
    if (!crop || crop.length > 120) {
      throw new Error(`${record}: укажите культуру, до 120 символов.`)
    }
    const key = registryKey(fieldId, season)
    if (seen.has(key)) throw new Error(`${record}: у поля «${fieldId}» уже есть запись за ${season}.`)
    seen.add(key)
    return { fieldId, season, crop }
  })
}

export function getRegistryRows(
  dataset: Dataset,
  season: string,
  declarations: Declaration[],
  reviews: Map<string, FieldReview>,
) {
  const latest = dataset.observations.reduce((latestIndex, observation, index) => {
    if (!observation.date.startsWith(season + '-')) return latestIndex
    if (latestIndex === -1 || observation.date > dataset.observations[latestIndex].date) return index
    return latestIndex
  }, -1)

  const cropByField = new Map(declarations
    .filter((declaration) => declaration.season === season)
    .map(({ fieldId, crop }) => [fieldId, crop]))
  const referenceObservation = dataset.observations[latest]
  const rows: RegistryRow[] = dataset.fields.features.map((field) => {
    const declaredCrop = cropByField.get(field.id) ?? null
    const declaredCode = declaredCrop ? cropAliases.get(declarationCropKey(declaredCrop)) : undefined
    const result = referenceObservation?.results[field.id]
    const row = {
      field,
      season,
      declaredCrop,
      predictedCrop: result?.cropCode ? fieldCategory(result).label : null,
      predictionDate: referenceObservation?.date ?? null,
      review: reviews.get(registryKey(field.id, season)) ?? emptyReview,
    }
    if (!declaredCrop) {
      return { ...row, status: 'insufficient_data', reason: 'За этот сезон нет декларации по полю.' }
    }
    if (!declaredCode) {
      return { ...row, status: 'insufficient_data', reason: 'Заявленная культура отсутствует в демо-классификаторе.' }
    }
    if (!result?.cropCode) {
      return { ...row, status: 'insufficient_data', reason: 'На последнем снимке сезона нет метки культуры.' }
    }
    return declaredCode === result.cropCode
      ? { ...row, status: 'match', reason: 'Заявленная и демонстрационная культуры совпадают.' }
      : { ...row, status: 'mismatch', reason: 'Заявленная культура отличается от демонстрационной метки.' }
  })
  return { rows, referenceObservation, referenceIndex: latest }
}

function reportProperties(row: RegistryRow) {
  return {
    field_id: row.field.id,
    field_name: row.field.properties.name,
    season: row.season,
    declared_crop: row.declaredCrop,
    predicted_crop: row.predictedCrop,
    prediction_date: row.predictionDate,
    status: row.status,
    status_label: verificationLabels[row.status],
    reason: row.reason,
    reviewed: row.review.checked,
    comment: row.review.comment,
    classification_mode: 'mock',
  }
}

export function makeRegistryReport(rows: RegistryRow[], format: 'csv' | 'geojson') {
  if (format === 'csv') {
    const data = Papa.unparse(rows.map(reportProperties), {
      escapeFormulae: /^[\s]*[=+\-@]|^[\t\r\n]/,
    })
    return { data: '\uFEFF' + data, mime: 'text/csv;charset=utf-8' }
  }
  const features = rows.map((row) => ({
    ...row.field,
    properties: reportProperties(row),
  }))
  return {
    data: JSON.stringify({ type: 'FeatureCollection', features }, null, 2),
    mime: 'application/geo+json',
  }
}

export function downloadRegistry(rows: RegistryRow[], season: string, format: 'csv' | 'geojson') {
  const { data, mime } = makeRegistryReport(rows, format)
  const url = URL.createObjectURL(new Blob([data], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = `geoscanner-registry-${season}.${format}`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
