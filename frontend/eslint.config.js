import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // These modules deliberately share stable pure helpers with their components.
      'react-refresh/only-export-components': ['error', { allowConstantExport: true, allowExportNames: ['useResource','useMutation','date','readPositionDates','positionDatesValue','noteMemberInitials','noteMemberDisplayName','createDefaultField','getFieldTypeLabel','normalizeEventFormFields','serializeEventFormFields','noteAiSelectionStorageKey','positionDatesLabel','createPendingDecisions','resolveOnlineNoteUsers','createDraftFormField','eventFieldsToDraft','startupApplicationPreset'] }],
    },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
])
