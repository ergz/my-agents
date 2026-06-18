import type { AutocompleteItem } from "@earendil-works/pi-tui";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type RecapMode = "standard" | "quick" | "full" | "health";

const RECAP_MODES: Array<{
	mode: RecapMode;
	description: string;
	aliases: string[];
}> = [
	{
		mode: "standard",
		description: "Balanced repo/session recap with next steps",
		aliases: ["default", "normal"],
	},
	{
		mode: "quick",
		description: "Fast, high-signal recap",
		aliases: ["q", "short"],
	},
	{
		mode: "full",
		description: "Deeper recap, including docs/todos/recent files and optional health checks",
		aliases: ["deep", "complete"],
	},
	{
		mode: "health",
		description: "Focus on validation/readiness checks without assuming language or stack",
		aliases: ["check", "checks", "status"],
	},
];

function normalizeMode(rawMode: string | undefined): RecapMode | undefined {
	if (!rawMode) return "standard";

	const value = rawMode.trim().toLowerCase();
	if (!value) return "standard";

	for (const option of RECAP_MODES) {
		if (option.mode === value || option.aliases.includes(value)) {
			return option.mode;
		}
	}

	return undefined;
}

function parseArguments(args: string): {
	mode: RecapMode;
	focus: string;
	showHelp: boolean;
} {
	const trimmed = args.trim();
	if (!trimmed) {
		return { mode: "standard", focus: "", showHelp: false };
	}

	if (["help", "--help", "-h", "?"].includes(trimmed.toLowerCase())) {
		return { mode: "standard", focus: "", showHelp: true };
	}

	const [firstToken = "", ...rest] = trimmed.split(/\s+/);
	const mode = normalizeMode(firstToken);

	if (mode) {
		return {
			mode,
			focus: rest.join(" ").trim(),
			showHelp: false,
		};
	}

	// If the first token is not a known mode, treat the entire input as a focus.
	// This keeps `/recap python`, `/recap R`, or `/recap auth refactor` useful
	// without assuming a language/toolchain or forcing a mode argument.
	return {
		mode: "standard",
		focus: trimmed,
		showHelp: false,
	};
}

function buildHelpText(): string {
	const modeLines = RECAP_MODES.map(
		(option) =>
			`/recap ${option.mode.padEnd(8)} ${option.description}`,
	).join("\n");

	return [
		"Usage:",
		"/recap [mode] [optional focus]",
		"",
		"Modes:",
		modeLines,
		"",
		"Examples:",
		"/recap",
		"/recap quick",
		"/recap auth refactor",
		"/recap full Python/R scripts",
		"/recap health",
	].join("\n");
}

function modeInstructions(mode: RecapMode): string {
	switch (mode) {
		case "quick":
			return [
				"Keep this fast and high-signal.",
				"Inspect only the essentials: git branch/status, recent commits, concise diff/file summary, and obvious open todos or recent session context.",
				"Do not run lint/typecheck/test/build commands in quick mode.",
			].join("\n");
		case "full":
			return [
				"Do a deeper recap.",
				"Inspect project instructions, README/TODO-style docs when present, Pi todo/session state when available, recent modified files, git diffs, and recent commits.",
				"Identify the project ecosystem(s) from files/config before suggesting commands. This may be Python, R, JavaScript/TypeScript, or something else.",
				"If health checks look useful, propose them first unless they are clearly lightweight/read-only project scripts.",
			].join("\n");
		case "health":
			return [
				"Focus on health/readiness checks.",
				"First infer the project ecosystem(s) from config files and scripts; do not assume a language or toolchain.",
				"Prefer existing project-defined commands/scripts over invented commands.",
				"Run only non-mutating checks that are clearly appropriate and reasonably scoped. Avoid installs, migrations, deployments, distribution/package builds, or commands likely to modify files.",
				"If there is no clear safe check, list candidate checks and ask before running them.",
			].join("\n");
		case "standard":
		default:
			return [
				"Provide a balanced recap of repo and session state.",
				"Inspect git branch/status, recent commits, staged/unstaged diffs, open todos/session notes when available, recently modified files, and relevant project guidance.",
				"Do not run lint/typecheck/test/build commands unless there is a clear reason; recommend them as next steps instead.",
			].join("\n");
	}
}

function buildRecapPrompt(mode: RecapMode, focus: string): string {
	const focusSection = focus
		? [`User focus: ${focus}`, "", "Prioritize that focus while still checking overall state.", ""].join("\n")
		: "";

	return [
		"Get me caught up on where we left off in this project/session.",
		"",
		focusSection + `Recap mode: ${mode}`,
		"",
		modeInstructions(mode),
		"",
		"General rules:",
		"- Do not modify files.",
		"- Use read-only inspection commands/tools unless I explicitly approve otherwise.",
		"- Do not assume the codebase language or framework. Infer it from files such as package.json, pyproject.toml, requirements files, setup files, DESCRIPTION, renv files, Rproj files, Makefile, justfile, README, or other project config.",
		"- Exclude noisy dependency/build/cache folders when looking for recent files, such as .git, node_modules, vendor, .venv, venv, renv/library, __pycache__, .pytest_cache, .mypy_cache, dist, build, target, coverage, and similar generated directories.",
		"- If Pi todos or .pi task/session notes exist, inspect them or use available todo tooling.",
		"- Use the current conversation/session context too; don't rely only on filesystem state.",
		"",
		"Suggested inspection checklist:",
		"1. Current working directory and git branch/status, including staged vs unstaged changes.",
		"2. Recent commits and any obvious branch/remote context.",
		"3. Diff summary and important changed files.",
		"4. Open todo/task/session state, including .pi/todos if present.",
		"5. Recently modified relevant files.",
		"6. Project guidance/docs that affect how work should continue.",
		"7. What appears to be in progress, unfinished, risky, or blocked.",
		"",
		"Return a concise markdown recap with these sections:",
		"- Current state",
		"- What seems in progress",
		"- Important files/changes",
		"- Open questions or blockers",
		"- Recommended next actions",
	].join("\n");
}

function getArgumentCompletions(prefix: string): AutocompleteItem[] | null {
	const normalizedPrefix = prefix.trimStart().toLowerCase();
	const modePrefix = normalizedPrefix.split(/\s+/, 1)[0] ?? "";

	const items = RECAP_MODES.flatMap((option) => [option.mode, ...option.aliases])
		.filter((value) => value.startsWith(modePrefix))
		.map((value) => ({ value, label: value }));

	return items.length > 0 ? items : null;
}

export default function recapExtension(pi: ExtensionAPI) {
	pi.registerCommand("recap", {
		description: "Get caught up on the current repo/session state",
		getArgumentCompletions,
		handler: async (args, ctx) => {
			const parsed = parseArguments(args);

			if (parsed.showHelp) {
				ctx.ui.notify(buildHelpText(), "info");
				return;
			}

			if (!ctx.isIdle()) {
				ctx.ui.notify("Agent is busy. Run /recap again after it finishes.", "warning");
				return;
			}

			ctx.ui.notify(`Starting ${parsed.mode} recap...`, "info");
			pi.sendUserMessage(buildRecapPrompt(parsed.mode, parsed.focus));
		},
	});
}
