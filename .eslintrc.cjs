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

const FORBIDDEN_WEB_FEATURES_AND_APP = [
  {
    group: ['**/features/**', '@/features/**'],
    message: 'shared/ and core/ must not import from features/ to preserve modular boundaries.',
  },
  {
    group: ['**/app/**', '@/app/**'],
    message: 'shared/ and core/ must not import from app/.',
  },
];

const FORBIDDEN_WEB_APP = [
  {
    group: ['**/app/**', '@/app/**'],
    message: 'features/ must not import from app/.',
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
    {
      files: ['apps/web/src/shared/**/*.{ts,tsx}', 'apps/web/src/core/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': ['error', { patterns: FORBIDDEN_WEB_FEATURES_AND_APP }],
      },
    },
    {
      files: ['apps/web/src/features/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': ['error', { patterns: FORBIDDEN_WEB_APP }],
      },
    },
  ],
};
