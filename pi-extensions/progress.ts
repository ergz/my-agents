import { complete, type Message } from "@earendil-works/pi-ai";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import {
	BorderedLoader,
	convertToLlm,
	serializeConversation,
	type ExtensionAPI,
	type SessionEntry,
} from "@earendil-works/pi-coding-agent";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";

const PROGRESS_MARKER = "<!-- progress:start -->";

const SYSTEM_PROMPT = `You summarize coding-session progress for a project TODO.md file.

Return concise markdown bullet points only. Do not include a title, timestamp, session id, or preamble.
Focus on concrete progress made, decisions made, files changed, current known issues, and immediate next steps.
Prefer 5-10 bullets. Be specific enough that another coding agent can resume the work.`;

function entryToMessage(entry: SessionEntry): AgentMessage | undefined {
	if (entry.type === "message") {
		return entry.message;
	}

	if (entry.type === "compaction") {
		return {
			role: "compactionSummary",
			summary: entry.summary,
			tokensBefore: entry.tokensBefore,
			timestamp: new Date(entry.timestamp).getTime(),
		};
	}

	return undefined;
}

function getSessionMessages(branch: SessionEntry[]): AgentMessage[] {
	return branch.map(entryToMessage).filter((message) => message !== undefined);
}

function formatLocalTimestamp(date = new Date()): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	const hour = String(date.getHours()).padStart(2, "0");
	const minute = String(date.getMinutes()).padStart(2, "0");

	return `${year}-${month}-${day} ${hour}:${minute} local`;
}

function buildUserPrompt(conversationText: string, userNote: string): string {
	const parts = ["## Conversation History", "", conversationText];

	if (userNote) {
		parts.push("", "## User Note", "", userNote);
	}

	return parts.join("\n");
}

function buildProgressEntry(options: {
	summary: string;
	sessionFile: string | undefined;
	leafId: string | undefined;
	userNote: string;
}): string {
	const sessionLabel = options.sessionFile ? basename(options.sessionFile) : "ephemeral";
	const lines = [
		`### ${formatLocalTimestamp()} - Session progress update`,
		"",
		`- Pi session: ${sessionLabel}`,
	];

	if (options.sessionFile) {
		lines.push(`- Session file: ${options.sessionFile}`);
	}

	if (options.leafId) {
		lines.push(`- Leaf id: ${options.leafId}`);
	}

	if (options.userNote) {
		lines.push(`- User note: ${options.userNote}`);
	}

	lines.push("", options.summary.trim());

	return lines.join("\n").trimEnd() + "\n";
}

function insertProgressEntry(todoText: string, entry: string): string {
	const markerIndex = todoText.indexOf(PROGRESS_MARKER);

	if (markerIndex >= 0) {
		const insertAt = markerIndex + PROGRESS_MARKER.length;
		const before = todoText.slice(0, insertAt).trimEnd();
		const after = todoText.slice(insertAt).replace(/^\n+/, "");

		return `${before}\n\n${entry}\n${after}`;
	}

	const progressMatch = /^## Progress\s*$/m.exec(todoText);

	if (!progressMatch || progressMatch.index === undefined) {
		return `${todoText.trimEnd()}\n\n## Progress\n\n${PROGRESS_MARKER}\n\n${entry}\n`;
	}

	const progressHeadingEnd = progressMatch.index + progressMatch[0].length;
	const before = todoText.slice(0, progressHeadingEnd).trimEnd();
	const after = todoText.slice(progressHeadingEnd).replace(/^\n+/, "");

	return `${before}\n\n${PROGRESS_MARKER}\n\n${entry}\n${after}`;
}

export default function progressExtension(pi: ExtensionAPI) {
	pi.registerCommand("progress", {
		description: "Summarize current session progress and prepend it to TODO.md",
		handler: async (args, ctx) => {
			const userNote = args.trim();
			const todoPath = resolve(ctx.cwd, "TODO.md");

			if (!ctx.model) {
				ctx.ui.notify("No model selected", "error");
				return;
			}

			const messages = getSessionMessages(ctx.sessionManager.getBranch());
			if (messages.length === 0) {
				ctx.ui.notify("No session messages found", "warning");
				return;
			}

			let todoText: string;
			try {
				todoText = await readFile(todoPath, "utf8");
			} catch {
				todoText = `# TODO\n\n## Checklist\n\n## Progress\n\n${PROGRESS_MARKER}\n`;
			}

			const llmMessages = convertToLlm(messages);
			const conversationText = serializeConversation(llmMessages);
			const sessionFile = ctx.sessionManager.getSessionFile();
			const leafId = ctx.sessionManager.getLeafId();

			const summary = await ctx.ui.custom<string | null>((tui, theme, _kb, done) => {
				const loader = new BorderedLoader(tui, theme, "Summarizing progress for TODO.md...");
				loader.onAbort = () => done(null);

				const run = async () => {
					const auth = await ctx.modelRegistry.getApiKeyAndHeaders(ctx.model!);
					if (!auth.ok || !auth.apiKey) {
						throw new Error(auth.ok ? `No API key for ${ctx.model!.provider}` : auth.error);
					}

					const userMessage: Message = {
						role: "user",
						content: [
							{
								type: "text",
								text: buildUserPrompt(conversationText, userNote),
							},
						],
						timestamp: Date.now(),
					};

					const response = await complete(
						ctx.model!,
						{ systemPrompt: SYSTEM_PROMPT, messages: [userMessage] },
						{ apiKey: auth.apiKey, headers: auth.headers, signal: loader.signal },
					);

					if (response.stopReason === "aborted") {
						return null;
					}

					return response.content
						.filter((content): content is { type: "text"; text: string } => content.type === "text")
						.map((content) => content.text)
						.join("\n")
						.trim();
				};

				run().then(done).catch((error) => {
					console.error("progress summary failed:", error);
					done(null);
				});

				return loader;
			});

			if (!summary) {
				ctx.ui.notify("Progress update cancelled or failed", "warning");
				return;
			}

			const entry = buildProgressEntry({ summary, sessionFile, leafId, userNote });
			const updatedTodoText = insertProgressEntry(todoText, entry);

			await mkdir(dirname(todoPath), { recursive: true });
			await writeFile(todoPath, updatedTodoText, "utf8");

			ctx.ui.notify(`Progress written to ${todoPath}`, "info");
		},
	});
}
