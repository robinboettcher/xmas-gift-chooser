// Points git at the versioned hooks in .githooks (commit message linting).
// Does nothing outside a git checkout, e.g. inside the Docker build.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (existsSync('.git') && existsSync('.githooks')) {
  try {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
  } catch {
    // git is not available: hooks are a convenience, not a requirement
  }
}
