import { readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import { expect, it } from 'vitest'

// Every sentence on screen lives in text.ts. These files hold none that a driver sees:
// developer errors (data.ts), words that search matches (search.ts), link keys (share.ts) and what we tell Gemini (prompts.ts), and district names (districts.ts).
const SKIP = ['text.ts', 'data.ts', 'search.ts', 'share.ts', 'prompts.ts', 'districts.ts']
// Names and required credits, and the English page title and description of the prerendered page.
const ALLOWED = [
  'Will It Sink?',
  "Checks your parking spot in Bangkok against past floods and tells you if your car is at risk.",
  'OpenStreetMap contributors',
  'Data from OpenStreetMap',
  '© OpenMapTiles',
  'Traffy Fondue',
  'CC BY 4.0',
]
const NOT_TEXT = ['className', 'd', 'viewBox', 'rel']

// A sentence: 2 or more words starting with a capital or ending a sentence, or 3 plain words in a row.
const isSentence = (text: string) =>
  (/[A-Za-z']{2,} +[A-Za-z']{2,}/.test(text) && (/^[^A-Za-z]*[A-Z]/.test(text) || /[.?!]$/.test(text))) ||
  /(^| )[a-z']{2,} [a-z']{2,} [a-z']{2,}([ .,?!]|$)/.test(text)

function sentences(path: string): string[] {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return
    if (ts.isJsxAttribute(node) && NOT_TEXT.includes(node.name.getText())) return
    if (ts.isNewExpression(node) && node.expression.getText().endsWith('Error')) return
    if (ts.isCallExpression(node) && node.expression.getText().startsWith('console.')) return
    let text: string | null = null
    if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) text = node.text
    if (ts.isTemplateExpression(node)) text = node.head.text + node.templateSpans.map((span) => `X${span.literal.text}`).join('')
    const clean = text?.replace(/\s+/g, ' ').trim()
    if (clean && !ALLOWED.includes(clean) && isSentence(clean)) found.push(`${path}: ${clean}`)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

it('no sentence is left outside src/lib/text.ts', () => {
  const files = ['src/components', 'src/lib'].flatMap((dir) =>
    readdirSync(dir)
      .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.') && !SKIP.includes(file))
      .map((file) => `${dir}/${file}`),
  )
  expect(files).toContain('src/components/Checker.tsx')
  expect(files.flatMap(sentences)).toEqual([])
})
