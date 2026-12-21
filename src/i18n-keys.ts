// For the dictionaries' tests only.
import ts from "typescript";

/** Keys of a dictionary as written in its source, duplicates included. */
export function dictionaryKeys(source: string, name: string): string[] {
  const keys: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === name && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      for (const p of node.initializer.properties) if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) keys.push(p.name.text);
    } else ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("dictionary.ts", source, ts.ScriptTarget.Latest, true));
  return keys;
}
