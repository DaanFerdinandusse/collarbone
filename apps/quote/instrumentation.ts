// Runs once per server process: installs the app and the model registry for the durable agent's steps,
// registers the scripted demo (AGENT_MODEL=mock:quote-demo) and starts the Workflow world, which resumes
// the runs a restart interrupted.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const [{ installCollarbone }, { default: app }, { getWorld }] = await Promise.all([
    import("@collarbone/skeleton/agent"),
    import("./collarbone.config"),
    import("workflow/runtime"),
    import("./mock/quote-demo"),
  ])
  installCollarbone(app)
  const world = await getWorld()
  await world.start?.()
}
