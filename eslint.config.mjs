// Lint del monorepo (flat config, ESLint 9). Reglas duras: todo es "error" y el script corre con
// --max-warnings 0. Cada regla de "Hallazgos" responde a un error real que detectaron las
// inspecciones del IDE el 2026-12-15; el porqué está en .kiro/knowledge/code-hygiene.md.
// Lo que ESLint no puede ver se revisa aparte: exports y archivos sin uso con knip
// (knip.json), código duplicado con jscpd (.jscpd.json) y markdown con markdownlint
// (.markdownlint-cli2.jsonc). Todo junto: `npm run lint`.
import js from '@eslint/js';
import reactPlugin from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const TS_FILES = ['apps/mobile/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.expo/**',
      'apps/mobile/android/**',
      'apps/mobile/ios/**',
      // Edge Functions de Supabase: corren en Deno (imports por URL), fuera del tsconfig del repo.
      'backend/**',
      '**/*.d.ts',
      // Generados por apps/mobile/scripts (theme:extract y el build): se regeneran completos.
      '**/*.generated.ts',
      'packages/*/vitest.config.ts',
    ],
  },

  // JavaScript de scripts (Node).
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-useless-assignment': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },

  // TypeScript con información de tipos (app y paquetes).
  {
    files: TS_FILES,
    extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // --- Hallazgos de las inspecciones del IDE (code-hygiene.md) ---
      // Imports y variables sin uso: tsc no los marca (no hay noUnusedLocals).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'after-used',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrors: 'none',
          ignoreRestSiblings: true,
        },
      ],
      // Promesas ignoradas: si se dispara sin esperar, `void llamada()`.
      '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: true }],
      '@typescript-eslint/no-misused-promises': 'error',
      // Asignaciones que nunca se leen (p. ej. `let x = null` que siempre se pisa).
      'no-useless-assignment': 'error',
      // Dos imports del mismo módulo se juntan en uno (un `import type` aparte sí se permite).
      'no-duplicate-imports': ['error', { allowSeparateTypeImports: true }],
      // require() solo para assets (fuentes, imágenes), que Metro resuelve como módulo.
      '@typescript-eslint/no-require-imports': [
        'error',
        { allow: ['\\.(ttf|otf|png|jpe?g|gif|webp|svg|mp3|wav)$'] },
      ],

      // --- Buenas prácticas generales ---
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      curly: ['error', 'multi-line'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
      'no-param-reassign': 'error',
      'object-shorthand': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      // En textos, `||` es intencional: una cadena vacía cuenta como "sin valor".
      '@typescript-eslint/prefer-nullish-coalescing': ['error', { ignorePrimitives: { string: true } }],
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/return-await': ['error', 'in-try-catch'],
    },
  },

  // Dominio puro: sin React Native, Supabase ni WatermelonDB (structure.md).
  {
    files: ['packages/core/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'expo*', '@supabase/*', '@nozbe/*'],
              message: '@turnos/core es dominio puro: sin React, Expo, Supabase ni WatermelonDB.',
            },
          ],
        },
      ],
    },
  },

  // App móvil.
  {
    files: ['apps/mobile/**/*.{ts,tsx}'],
    plugins: { react: reactPlugin, 'react-hooks': reactHooks },
    settings: { react: { version: 'detect' } },
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react/jsx-key': 'error',
      'react/no-unstable-nested-components': 'error',
      'react/self-closing-comp': 'error',
      'react/jsx-no-useless-fragment': 'error',

      'no-restricted-syntax': [
        'error',
        // Hallazgo: `React.ReactNode` sin importar React. Importa el tipo con nombre.
        {
          selector: 'TSQualifiedName[left.name="React"]',
          message: "Importa el tipo con nombre: import { type ReactNode } from 'react'.",
        },
        {
          selector: 'MemberExpression[object.name="React"]',
          message: "Importa el hook o la función con nombre: import { useState } from 'react'.",
        },
        // Regla de seguridad del proyecto: la service-role key nunca va en la app.
        {
          selector: 'Literal[value=/service_role|SERVICE_ROLE/i]',
          message: 'La service-role key nunca va en la app ni en el bundle (working-rules.md).',
        },
      ],

      'no-restricted-imports': [
        'error',
        {
          paths: [
            // Hallazgo: `React` como global. Con el JSX automático el import por defecto sobra.
            {
              name: 'react',
              importNames: ['default'],
              message: "Importa con nombre: import { useState, type ReactNode } from 'react'.",
            },
            // Stack efectivo (structure.md): no se agregan librerías de estado, datos o UI.
            { name: 'zustand', message: 'Zustand no está en el stack: el estado de auth vive en AuthProvider.' },
            { name: '@tanstack/react-query', message: 'React Query no está en el stack: la caché es WatermelonDB.' },
            { name: 'react-query', message: 'React Query no está en el stack: la caché es WatermelonDB.' },
            { name: 'tamagui', message: 'Tamagui no está en el stack: componentes nativos + createStyles.' },
          ],
          patterns: [
            // Hallazgo: imports largos a un archivo que su carpeta ya reexporta en index.ts.
            {
              group: ['**/database/models', '**/database/database'],
              message: "Importa desde la carpeta: from '../database'.",
            },
            {
              group: [
                '**/components/AppScreen',
                '**/components/AppHeader',
                '**/components/SideNav',
                '**/components/ThemePanel',
              ],
              message: "Importa desde la carpeta: from '<...>/components'.",
            },
            {
              group: [
                '**/atoms/*',
                '**/forms/*',
                '**/lists/*',
                '**/detail/*',
                '**/modals/ModalPanel',
                '**/modals/SelectModal',
                '**/modals/ConfirmModal',
                '**/modals/Calendar',
                '**/modals/Clock',
              ],
              message: 'Importa desde la carpeta (su index.ts), no desde el archivo.',
            },
          ],
        },
      ],
    },
  },
);
