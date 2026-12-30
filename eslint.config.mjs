import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ['src/**/*.tsx'],
    // Standalone public sites have their own CSS bundle. Print and source documents
    // preserve the supplied table markup, including exam passages.
    ignores: ['src/components/ui/**','src/app/teacher/**','src/components/homepage/revision/**','src/components/homepage/studio/site.tsx'],
    rules: {
      'no-restricted-globals': ['error', {name:'confirm', message:'Use confirmAction.'}],
      'no-restricted-imports': ['error',{ paths: [{ name:'sonner', message:'Use @/components/ui/feedback.' }] }],
      'no-restricted-syntax': ['error',
        {
          selector: 'JSXOpeningElement[name.name=/^(button|textarea|select|dialog)$/]',
          message: 'Use Button/ActionControl, Textarea, NativeSelect/Select or NativePanel/Sheet.',
        },
        {
          selector: 'JSXOpeningElement[name.name="input"]:not(:has(JSXAttribute[name.name="type"][value.value=/^(file|hidden)$/]))',
          message: 'Use Input or ChoiceInput. Only file pickers and hidden form values use native inputs.',
        },
        {
          selector: 'JSXOpeningElement[name.name=/^(div|p|span)$/] > JSXAttribute[name.name="role"][value.value="alert"]',
          message: 'Use AlertMessage to keep error styling and announcements consistent.',
        },
        {
          selector: 'CallExpression[callee.object.name="window"][callee.property.name=/^(alert|confirm|prompt)$/]',
          message: 'Use confirmAction or shared feedback.',
        },
        {
          selector: 'CallExpression[callee.name=/^(alert|prompt)$/]',
          message: 'Use confirmAction or shared feedback.',
        },
      ],
    },
  },
  {
    files: ['src/**/*.tsx'],
    ignores: [
      'src/components/ui/**', 'src/app/teacher/**', 'src/components/homepage/revision/**',
      '**/print/**', '**/dashboard/*/page.tsx', // Printed answer sheet and calendar
      'src/components/course/ordered-commentary.tsx', 'src/components/course/package-review.tsx',
    ],
    rules: {
      'react/forbid-elements': ['error', {forbid: [{element:'table', message:'Use DataTable.'}]}],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 에이전트 작업용 git worktree 사본 — 원본 src를 그대로 복제하므로
    // 린트하면 같은 문제가 사본 수만큼 중복 보고된다.
    ".claude/**",
    "supabase/.temp/**",
  ]),
]);

export default eslintConfig;
