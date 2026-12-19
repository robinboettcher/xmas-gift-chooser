export default {
  extends: ['@commitlint/config-conventional'],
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
