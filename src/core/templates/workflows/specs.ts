// src/core/templates/workflows/specs.ts
import type { SkillTemplate, CommandTemplate } from '../types.js';

const SPECS_BODY = `Show all in-progress changes and focus the session on one.

---

**Steps**

1. **List in-progress changes**

   \`\`\`bash
   openspec list --json
   \`\`\`

   Parse the JSON array. Filter to changes where \`status\` is not \`"complete"\`.

2. **Handle each case:**

   **No in-progress changes:**
   Tell the user: "No changes in progress. Start one with \`/opsx:propose\`."
   Stop here.

   **Exactly one change:**
   Skip selection — proceed directly to step 3 with that change.

   **Multiple changes:**
   Use the **AskUserQuestion tool** with the change names as preset options:
   > "Which change do you want to work on?"
   Options: one per change name (e.g., \`add-dark-mode\`, \`fix-auth-bug\`)
   Wait for selection, then proceed to step 3.

3. **Show focused summary for the selected change**

   \`\`\`bash
   openspec status --change "<selected-name>" --json
   \`\`\`

   From the JSON output, construct a summary (do NOT print raw CLI output):

   \`\`\`
   ## Working on: <change-name>
   Location: openspec/changes/<change-name>/

   Artifacts:
   ✓ proposal.md
   ✓ design.md
   ✗ tasks.md  ← pending

   Next: create tasks.md — run /opsx:continue
   \`\`\`

   **Suggested next action logic:**
   - If every artifact ID listed in \`applyRequires\` has \`status: "done"\` in the artifacts array → "Ready for \`/opsx:apply\`"
   - Otherwise → "Next: create \`<first artifact with status != 'done'>\`"
   - If \`applyRequires\` is empty → "No apply requirements defined — check your schema"

**Output format rules:**
- Use ✓ for done artifacts, ✗ for pending
- List artifact filename (e.g., \`proposal.md\`), not artifact ID
- Keep the summary short — name, location, artifact list, one next-step line
- Do not print JSON or raw CLI output`;

export function getOpsxSpecsCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: Specs',
    description: 'Show in-progress changes and focus the session on one',
    category: 'Workflow',
    tags: ['workflow', 'navigation'],
    content: SPECS_BODY,
  };
}

export function getOpsxSpecsSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-specs',
    description:
      'Show in-progress changes and let the user choose one to focus on. Use when the user wants to see what is in progress or pick up where they left off.',
    instructions: SPECS_BODY,
    license: 'MIT',
    compatibility: 'Requires openspec CLI.',
    metadata: { author: 'openspec', version: '1.0' },
  };
}
