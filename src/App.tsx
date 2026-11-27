import { useEffect, useState } from 'react'

import { MapView } from './MapView'
import { loadDemoDataset } from './data'
import type { Dataset } from './data'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; dataset: Dataset }
  | { status: 'error' }

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'long',
  timeZone: 'UTC',
})

export function App() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    loadDemoDataset(controller.signal)
      .then((dataset) => setState({ status: 'ready', dataset }))
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'error' })
        }
      })

    return () => controller.abort()
  }, [])

  return (
    <>
      <header className="topbar">
        <div className="topbar-content">
          <span className="wordmark">GeoScanner</span>
          <span className="mode-label">Демо-классификация</span>
        </div>
      </header>
      <main className="workspace">
        {state.status === 'loading' && <p role="status">Открываем демо-набор…</p>}
        {state.status === 'error' && (
          <p className="error" role="alert">
            Не удалось открыть демо-набор. Обновите страницу.
          </p>
        )}
        {state.status === 'ready' && <DatasetOverview dataset={state.dataset} />}
      </main>
    </>
  )
}

function DatasetOverview({ dataset }: { dataset: Dataset }) {
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null)
  const observation = dataset.observations[0]
  const date = dateFormat.format(new Date(observation.date))

  return (
    <>
      <h1>{dataset.title}</h1>
      <p className="source">Sentinel‑2 · {dataset.fields.features.length} полей</p>

      <div className="workspace-grid">
        <figure className="panel scene">
          <figcaption className="panel-header scene-header">
            <h2>Карта полей</h2>
            <time dateTime={observation.date}>{date}</time>
          </figcaption>
          <MapView
            bounds={dataset.bounds}
            fields={dataset.fields}
            imageUrl={observation.imageUrl}
            selectedFieldId={selectedFieldId}
            onFieldSelect={setSelectedFieldId}
          />
          <a className="attribution" href={dataset.licenseUrl}>{dataset.attribution}</a>
        </figure>

        <aside className="sidebar" aria-label="Набор наблюдений">
          <section className="panel">
            <h2 className="panel-header">Даты съёмки</h2>
            <ul className="rows">
              {dataset.observations.map((item) => (
                <li key={item.id}>
                  <time dateTime={item.date}>{dateFormat.format(new Date(item.date))}</time>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <h2 className="panel-header">Поля</h2>
            <ul className="rows field-rows">
              {dataset.fields.features.map((field) => (
                <li key={field.id}>
                  <button
                    className="field-button"
                    type="button"
                    aria-pressed={selectedFieldId === field.id}
                    onClick={() => setSelectedFieldId(field.id)}
                  >
                    {field.properties.name}
                    <span className="field-id">{field.id}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  )
}
