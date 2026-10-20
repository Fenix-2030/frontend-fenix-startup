import { ExampleComponent } from '../components/ExampleComponent'

export function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 p-8">
      <h1 className="text-4xl font-bold text-slate-900">Fénix</h1>
      <p className="max-w-prose text-center text-slate-600">
        Plataforma para conectar equipos, canchas y partidos amistosos.
      </p>
      <ExampleComponent title="Componente de ejemplo" />
    </main>
  )
}
