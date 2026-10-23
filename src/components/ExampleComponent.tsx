import { useState } from 'react'

export interface ExampleComponentProps {
  title: string
}

export function ExampleComponent({ title }: ExampleComponentProps) {
  const [count, setCount] = useState(0)

  return (
    <section
      className="rounded-cancha bg-superficie p-4 text-center shadow-pintada"
      aria-labelledby="example-title"
    >
      <h2 id="example-title" className="mb-2 text-t3 titulo text-asfalto">
        {title}
      </h2>
      <p className="mb-4 text-asfalto" data-testid="counter">
        Contador: {count}
      </p>
      <button
        type="button"
        className="min-h-11 rounded-cancha bg-asfalto px-4 font-bold text-white"
        onClick={() => setCount((current) => current + 1)}
      >
        Incrementar
      </button>
    </section>
  )
}
