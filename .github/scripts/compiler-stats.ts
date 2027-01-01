import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatReport, parseComparison } from '../../packages/wc-compiler/benchmarks/report.ts';

const MAX_REPORT_BYTES = 64 * 1024;
const marker = '<!-- wcc-compiler-stats -->';

function readReport() {
  const file = join(process.env.RUNNER_TEMP!, 'compiler-stats', 'report.json');
  const stats = lstatSync(file);
  if (!stats.isFile() || stats.size > MAX_REPORT_BYTES) {
    throw new Error('Expected a regular compiler stats report of at most 64 KiB.');
  }
  return parseComparison(readFileSync(file, 'utf8'));
}

export async function comment({ github, context, core }: ScriptOptions) {
  const run = context.payload.workflow_run;
  const report = readReport();
  const { pr, baseSha } = report;
  const { data: pull } = await github.rest.pulls.get({ ...context.repo, pull_number: pr });

  // The PR number comes from an untrusted artifact. Check it against GitHub's run.
  if (
    pull.state !== 'open' ||
    pull.head.sha !== run.head_sha ||
    !run.head_repository ||
    pull.head.repo?.id !== run.head_repository.id ||
    pull.head.ref !== run.head_branch ||
    pull.base.sha !== baseSha
  ) {
    core.info('Skipping stale or mismatched compiler results.');
    return;
  }

  const body = [
    marker,
    formatReport(report),
    `Base \`${baseSha.slice(0, 7)}\` · PR \`${pull.head.sha.slice(0, 7)}\` · [Generated files](${run.html_url}#artifacts)`,
  ].join('\n\n');
  const issue = { ...context.repo, issue_number: pr };
  const comments = await github.paginate(github.rest.issues.listComments, {
    ...issue,
    per_page: 100,
  });
  const existing = comments.find(
    (item) => item.user?.login === 'github-actions[bot]' && item.body?.startsWith(marker),
  );
  if (existing) {
    await github.rest.issues.updateComment({ ...context.repo, comment_id: existing.id, body });
  } else {
    await github.rest.issues.createComment({ ...issue, body });
  }
}

// actions/github-script provides these objects without a dependency install.
type Repo = { owner: string; repo: string };
type Pull = {
  state: string;
  head: { sha: string; ref: string; repo: { id: number } | null };
  base: { sha: string };
};
type ScriptOptions = {
  context: {
    repo: Repo;
    payload: {
      workflow_run: {
        head_sha: string;
        head_branch: string;
        head_repository: { id: number } | null;
        html_url: string;
      };
    };
  };
  core: { info(message: string): void };
  github: {
    rest: {
      pulls: { get(args: Repo & { pull_number: number }): Promise<{ data: Pull }> };
      issues: {
        listComments: unknown;
        updateComment(args: Repo & { comment_id: number; body: string }): Promise<unknown>;
        createComment(args: Repo & { issue_number: number; body: string }): Promise<unknown>;
      };
    };
    paginate(
      method: unknown,
      args: Repo & { issue_number: number; per_page: number },
    ): Promise<Array<{ id: number; user: { login: string } | null; body?: string }>>;
  };
};
