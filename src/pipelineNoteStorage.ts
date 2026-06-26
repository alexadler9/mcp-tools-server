import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type SaveNoteResult = {
  filePath: string;
  content: string;
};

const notesDir = path.join(process.cwd(), "storage", "notes");

export async function saveNoteToFile(params: {
  title: string;
  content: string;
}): Promise<SaveNoteResult> {
  const title = params.title.trim() || "note";
  const content = params.content.trim();

  if (!content) {
    throw new Error("content must not be blank");
  }

  await mkdir(notesDir, { recursive: true });

  const fileName = `${toSafeFileName(title)}-${timestampForFileName()}.md`;
  const filePath = path.join(notesDir, fileName);

  await writeFile(filePath, content, "utf-8");

  return {
    filePath,
    content,
  };
}

function toSafeFileName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "note";
}

function timestampForFileName(): string {
  return new Date()
    .toISOString()
    .replace(/[:.]/g, "-");
}