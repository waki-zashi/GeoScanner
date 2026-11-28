import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'

import type { Dataset } from './data'
import { checkImportForm, ImportError, prepareLocalDataset } from './importData'
import type { ImportErrors, ImportField, ImportFormValues } from './importData'

type ImportDialogProps = {
  onClose: () => void
  onImport: (dataset: Dataset) => void
}

const initialValues: ImportFormValues = {
  image: null, geojson: null, date: '', west: '', south: '', east: '', north: '',
}

const fieldOrder: ImportField[] = ['image', 'geojson', 'date', 'west', 'south', 'east', 'north']

function ImportFieldError({ field, message }: { field: ImportField; message?: string }) {
  return message ? <p id={`import-${field}-error`} className="import-error">{message}</p> : null
}

function FileField({
  field, label, hint, accept, file, error, onChange,
}: {
  field: 'image' | 'geojson'
  label: string
  hint: string
  accept: string
  file: File | null
  error?: string
  onChange: (file: File | null) => void
}) {
  const id = `import-${field}`
  return (
    <div className="import-field">
      <label id={`${id}-label`} htmlFor={id} className="import-label">{label}</label>
      <p id={`${id}-hint`} className="import-hint">{hint}</p>
      <input
        id={id}
        name={field}
        type="file"
        accept={accept}
        className="visually-hidden import-file-input"
        aria-labelledby={`${id}-label`}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint ${id}-name${error ? ` ${id}-error` : ''}`}
        onChange={(event) => onChange(event.currentTarget.files?.[0] ?? null)}
      />
      <div className="import-file-row">
        <label htmlFor={id} className="action-button file-action" aria-hidden="true">
          {file ? 'Заменить' : 'Выбрать файл'}
        </label>
        <span id={`${id}-name`} className="import-filename" aria-live="polite">
          {file?.name ?? 'Файл не выбран'}
        </span>
      </div>
      <ImportFieldError field={field} message={error} />
    </div>
  )
}

function BoundsGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="import-corner">
      <legend>{label}</legend>
      <div className="import-coordinate-grid">{children}</div>
    </fieldset>
  )
}

export function ImportDialog({ onClose, onImport }: ImportDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [values, setValues] = useState(initialValues)
  const [errors, setErrors] = useState<ImportErrors>({})
  const [working, setWorking] = useState(false)
  const [formError, setFormError] = useState('')

  const hasDraft = Object.values(values).some(Boolean)

  useEffect(() => {
    if (!hasDraft) return
    function protectDraft(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', protectDraft)
    return () => window.removeEventListener('beforeunload', protectDraft)
  }, [hasDraft])

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    form.current?.querySelector<HTMLInputElement>('#import-image')?.focus()

    return () => {
      pending.current?.abort()
      element.close()
    }
  }, [])

  function update<Field extends ImportField>(field: Field, value: ImportFormValues[Field]) {
    setValues((previous) => ({ ...previous, [field]: value }))
    setErrors((previous) => ({ ...previous, [field]: undefined }))
    setFormError('')
  }

  function showErrors(next: ImportErrors) {
    setErrors(next)
    const first = fieldOrder.find((field) => next[field])
    if (!first) return
    requestAnimationFrame(() => {
      const input = form.current?.elements.namedItem(first)
      if (input instanceof HTMLElement) {
        input.focus({ preventScroll: true })
        input.closest('.import-field')?.scrollIntoView({ block: 'nearest' })
      }
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const check = checkImportForm(values)
    if (!check.input) {
      showErrors(check.errors)
      return
    }

    const controller = new AbortController()
    pending.current = controller
    setErrors({})
    setFormError('')
    setWorking(true)

    try {
      const dataset = await prepareLocalDataset(check.input, controller.signal)
      if (controller.signal.aborted) {
        URL.revokeObjectURL(dataset.observations[0].imageUrl)
        return
      }
      onImport(dataset)
    } catch (error) {
      if (controller.signal.aborted) return
      setWorking(false)
      if (error instanceof ImportError) showErrors({ [error.field]: error.message })
      else setFormError('Не удалось прочитать файлы. Попробуйте открыть их снова.')
    } finally {
      pending.current = null
    }
  }

  function close() {
    pending.current?.abort()
    dialog.current?.close()
    onClose()
  }

  function coordinate(field: 'west' | 'south' | 'east' | 'north', label: string) {
    return (
      <div className="import-field">
        <label className="import-label" htmlFor={`import-${field}`}>{label}</label>
        <input
          id={`import-${field}`}
          name={field}
          type="text"
          inputMode="decimal"
          spellCheck={false}
          value={values[field]}
          aria-invalid={Boolean(errors[field])}
          aria-describedby={errors[field] ? `import-${field}-error` : undefined}
          onChange={(event) => update(field, event.currentTarget.value)}
        />
        <ImportFieldError field={field} message={errors[field]} />
      </div>
    )
  }

  return (
    <dialog
      ref={dialog}
      className="import-dialog"
      aria-labelledby="import-heading"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <header className="import-header">
        <h2 id="import-heading">Загрузить данные</h2>
        <button className="field-close" type="button" aria-label="Закрыть форму" onClick={close}>×</button>
      </header>
      <form ref={form} noValidate autoComplete="off" onSubmit={handleSubmit}>
        <p className="import-note">Файлы открываются в этой вкладке и сбрасываются при перезагрузке.</p>
        <fieldset className="import-fields" disabled={working}>
          <FileField
            field="image"
            label="Снимок"
            hint="JPG или PNG до 10 МиБ и 4096 × 4096 px. Прямоугольный снимок в EPSG:3857, север сверху."
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            file={values.image}
            error={errors.image}
            onChange={(file) => update('image', file)}
          />
          <FileField
            field="geojson"
            label="Контуры полей"
            hint="GeoJSON до 1 МиБ и 200 полей. Polygon или MultiPolygon в WGS84, долгота перед широтой."
            accept=".geojson,.json,application/geo+json,application/json"
            file={values.geojson}
            error={errors.geojson}
            onChange={(file) => update('geojson', file)}
          />
          <div className="import-field">
            <label className="import-label" htmlFor="import-date">Дата съёмки</label>
            <input
              id="import-date"
              name="date"
              type="date"
              value={values.date}
              aria-invalid={Boolean(errors.date)}
              aria-describedby={errors.date ? 'import-date-error' : undefined}
              onChange={(event) => update('date', event.currentTarget.value)}
            />
            <ImportFieldError field="date" message={errors.date} />
          </div>
          <div className="import-bounds">
            <h3>Границы снимка</h3>
            <p className="import-hint">Координаты WGS84 в градусах. Для демо под Зерноградом углы 40.37 / 46.83 и 40.44 / 46.875.</p>
            <BoundsGroup label="Юго-западный угол">
              {coordinate('west', 'Долгота')}
              {coordinate('south', 'Широта')}
            </BoundsGroup>
            <BoundsGroup label="Северо-восточный угол">
              {coordinate('east', 'Долгота')}
              {coordinate('north', 'Широта')}
            </BoundsGroup>
          </div>
        </fieldset>
        <span className="visually-hidden" role="status">
          {Object.values(errors).filter(Boolean).join(' ')}
        </span>
        {formError && <p className="import-error" role="alert">{formError}</p>}
        <div className="import-actions">
          <button type="button" className="action-button" onClick={close}>Отмена</button>
          <button type="submit" className="action-button primary-action" disabled={working}>
            {working ? 'Читаем файлы…' : 'Показать результат'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
