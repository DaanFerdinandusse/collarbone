// Runs once per server process before it handles requests: installs the app and the model registry
// for the durable agent's steps, registers the mock scripts (AGENT_MODEL=mock:<name>), and starts
// the Workflow world. Starting it re-enqueues the runs a restart interrupted (the local world's
// queue lives in memory); without it a turn that was running when the server stopped never resumes.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const [{ installCollarbone }, { default: app }, { getWorld }] = await Promise.all([
    import("@collarbone/skeleton/agent"),
    import("./collarbone.config"),
    import("workflow/runtime"),
    import("./mock/smoke"),
    import("./mock/travel-demo"),
  ])
  installCollarbone(app)
  const world = await getWorld()
  await world.start?.()
}
