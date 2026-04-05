# my-agents Setup Plan

## Directory Structure

```
my-agents/
├── README.md
├── skills/                    # Cross-harness Agent Skills
│   └── example-skill/
│       └── SKILL.md
└── pi-extensions/             # Pi-specific TypeScript extensions
    └── example-extension.ts
```

## 1. Create Directory Structure

```bash
mkdir -p my-agents/{skills,pi-extensions}
```

## 2. Configure Pi

update `~/.pi/agent/settings.json`:

```json
{
  "skills": [
    "~/code/my-agents/skills"
  ]
}
```

## 3.  Pi Extensions

add this dir to be included as part of pi extensions

    "~/code/my-agents/pi-extensions"

## 4. Example Skill Template

Create `my-agents/skills/my-skill/SKILL.md`:

```markdown
---
name: my-skill
description: What this skill does and when to use it
---

# My Skill

## Usage

Instructions for the agent...
```

## 5. Example Pi Extension Template

Create `my-agents/pi-extensions/my-extension.ts`:

```typescript
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("hello", {
    description: "Say hello",
    handler: async (args, ctx) => {
      ctx.ui.notify(`Hello ${args || "world"}!`, "info");
    },
  });
}
```

## 6. Reload Pi

Run `/reload` in Pi after adding extensions.

## References

- Agent Skills spec: https://agentskills.io/specification
- Pi Extensions docs: https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/extensions.md
