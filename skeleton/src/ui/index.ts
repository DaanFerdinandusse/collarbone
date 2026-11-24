// The shell: workspace (chat, artifact dock, view switch), home page, chat parts and the agent-work
// visuals. Styles: import "@collarbone/skeleton/ui/styles.css" (tokens, shell, work) in the app layout,
// then the app's theme.css.
export { Workspace } from "./workspace"
export type { WorkspaceProps, WorkspaceSessions } from "./workspace"
export { Home } from "./home"
export type { WorkspaceSnapshot, WorkspaceSummary } from "./types"

export { AgentMark, CollarboneMark, Wordmark } from "./mark"
export { StreamReveal } from "./stream-reveal"
export { GhostCard, GhostInk, JumpPill, WritingChip } from "./work/work"
export type { GhostPhase } from "./work/work"

export { ChatColumn } from "./chat/chat-column"
export { Composer } from "./chat/composer"
export { ChatBanner, bannerFor } from "./chat/chat-banner"
export { AgentMessage, AttachmentTile, UserMessage, WorkingIndicator } from "./chat/messages"
export { ToolRow, StatusGlyph } from "./chat/tool-row"
export { TranscriptView } from "./chat/transcript-view"
export { groupTranscript, isLive, isWaiting, toolCallOf } from "./chat/transcript"
export type { AgentPart, Attachment, ToolCall, TranscriptItem } from "./chat/transcript"
export { blockLabel, describeTool, joinLabels, rejectionsOf } from "./chat/tool-labels"
export type { LabelContext, StepLine, StepStatus, ToolDescription } from "./chat/tool-labels"
export { postFile, useAttachments, MAX_ATTACHMENT_BYTES } from "./chat/attachments"
export type { UploadFile } from "./chat/attachments"

export { PdfView, pdfUrl } from "./dock/pdf-view"
export { SaveStatus, ViewSwitch } from "./dock/dock-parts"
export type { DocView } from "./dock/dock-parts"
export { clampDockWidth, DOCK_RAIL_WIDTH, OVERLAY_BREAKPOINT } from "./dock/dock-size"
export { relativeTime } from "./time"
