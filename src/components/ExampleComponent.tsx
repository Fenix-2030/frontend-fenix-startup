import { useState } from 'react'

export interface ExampleComponentProps {
  title: string
}

export function ExampleComponent({ title }: ExampleComponentProps) {
  const [count, setCount] = useState(0)

  return (
    <section
      className="rounded-lg border border-slate-300 bg-white p-4 text-center shadow-sm"
      aria-labelledby="example-title"
    >
      <h2 id="example-title" className="mb-2 text-xl font-semibold text-slate-900">
        {title}
      </h2>
      <p className="mb-4 text-slate-700" data-testid="counter">
        Contador: {count}
      </p>
      <button
        type="button"
        className="rounded bg-slate-800 px-4 py-2 text-white hover:bg-slate-700 focus:outline-2 focus:outline-slate-500"
        onClick={() => setCount((current) => current + 1)}
      >
        Incrementar
      </button>
    </section>
  )
}
