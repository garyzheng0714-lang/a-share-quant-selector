import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    // 官方 Fluid Functionalism Base UI 组件、基础库与 IconMCP 生成产物保持上游原样，不手改以适配本地规则
    'src/components/fluid-hover-highlight.tsx',
    'src/components/icons.tsx',
    'src/components/ui/accordion.tsx',
    'src/components/ui/badge.tsx',
    'src/components/ui/banner.tsx',
    'src/components/ui/button.tsx',
    'src/components/ui/checkbox.tsx',
    'src/components/ui/dialog.tsx',
    'src/components/ui/input.tsx',
    'src/components/ui/scroll-area.tsx',
    'src/components/ui/select.tsx',
    'src/components/ui/skeleton.tsx',
    'src/components/ui/tabs.tsx',
    'src/components/ui/tooltip.tsx',
    'src/hooks/use-fluid-hover.ts',
    'src/hooks/use-keyboard-nav-gate.ts',
    'src/hooks/use-merge-split.tsx',
    'src/hooks/use-touch-primary.tsx',
    'src/lib/elevated.tsx',
    'src/lib/fluid-provider.tsx',
    'src/lib/font-weight.ts',
    'src/lib/icon-context.tsx',
    'src/lib/key-cap.tsx',
    'src/lib/omit.ts',
    'src/lib/popup.ts',
    'src/lib/shape-context.tsx',
    'src/lib/size-context.tsx',
    'src/lib/springs.ts',
    'src/lib/surface-classes.ts',
    'src/lib/surface-context.tsx',
    'src/lib/type-scale.ts',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
])
