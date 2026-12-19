# web/

Next.js (App Router) + TypeScript + Tailwind app.

```bash
cd web
npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"
npm install chess.js react-chessboard lucide-react
```
`src/engine/trapdoorRules.ts` is already here: the rules wrapper (`TrapdoorGame`). It is also the **oracle**
the C++ engine is validated against, so keep it correct and tested.
create-next-app may ask about overwriting files; keep `src/engine/trapdoorRules.ts`.
