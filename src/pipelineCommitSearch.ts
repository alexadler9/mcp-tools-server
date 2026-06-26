export type CommitSearchItem = {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  committedAt: string;
  url: string;
};

export type CommitSearchResult = {
  owner: string;
  repo: string;
  limit: number;
  commits: CommitSearchItem[];
  rawText: string;
};

type GitHubCommit = {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: {
      name: string;
      date: string;
    };
  };
};

export async function searchRecentCommits(params: {
  owner: string;
  repo: string;
  limit: number;
}): Promise<CommitSearchResult> {
  const owner = params.owner.trim();
  const repo = params.repo.trim();
  const limit = normalizeLimit(params.limit);

  if (!owner) {
    throw new Error("owner must not be blank");
  }

  if (!repo) {
    throw new Error("repo must not be blank");
  }

  const url = new URL(`https://api.github.com/repos/${owner}/${repo}/commits`);
  url.searchParams.set("per_page", String(limit));

  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "mcp-tools-server-pipeline",
    },
  });

  if (!response.ok) {
    const body = await response.text();

    throw new Error(
      `Failed to search commits for ${owner}/${repo}: HTTP ${response.status}. ${body}`,
    );
  }

  const payload = (await response.json()) as GitHubCommit[];

  const commits = payload.map((commit) => ({
    sha: commit.sha,
    shortSha: commit.sha.slice(0, 7),
    message: firstLine(commit.commit.message),
    authorName: commit.commit.author.name,
    committedAt: commit.commit.author.date,
    url: commit.html_url,
  }));

  return {
    owner,
    repo,
    limit,
    commits,
    rawText: formatCommitSearchResult(owner, repo, commits),
  };
}

function normalizeLimit(limit: number): number {
  if (!Number.isInteger(limit)) {
    throw new Error("limit must be an integer");
  }

  if (limit < 1 || limit > 20) {
    throw new Error("limit must be from 1 to 20");
  }

  return limit;
}

function firstLine(text: string): string {
  return text.split("\n")[0]?.trim() || "No commit message";
}

function formatCommitSearchResult(
  owner: string,
  repo: string,
  commits: CommitSearchItem[],
): string {
  const lines = commits.map((commit, index) => {
    return [
      `${index + 1}. ${commit.shortSha} — ${commit.message}`,
      `   Author: ${commit.authorName}`,
      `   Date: ${commit.committedAt}`,
      `   URL: ${commit.url}`,
    ].join("\n");
  });

  return [
    `Recent commits for ${owner}/${repo}`,
    "",
    ...lines,
  ].join("\n");
}