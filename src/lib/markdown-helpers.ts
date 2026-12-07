export interface WorkspaceNoteLinkOption {
  id: string;
  title: string;
  isInbox: boolean;
}

export interface SlashCommandOption {
  id: string;
  trigger: string;
  label: string;
  description: string;
  insert: string;
}

export const SLASH_COMMANDS: SlashCommandOption[] = [
  {
    id: "h1",
    trigger: "h1",
    label: "Heading 1",
    description: "Large section title",
    insert: "# ",
  },
  {
    id: "h2",
    trigger: "h2",
    label: "Heading 2",
    description: "Medium subsection title",
    insert: "## ",
  },
  {
    id: "todo",
    trigger: "todo",
    label: "Checklist Item",
    description: "Interactive Markdown task checkbox",
    insert: "- [ ] ",
  },
  {
    id: "code",
    trigger: "code",
    label: "Code Block",
    description: "Fenced code snippet",
    insert: "```ts\n\n```",
  },
  {
    id: "quote",
    trigger: "quote",
    label: "Quote",
    description: "Highlighted blockquote",
    insert: "> ",
  },
  {
    id: "callout",
    trigger: "callout",
    label: "Callout Note",
    description: "Important callout block",
    insert: "> **Note:** ",
  },
  {
    id: "table",
    trigger: "table",
    label: "Table",
    description: "2-column GFM Markdown table",
    insert: "| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |\n",
  },
  {
    id: "divider",
    trigger: "divider",
    label: "Divider",
    description: "Horizontal separator line",
    insert: "\n---\n",
  },
];

/**
 * Toggles a GFM task checkbox (`- [ ]` <-> `- [x]`) at a specific 1-based line number.
 */
export function toggleMarkdownCheckboxAtLine(
  markdown: string,
  oneBasedLine: number
): string {
  const lines = markdown.split("\n");
  const idx = oneBasedLine - 1;
  if (idx < 0 || idx >= lines.length) return markdown;

  const match = lines[idx].match(/^(\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/);
  if (!match) return markdown;

  const nextMark = match[2].toLowerCase() === "x" ? " " : "x";
  lines[idx] = `${match[1]}${nextMark}${match[3]}`;
  return lines.join("\n");
}

/**
 * Toggles the Nth GFM task checkbox (`- [ ]` <-> `- [x]`) outside fenced code blocks.
 */
export function toggleMarkdownCheckboxAtIndex(
  markdown: string,
  targetIndex: number
): string {
  if (targetIndex < 0) return markdown;

  const lines = markdown.split("\n");
  let insideCodeFence = false;
  let currentCheckboxIndex = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      insideCodeFence = !insideCodeFence;
      continue;
    }
    if (insideCodeFence) continue;

    const match = line.match(/^(\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/);
    if (match) {
      if (currentCheckboxIndex === targetIndex) {
        const nextMark = match[2].toLowerCase() === "x" ? " " : "x";
        lines[i] = `${match[1]}${nextMark}${match[3]}`;
        break;
      }
      currentCheckboxIndex += 1;
    }
  }

  return lines.join("\n");
}

/**
 * Extracts unique [[Wiki Link]] note titles referenced in a Markdown document.
 */
export function extractWikiLinkTitles(markdown: string): string[] {
  const results = new Set<string>();
  const regex = /\[\[([^[\]\n]+)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const cleaned = match[1].trim();
    if (cleaned) results.add(cleaned);
  }
  return Array.from(results);
}

/**
 * Converts [[Note Title]] references into safe internal anchor links
 * rendered by ReactMarkdown without touching fenced code blocks.
 */
export function transformWikiLinksForPreview(
  markdown: string,
  workspaceNotes: WorkspaceNoteLinkOption[]
): string {
  const byLowerTitle = new Map<string, WorkspaceNoteLinkOption>();
  for (const note of workspaceNotes) {
    byLowerTitle.set(note.title.trim().toLowerCase(), note);
  }

  const lines = markdown.split("\n");
  let insideFence = false;

  return lines
    .map((line) => {
      if (/^\s*```/.test(line)) {
        insideFence = !insideFence;
        return line;
      }
      if (insideFence) return line;

      return line.replace(/\[\[([^[\]\n]+)\]\]/g, (_full, rawTitle: string) => {
        const cleanTitle = rawTitle.trim();
        const found = byLowerTitle.get(cleanTitle.toLowerCase());
        if (found) {
          const href = found.isInbox
            ? `/inbox?noteId=${found.id}`
            : `/notes?noteId=${found.id}`;
          return `[↗ ${cleanTitle}](${href})`;
        }
        return `**[[${cleanTitle}]]**`;
      });
    })
    .join("\n");
}
