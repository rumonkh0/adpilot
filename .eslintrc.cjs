const FORBIDDEN_ADAPTER_PATTERNS = [
  {
    group: [
      '**/adapters/google/**',
      '**/adapters/meta/**',
      '**/adapters/mock/**',
      '**/adapters/google-marketing/*.client',
      '**/adapters/google-marketing/*.client.*',
    ],
    message:
      'Feature modules must not import concrete platform adapters, HTTP clients, or mock generators directly. Depend on adapter interfaces or factories instead.',
  },
];

const FORBIDDEN_PRISMA_PATTERNS = [
  {
    group: ['**/prisma/prisma.service', '**/prisma/prisma.service.*'],
    message:
      'Services and controllers must not import PrismaService directly. Move database queries into a *.repository.ts file.',
  },
];

module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: {
    node: true,
    es2022: true,
    jest: true,
  },
  ignorePatterns: ['dist', '.next', 'node_modules', 'coverage', '*.js', '*.cjs', '*.mjs'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': [
      'error',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
    ],
  },
  overrides: [
    {
      files: ['apps/api/src/modules/**/*.ts'],
      rules: {
        'no-restricted-imports': ['error', { patterns: FORBIDDEN_ADAPTER_PATTERNS }],
      },
    },
    {
      files: [
        'apps/api/src/modules/**/*.service.ts',
        'apps/api/src/modules/**/*.controller.ts',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          { patterns: [...FORBIDDEN_ADAPTER_PATTERNS, ...FORBIDDEN_PRISMA_PATTERNS] },
        ],
      },
    },
  ],
};
