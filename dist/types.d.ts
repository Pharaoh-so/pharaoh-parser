export interface ParsedFunction {
    name: string;
    signature: string;
    lineStart: number;
    lineEnd: number;
    /** Half-open UTF-16 offsets of the function in the original source. Set for TypeScript, JavaScript and Vue functions; absent for Python and C/C++. */
    sourceStart?: number;
    sourceEnd?: number;
    loc: number;
    complexity: number;
    isExported: boolean;
    isAsync: boolean;
    className?: string;
    /**
     * For a function declared inside another listed function, that function's
     * qualified name (`instrumentServer`, `Class.method`, `outer.inner`); absent
     * at module level and on methods of module-level classes. TypeScript,
     * JavaScript and Vue only.
     */
    owner?: string;
    jsdoc?: string;
    bodyHash: string;
    paramCount: number;
    throws?: boolean;
    hasTryCatch?: boolean;
    /** Decorator strings (e.g. ["@staticmethod", "@app.route(\"/api\")"] for Python, ["@Get()", "@Cached({ttl: 60})"] for TypeScript). */
    decorators?: string[];
    /** Destructured parameter names (e.g. ["variant", "size", "onClick"] from `{ variant, size, onClick }: ButtonProps`). */
    destructuredParams?: string[];
    /** Type annotation of the first parameter (e.g. "ButtonProps" from `props: ButtonProps`). */
    propsType?: string;
    /** Curated intrinsic HTML elements found in JSX (e.g. ["button", "input"]). */
    jsxIntrinsics?: string[];
    /**
     * Own cyclomatic complexity under the shared rule (docs/complexity.md):
     * this function's control flow only, the same for every language. Set by
     * every parseFile. `complexity` is the original count (the whole body,
     * nested functions too, and `else` in TS/JS), kept unchanged for existing readers.
     */
    cc?: number;
    /**
     * Tokens in the body: tree-sitter leaf nodes, comments excluded
     * (countBodyTokens). Clone detection skips bodies too small to be a real
     * duplicate. Set by every parseFile.
     */
    bodyTokens?: number;
}
export interface ParsedClass {
    name: string;
    lineStart: number;
    lineEnd: number;
    loc: number;
    complexity: number;
    isExported: boolean;
    methods: string[];
    extends?: string;
    implements?: string[];
    decorators?: string[];
}
export interface ParsedImport {
    source: string;
    symbols: string[];
    isDefault: boolean;
    isNamespace: boolean;
    line: number;
    /** True when the entire import is type-only (`import type { X }`). */
    isTypeOnly?: boolean;
    /** Renamed imports: `import { Foo as Bar }` → `[{ local: "Bar", original: "Foo" }]`. */
    aliases?: {
        local: string;
        original: string;
    }[];
}
export interface ParsedExport {
    name: string;
    kind: "function" | "class" | "variable" | "type" | "re-export";
    isDefault: boolean;
    /** For kind: "variable" with `new ClassName()` — the instantiated class name */
    className?: string;
}
/**
 * Compute aggregate class metrics from its methods.
 * loc = lineEnd - lineStart + 1, complexity = sum of method complexities.
 */
export declare function computeClassMetrics(className: string, lineStart: number, lineEnd: number, functions: ParsedFunction[]): {
    loc: number;
    complexity: number;
};
/** A top-level `const` declaration extracted from a file. */
export interface ParsedConstant {
    name: string;
    /** Scalar value if extractable (string/number/simple template literal ≤128 chars), null otherwise. */
    value: string | null;
    /** Type annotation if present (e.g. "string", "Record<string, string>"). */
    typeAnnotation: string | null;
    isExported: boolean;
    lineStart: number;
    lineEnd: number;
}
/**
 * What a Vue template reference points at: a script binding or import
 * (`name`), a member of one (`receiver.name`), or a function of the component
 * class (`className.name`, as on ParsedFunction). For an Options API computed
 * property `name` is its accessor: `get total` for a read, `set total` for a
 * write.
 */
export interface ParsedRefTarget {
    name: string;
    /** For `api.save()` or `<Form.Input>`: the script binding `name` is a member of. */
    receiver?: string;
    /** Set when `name` is a function of the component class. */
    className?: string;
}
/**
 * A script name a Vue component's template uses (`@click="save"`,
 * `<UserCard/>`, `{{ format(x) }}`), or a component function the Vue runtime
 * calls itself. The template is the component's render function, so read each
 * one as a call from the file's top level: without it, code used only from the
 * template has no caller. Every entry was read from the template's AST.
 */
export interface ParsedTemplateRef extends ParsedRefTarget {
    /**
     * Where it is used: a component tag, an event handler (`v-on`), a bound
     * attribute (`v-bind`), an interpolation (`{{ }}`), another directive
     * (`v-if`, `v-for`, `v-model`, `v-show`, a custom one), or "runtime" for a
     * component function Vue calls itself (lifecycle hooks, watchers, `data()`).
     */
    kind: "component" | "event" | "bind" | "interpolation" | "directive" | "runtime";
    /** 1-based line in the .vue file. */
    line: number;
}
/**
 * Part of a Vue template the parser could not read, and the script names it
 * may use. These are not references: draw no CALLS edge from them. A function
 * named in `candidates` may still be used from the template, so don't report
 * it Dead or unused on the strength of having no caller.
 */
export interface ParsedUnverifiedTemplateRefs {
    /**
     * "template-lang": the template is written in another language (Pug);
     * "template-src": the template lives in another file;
     * "unparsed-expression": one template expression could not be parsed.
     */
    reason: "template-lang" | "template-src" | "unparsed-expression";
    /** 1-based line in the .vue file: the template's first line, or the expression's. */
    line: number;
    /** "template-lang": the template's `lang` (e.g. "pug"). */
    lang?: string;
    /** "template-src": the template file, as the `src` attribute names it. */
    src?: string;
    /** "unparsed-expression": where the expression sits, as on ParsedTemplateRef. */
    kind?: ParsedTemplateRef["kind"];
    /**
     * Script names it may use. For a whole template: everything a template can
     * reach. For an expression: the identifiers in its text that resolve to the
     * script. May be empty.
     */
    candidates: ParsedRefTarget[];
}
export interface ParsedFile {
    path: string;
    language: "typescript" | "tsx" | "python" | "javascript" | "jsx" | "vue" | "c" | "cpp";
    loc: number;
    functions: ParsedFunction[];
    /** How far the file's function scopes, named or anonymous, are over complexity 10, summed (docs/complexity.md). Set by every parseFile. */
    excess?: number;
    classes: ParsedClass[];
    imports: ParsedImport[];
    exports: ParsedExport[];
    constants?: ParsedConstant[];
    /** Vue only: script names the template uses (see ParsedTemplateRef). */
    templateRefs?: ParsedTemplateRef[];
    /** Vue only: template parts the parser could not read (see ParsedUnverifiedTemplateRefs). */
    unverifiedTemplateRefs?: ParsedUnverifiedTemplateRefs[];
    /**
     * C and C++ only: the grammar could not read the file as written, so it was
     * read again with macros blanked and one branch of each conditional (see
     * c-cpp-macros.ts), and this is what that read found. It rests on guesses
     * about what macros expand to: a consumer must treat a call or reference
     * read from it as a candidate, never as exact, and expect some to be
     * missing (the blanked branches' code is not in the tree onTree receives,
     * and that tree's `hasError` can be false). Check `recovered || hasError`.
     */
    recovered?: boolean;
    /**
     * C and C++ only, with `recovered`: the one-based lines whose text the
     * rewrite changed (a macro blanked, a branch or directive read past). Every
     * other line holds the text as written. That is all it promises: how a call
     * on an untouched line is read can still depend on rewritten lines (its
     * enclosing class or function may open on one) and on errors the recovered
     * tree still holds, so what is read there stays a candidate, as `recovered`
     * says. A consumer that draws more from untouched lines should measure it.
     */
    rewrittenLines?: number[];
}
//# sourceMappingURL=types.d.ts.map