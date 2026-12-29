// Finds one piece of the code by its name, so that a page can show the lines behind a picture.

export interface Excerpt {
  /** The line numbers in the whole file, counting from 1. */
  first: number;
  last: number;
  lines: string[];
}

/** Finds a function, class or constant, with the comment above it. "Head.attention" is the function "attention" in the class "Head". */
export function findCode(source: string, name: string): Excerpt | undefined {
  const lines = source.split("\n");
  const [outer, inner] = name.split(".");
  let start = lines.findIndex((line) => new RegExp(`^(export )?(async )?(function\\*?|class|const|interface|type) ${outer}\\b`).test(line));
  if (start >= 0 && inner) start = lines.findIndex((line, i) => i > start && new RegExp(`^  (async |get )*${inner}\\(.*\\{$`).test(line));
  if (start < 0) return undefined;
  const indent = inner ? "  " : "";
  // Code that takes several lines ends at the next closing bracket that is as far to the left as its first line.
  const closes = (line: string) => line.startsWith(indent) && /^[}\])]/.test(line.slice(indent.length)) && !line.endsWith("{");
  const end = lines[start].endsWith(";") ? start : lines.findIndex((line, i) => i > start && closes(line));
  while (start > 0 && isComment(lines[start - 1])) start--;
  return { first: start + 1, last: end + 1, lines: lines.slice(start, end + 1).map((line) => line.slice(indent.length)) };
}

export function isComment(line: string): boolean {
  return /^\s*(\/\/|\/\*|\*)/.test(line);
}
