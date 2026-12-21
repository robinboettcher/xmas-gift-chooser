export default {
  extends: ['@commitlint/config-conventional'],
  // Dependabot writes "Bump ..." with a capital letter as soon as the history
  // has trailers like "Co-Authored-By: Name", and has no setting for it. Its
  // messages are made by a machine, so they are not checked.
  ignores: [(message) => /^Signed-off-by: dependabot\[bot\] /m.test(message)],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore'],
    ],
    'scope-enum': [
      2,
      'always',
      ['core', 'display', 'remote', 'setup', 'server', 'fx', 'docker', 'deps'],
    ],
  },
};
