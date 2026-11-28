import { useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'

import { formatObservationDate } from './data'
import type { Dataset } from './data'
import { downloadRegistry, readDeclarations, verificationLabels } from './registry'
import type { Declaration, RegistryRow, VerificationStatus } from './registry'

export function VerificationStatusLabel({ status }: { status: VerificationStatus }) {
  return <span className="verification-status" data-status={status}>{verificationLabels[status]}</span>
}

type RegistryViewProps = {
  dataset: Dataset
  rows: RegistryRow[]
  season: string
  selectedFieldId: string | null
  onSelect: (id: string) => void
  onImport: (declarations: Declaration[]) => void
}

export function RegistryView({ dataset, rows, season, selectedFieldId, onSelect, onImport }: RegistryViewProps) {
  const [filter, setFilter] = useState<VerificationStatus | 'all'>('all')
  const [importFeedback, setImportFeedback] = useState<{ error: boolean; text: string } | null>(null)
  const [reading, setReading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const counts = { match: 0, mismatch: 0, insufficient_data: 0 }
  for (const row of rows) counts[row.status]++
  const shownRows = filter === 'all' ? rows : rows.filter((row) => row.status === filter)
  const referenceDate = rows[0]?.predictionDate

  async function importFile(file: File) {
    setReading(true)
    setImportFeedback(null)
    try {
      const declarations = await readDeclarations(file, dataset)
      onImport(declarations)
      setImportFeedback({ error: false, text: `Записей о посеве загружено: ${declarations.length}.` })
    } catch (error) {
      setImportFeedback({
        error: true,
        text: error instanceof Error ? error.message : 'Не удалось загрузить CSV.',
      })
    } finally {
      setReading(false)
    }
  }

  return (
    <section className="registry" aria-labelledby="registry-heading">
      <header className="registry-header">
        <div>
          <h2 id="registry-heading">Реестр полей</h2>
          <p className="registry-meta">
            Сезон {season}
            {referenceDate && (
              <> · Снимок для сверки от <time dateTime={referenceDate}>{formatObservationDate(referenceDate)}</time></>
            )}
          </p>
        </div>
        <button
          type="button"
          className="action-button"
          disabled={reading}
          onClick={() => fileInput.current?.click()}
          aria-describedby="registry-import-hint"
        >
          <Upload aria-hidden="true" />
          {reading ? 'Читаем CSV…' : 'Загрузить декларации'}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void importFile(file)
          }}
        />
      </header>
      <p id="registry-import-hint" className="registry-hint">
        CSV в UTF-8 с колонками <code>field_id, season, declared_crop</code>. Файл заменяет декларации. Отметки и комментарии по изменившимся записям сбрасываются.
      </p>
      {importFeedback && (
        <p className="registry-feedback" role={importFeedback.error ? 'alert' : 'status'}>
          {importFeedback.text}
        </p>
      )}

      <div className="registry-controls">
        <label className="registry-filter">
          Статус сверки
          <select id="registry-filter" value={filter} onChange={(event) => setFilter(event.currentTarget.value as typeof filter)}>
            <option value="all">Все поля ({rows.length})</option>
            <option value="mismatch">{verificationLabels.mismatch} ({counts.mismatch})</option>
            <option value="insufficient_data">{verificationLabels.insufficient_data} ({counts.insufficient_data})</option>
            <option value="match">{verificationLabels.match} ({counts.match})</option>
          </select>
        </label>
        <div className="registry-report">
          <span>Выгрузка всех полей сезона</span>
          <button type="button" className="action-button" onClick={() => downloadRegistry(rows, season, 'csv')} aria-label="Скачать CSV">
            <Download aria-hidden="true" /> CSV
          </button>
          <button type="button" className="action-button" onClick={() => downloadRegistry(rows, season, 'geojson')} aria-label="Скачать GeoJSON">
            <Download aria-hidden="true" /> GeoJSON
          </button>
        </div>
      </div>

      {shownRows.length ? (
        <div className="registry-table-scroll" role="region" aria-label="Результаты сверки полей" tabIndex={0}>
          <table className="registry-table">
            <thead>
              <tr>
                <th scope="col">Поле</th>
                <th scope="col">Заявлено</th>
                <th scope="col">Демо-культура</th>
                <th scope="col">Статус сверки</th>
                <th scope="col">Ручная проверка</th>
              </tr>
            </thead>
            <tbody>
              {shownRows.map((row) => (
                <tr key={row.field.id} data-selected={row.field.id === selectedFieldId}>
                  <th scope="row">
                    <button
                      type="button"
                      className="registry-field-button"
                      aria-pressed={row.field.id === selectedFieldId}
                      onClick={() => onSelect(row.field.id)}
                    >
                      <span className="registry-field-id" translate="no">{row.field.id}</span>
                      <span>{row.field.properties.name}</span>
                    </button>
                  </th>
                  <td>{row.declaredCrop ?? '—'}</td>
                  <td>{row.predictedCrop ?? '—'}</td>
                  <td><VerificationStatusLabel status={row.status} /></td>
                  <td>{row.review.checked ? 'Проверено' : 'Ожидает'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="registry-empty" role="status">Полей с таким статусом нет. Выберите другой статус.</p>
      )}
    </section>
  )
}
