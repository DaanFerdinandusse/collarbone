import app from "../collarbone.config"

// Placeholder until the skeleton shell lands (ui/ and client/ are built by later engineers).
export default function HomePage() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">{app.name}</h1>
      <p className="mt-2">Collarbone app scaffold. {app.registry.customTypes.length} custom blocks registered.</p>
    </main>
  )
}
