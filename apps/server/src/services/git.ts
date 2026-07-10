import { simpleGit, type SimpleGit } from 'simple-git';
import type { GitStatus } from '@haven/shared';

/**
 * Thin wrapper over simple-git scoped to one project root.
 * Octokit (repo listing, clone, PRs) joins in M6 — local ops come first.
 */
export class GitService {
  private git: SimpleGit;

  constructor(private root: string) {
    this.git = simpleGit({ baseDir: root });
  }

  async isRepo(): Promise<boolean> {
    return this.git.checkIsRepo();
  }

  async status(): Promise<GitStatus> {
    const s = await this.git.status();
    return {
      branch: s.current ?? 'HEAD',
      modified: s.modified,
      added: [...s.created, ...s.staged.filter((f) => s.created.includes(f))],
      deleted: s.deleted,
      untracked: s.not_added,
      ahead: s.ahead,
      behind: s.behind,
    };
  }

  async diff(): Promise<string> {
    // Unstaged + staged changes, one unified diff for the review panel.
    const unstaged = await this.git.diff();
    const staged = await this.git.diff(['--cached']);
    return [staged, unstaged].filter(Boolean).join('\n');
  }

  /** The one-click Push flow: stage everything → commit → push. */
  async pushAll(message: string): Promise<{ committed: boolean; pushed: boolean }> {
    const s = await this.git.status();
    let committed = false;
    if (s.files.length > 0) {
      await this.git.add(['-A']);
      await this.git.commit(message);
      committed = true;
    }
    const branch = s.current ?? 'main';
    await this.git.push(['-u', 'origin', branch]);
    return { committed, pushed: true };
  }

  async branches(): Promise<{ current: string; all: string[] }> {
    const b = await this.git.branchLocal();
    return { current: b.current, all: b.all };
  }

  async checkout(branch: string, create = false): Promise<void> {
    if (create) await this.git.checkoutLocalBranch(branch);
    else await this.git.checkout(branch);
  }
}
