import {
	CustomEditor,
	type ExtensionAPI,
	type KeybindingsManager,
} from "@earendil-works/pi-coding-agent";
import type { EditorTheme, TUI } from "@earendil-works/pi-tui";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

function drawTopBorderWithLabel(
	width: number,
	label: string | undefined,
	border: (text: string) => string,
	labelStyle: (text: string) => string,
): string {
	if (width <= 0) return "";
	if (!label) return border("─".repeat(width));

	const minimumLeftBorder = 4;
	const minimumRightBorder = 4;
	const paddedLabel = ` ${label} `;
	const maxLabelWidth = Math.max(
		0,
		width - minimumLeftBorder - minimumRightBorder,
	);
	const fittedLabel = truncateToWidth(paddedLabel, maxLabelWidth, "…");
	const labelWidth = visibleWidth(fittedLabel);
	const leftWidth = Math.max(0, width - labelWidth - minimumRightBorder);
	const rightWidth = Math.max(0, width - leftWidth - labelWidth);

	return (
		border("─".repeat(leftWidth)) +
		labelStyle(fittedLabel) +
		border("─".repeat(rightWidth))
	);
}

export default function sessionNameBorderExtension(pi: ExtensionAPI) {
	pi.on("session_start", (_event, ctx) => {
		class SessionNameBorderEditor extends CustomEditor {
			constructor(tui: TUI, theme: EditorTheme, keybindings: KeybindingsManager) {
				super(tui, theme, keybindings, { paddingX: 1 });
			}

			render(width: number): string[] {
				const lines = super.render(width);
				if (lines.length === 0) return lines;

				const sessionName = pi.getSessionName()?.trim();
				if (!sessionName) return lines;

				lines[0] = drawTopBorderWithLabel(
					width,
					sessionName,
					(text) => this.borderColor(text),
					(text) => this.borderColor(`\x1b[1m\x1b[7m${text}\x1b[27m\x1b[22m`),
				);

				return lines;
			}
		}

		ctx.ui.setEditorComponent(
			(tui, theme, keybindings) =>
				new SessionNameBorderEditor(tui, theme, keybindings),
		);
	});
}
