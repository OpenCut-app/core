import typescriptParser from "@typescript-eslint/parser";

const noComments = {
  meta: {
    type: "problem",
    schema: [],
    messages: { comment: "Comments are not allowed. Put what it says into a name, a constant or a test." },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) context.report({ loc: comment.loc, messageId: "comment" });
      },
    };
  },
};

export default [
  { ignores: ["**/node_modules/", ".blood/"] },
  {
    files: ["**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"],
    languageOptions: { parser: typescriptParser },
    linterOptions: { noInlineConfig: true },
    plugins: { opencut: { rules: { "no-comments": noComments } } },
    rules: { "opencut/no-comments": "error" },
  },
];
