export type TextSummaryResult = {
  title: string;
  summaryText: string;
};

export function summarizeText(params: {
  title: string;
  sourceText: string;
}): TextSummaryResult {
  const title = params.title.trim() || "Pipeline summary";
  const sourceText = params.sourceText.trim();

  if (!sourceText) {
    throw new Error("sourceText must not be blank");
  }

  const lines = sourceText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const commitLines = lines.filter((line) => /^\d+\.\s/.test(line));
  const authorLines = lines.filter((line) => line.startsWith("Author:"));
  const dateLines = lines.filter((line) => line.startsWith("Date:"));

  const authors = Array.from(
    new Set(
      authorLines.map((line) => line.replace("Author:", "").trim()),
    ),
  );

  const firstDate = dateLines[0]?.replace("Date:", "").trim();
  const lastDate = dateLines[dateLines.length - 1]?.replace("Date:", "").trim();

  const keyItems = commitLines.slice(0, 5).map((line) => {
    return `- ${line.replace(/^\d+\.\s*/, "")}`;
  });

  const summaryText = [
    `# ${title}`,
    "",
    `Commits found: ${commitLines.length}`,
    authors.length > 0 ? `Authors: ${authors.join(", ")}` : undefined,
    firstDate ? `Newest commit date: ${firstDate}` : undefined,
    lastDate && lastDate !== firstDate ? `Oldest commit date: ${lastDate}` : undefined,
    "",
    "Key changes:",
    keyItems.length > 0 ? keyItems.join("\n") : "- No commit items found.",
  ].filter(Boolean).join("\n");

  return {
    title,
    summaryText,
  };
}