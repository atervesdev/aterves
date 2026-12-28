import type { AiToolDefinition } from "./types";

export const ATERVES_AI_TOOLS: AiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "search_files",
      description:
        "Recursively search files in the active workspace by keywords (filename, relative path, tags, notes, and text/code file content), category, extensions, tags, or modified date range. Use this to answer natural-language queries like 'find an invoice from a week ago on Cloudflare'.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Space-separated keywords to match against filenames, paths, tags, notes, and text contents (e.g. 'cloudflare invoice').",
          },
          category: {
            type: "string",
            enum: ["image", "video", "audio", "code", "text", "folder"],
            description:
              "Optional file category filter. Omit this parameter to search across all file types.",
          },
          extensions: {
            type: "array",
            items: { type: "string" },
            description:
              "Optional file extensions without leading dot (e.g. ['pdf', 'png', 'md']).",
          },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "Optional tag filters (e.g. ['INVOICE', 'RAW']).",
          },
          modified_after: {
            type: "string",
            description:
              "Optional lower bound on modified date in YYYY-MM-DD format (inclusive).",
          },
          modified_before: {
            type: "string",
            description:
              "Optional upper bound on modified date in YYYY-MM-DD format (inclusive).",
          },
          include_content: {
            type: "boolean",
            description:
              "Whether to search inside text/code file contents (default true).",
          },
          limit: {
            type: "integer",
            description: "Max results to return (default 20, max 50).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Inspect a specific workspace file's metadata, tags, note, and bounded text content preview (up to 16KB). For images, also note whether the active model can inspect image pixels.",
      parameters: {
        type: "object",
        properties: {
          rel_path: {
            type: "string",
            description:
              "Relative path of the file inside the active workspace (e.g. 'invoices/cloudflare-dec.txt').",
          },
        },
        required: ["rel_path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_workspace_tags",
      description:
        "List distinct tags already used in the active workspace along with usage counts so you can reuse consistent tags.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tag_file",
      description:
        "Directly apply tags and a descriptive note to a file in the active workspace (saved immediately to SQLite). If the active model is not multimodal, image and video files will be skipped automatically.",
      parameters: {
        type: "object",
        properties: {
          rel_path: {
            type: "string",
            description: "Relative path of the file inside the active workspace.",
          },
          tags: {
            type: "array",
            items: { type: "string" },
            description:
              "2 to 6 concise tags (will be normalized to uppercase kebab-case).",
          },
          note: {
            type: "string",
            description:
              "Concise 1 to 2 sentence descriptive note summarizing the file.",
          },
          merge_tags: {
            type: "boolean",
            description:
              "If true (default), merge with existing tags; if false, replace existing tags.",
          },
        },
        required: ["rel_path", "tags"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_notes",
      description:
        "Search studio Markdown notes in the active workspace by keyword (matches titles and Markdown body).",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Keyword to search in note titles and content. Leave empty to list recent notes.",
          },
          limit: {
            type: "integer",
            description: "Maximum notes to return (default 10).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_note",
      description:
        "Create a new studio Markdown note saved in SQLite for the active workspace.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Note title." },
          content: { type: "string", description: "Markdown body content." },
        },
        required: ["title", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "organize_virtual_folder",
      description:
        "Create a folder (or virtual folder in virtual workspace mode) and optionally move/assign files into it.",
      parameters: {
        type: "object",
        properties: {
          folder_path: {
            type: "string",
            description:
              "Target folder path relative to workspace root (e.g. 'Invoices/2026').",
          },
          rel_paths: {
            type: "array",
            items: { type: "string" },
            description:
              "Optional list of workspace file relative paths to move/assign into this folder.",
          },
        },
        required: ["folder_path"],
      },
    },
  },
];
