import type { Dataset } from './data'

type FieldResult = Dataset['observations'][number]['results'][string]

const fieldCategories = {
  wheat: { label: 'Пшеница', color: '#fbbf24', dashed: false },
  corn: { label: 'Кукуруза', color: '#4ade80', dashed: false },
  sunflower: { label: 'Подсолнечник', color: '#f472b6', dashed: false },
  review: { label: 'Требует проверки', color: '#cbd5e1', dashed: true },
}

export function fieldCategory(result: FieldResult | undefined) {
  return fieldCategories[result?.cropCode ?? 'review']
}

export function getFieldStyle(result: FieldResult | undefined, selected: boolean) {
  const category = fieldCategory(result)
  return {
    color: selected ? '#fff' : category.color,
    weight: selected ? 3 : 2,
    fillColor: category.color,
    fillOpacity: selected ? 0.32 : 0.15,
    dashArray: category.dashed ? '6 4' : '',
  }
}
