import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isTestFile, walkFiles } from "../src/file-walker.js";
import { detectModules } from "../src/module-detector.js";
import { parseFile } from "../src/tree-sitter.js";

const FIXTURES_DIR = path.resolve(__dirname, "fixtures");

describe("tree-sitter parser", () => {
	describe("simple-module", () => {
		const simpleDir = path.join(FIXTURES_DIR, "simple-module");

		it("parses helpers.ts — exported functions + arrow functions", () => {
			const result = parseFile(
				path.join(simpleDir, "src/utils/helpers.ts"),
				"src/utils/helpers.ts",
			);

			expect(result.language).toBe("typescript");
			expect(result.loc).toBeGreaterThan(0);

			// Should find: add, multiply, privateHelper, fetchData
			expect(result.functions).toHaveLength(4);

			const add = result.functions.find((f) => f.name === "add");
			expect(add).toBeDefined();
			expect(add!.isExported).toBe(true);
			expect(add!.isAsync).toBe(false);
			expect(add!.complexity).toBe(1); // no branches
			expect(add!.bodyHash).toMatch(/^[0-9a-f]{16}$/);
			expect(add!.paramCount).toBe(2);

			const multiply = result.functions.find((f) => f.name === "multiply");
			expect(multiply).toBeDefined();
			expect(multiply!.isExported).toBe(true);
			expect(multiply!.bodyHash).toMatch(/^[0-9a-f]{16}$/);
			expect(multiply!.paramCount).toBe(2);

			const privateHelper = result.functions.find(
				(f) => f.name === "privateHelper",
			);
			expect(privateHelper).toBeDefined();
			expect(privateHelper!.isExported).toBe(false);
			expect(privateHelper!.bodyHash).toMatch(/^[0-9a-f]{16}$/);
			expect(privateHelper!.paramCount).toBe(1);

			const fetchData = result.functions.find((f) => f.name === "fetchData");
			expect(fetchData).toBeDefined();
			expect(fetchData!.isAsync).toBe(true);
			expect(fetchData!.isExported).toBe(true);
			expect(fetchData!.bodyHash).toMatch(/^[0-9a-f]{16}$/);
			expect(fetchData!.paramCount).toBe(1);
		});

		it("parses User.ts — classes with methods", () => {
			const result = parseFile(
				path.join(simpleDir, "src/models/User.ts"),
				"src/models/User.ts",
			);

			expect(result.classes).toHaveLength(1);
			const user = result.classes[0];
			expect(user.name).toBe("User");
			expect(user.isExported).toBe(true);
			expect(user.methods).toContain("greet");
			expect(user.methods).toContain("save");
			expect(user.methods).toContain("constructor");

			// Class-level metrics
			expect(user.loc).toBeGreaterThan(0);
			expect(user.complexity).toBeGreaterThanOrEqual(3);

			// Methods should also appear as functions with className
			const greet = result.functions.find((f) => f.name === "greet");
			expect(greet).toBeDefined();
			expect(greet!.className).toBe("User");
			expect(greet!.bodyHash).toMatch(/^[0-9a-f]{16}$/);
			expect(greet!.paramCount).toBe(0);

			const save = result.functions.find((f) => f.name === "save");
			expect(save).toBeDefined();
			expect(save!.isAsync).toBe(true);
			expect(save!.className).toBe("User");
			expect(typeof save!.bodyHash).toBe("string");
			expect(save!.paramCount).toBe(0);

			// Should have UserInput type export
			const typeExport = result.exports.find((e) => e.name === "UserInput");
			expect(typeExport).toBeDefined();
			expect(typeExport!.kind).toBe("type");
		});

		it("parses index.ts — imports and default export", () => {
			const result = parseFile(
				path.join(simpleDir, "src/index.ts"),
				"src/index.ts",
			);

			expect(result.imports).toHaveLength(1);
			expect(result.imports[0].source).toBe("./utils/helpers");
			expect(result.imports[0].symbols).toContain("add");
			expect(result.imports[0].symbols).toContain("multiply");

			const defaultExport = result.exports.find((e) => e.isDefault);
			expect(defaultExport).toBeDefined();
		});
	});

	describe("complex-module", () => {
		const complexDir = path.join(FIXTURES_DIR, "complex-module");

		it("computes cyclomatic complexity for processor.ts", () => {
			const result = parseFile(
				path.join(complexDir, "src/services/processor.ts"),
				"src/services/processor.ts",
			);

			const processItems = result.functions.find(
				(f) => f.name === "processItems",
			);
			expect(processItems).toBeDefined();
			expect(processItems!.complexity).toBeGreaterThan(5);
			expect(processItems!.isAsync).toBe(true);
			expect(processItems!.isExported).toBe(true);

			const transform = result.functions.find((f) => f.name === "transform");
			expect(transform).toBeDefined();
			expect(transform!.complexity).toBe(1); // no branches
		});

		it("detects re-exports", () => {
			const result = parseFile(
				path.join(complexDir, "src/re-exports.ts"),
				"src/re-exports.ts",
			);

			const reExports = result.exports.filter((e) => e.kind === "re-export");
			expect(reExports.length).toBeGreaterThanOrEqual(2);
			expect(reExports.some((e) => e.name === "processItems")).toBe(true);
			expect(reExports.some((e) => e.name === "transform")).toBe(true);
		});

		it("parses type exports", () => {
			const result = parseFile(
				path.join(complexDir, "src/types.ts"),
				"src/types.ts",
			);

			expect(
				result.exports.some((e) => e.name === "Config" && e.kind === "type"),
			).toBe(true);
			expect(
				result.exports.some(
					(e) => e.name === "ProcessResult" && e.kind === "type",
				),
			).toBe(true);
		});
	});
});

describe("JSDoc extraction", () => {
	const visionDocsDir = path.join(FIXTURES_DIR, "vision-docs");

	it("extracts JSDoc from regular functions", () => {
		const result = parseFile(
			path.join(visionDocsDir, "src/utils/helpers.ts"),
			"src/utils/helpers.ts",
		);

		const add = result.functions.find((f) => f.name === "add");
		expect(add).toBeDefined();
		expect(add!.jsdoc).toBe("Add two numbers together and return the sum.");
	});

	it("extracts JSDoc from arrow functions", () => {
		const result = parseFile(
			path.join(visionDocsDir, "src/utils/helpers.ts"),
			"src/utils/helpers.ts",
		);

		const multiply = result.functions.find((f) => f.name === "multiply");
		expect(multiply).toBeDefined();
		expect(multiply!.jsdoc).toBe("Multiply two numbers");
	});

	it("returns undefined for functions without JSDoc", () => {
		const result = parseFile(
			path.join(visionDocsDir, "src/utils/helpers.ts"),
			"src/utils/helpers.ts",
		);

		const privateHelper = result.functions.find(
			(f) => f.name === "privateHelper",
		);
		expect(privateHelper).toBeDefined();
		expect(privateHelper!.jsdoc).toBeUndefined();
	});

	it("handles multi-line JSDoc", () => {
		const result = parseFile(
			path.join(visionDocsDir, "src/utils/helpers.ts"),
			"src/utils/helpers.ts",
		);

		const fetchData = result.functions.find((f) => f.name === "fetchData");
		expect(fetchData).toBeDefined();
		expect(fetchData!.jsdoc).toContain("Fetch data from a remote URL");
		expect(fetchData!.jsdoc).toContain("router module");
	});
});

describe("file-walker", () => {
	it("walks simple-module and finds .ts files", () => {
		const simpleDir = path.join(FIXTURES_DIR, "simple-module");
		const files = walkFiles(simpleDir);

		expect(files.length).toBe(3);
		expect(files.every((f) => f.relativePath.endsWith(".ts"))).toBe(true);
		expect(files.some((f) => f.relativePath.includes("helpers.ts"))).toBe(true);
		expect(files.some((f) => f.relativePath.includes("User.ts"))).toBe(true);
	});

	it("walks complex-module and finds .ts files", () => {
		const complexDir = path.join(FIXTURES_DIR, "complex-module");
		const files = walkFiles(complexDir);

		expect(files.length).toBe(4);
		expect(files.every((f) => f.relativePath.endsWith(".ts"))).toBe(true);
	});

	it("records forward-slash paths on every OS", () => {
		// Breaks on Windows (the windows CI job) if relativePath keeps native
		// separators: a file under __tests__/ stops counting as a test, and no
		// import downstream resolves to "src\engine\physics.ts".
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "walk-sep-"));
		try {
			for (const file of [
				"src/engine/physics.ts",
				"src/__tests__/helpers.ts",
			]) {
				fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
				fs.writeFileSync(path.join(dir, file), "export const x = 1;\n");
			}

			const files = walkFiles(dir)
				.map((f) => f.relativePath)
				.sort();
			expect(files).toEqual([
				"src/__tests__/helpers.ts",
				"src/engine/physics.ts",
			]);
			expect(files.filter(isTestFile)).toEqual(["src/__tests__/helpers.ts"]);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
	it("walks .mts and .cts files and parses them as TypeScript", () => {
		// Breaks if the walker drops ES/CommonJS-module TypeScript again: a
		// `vite.config.mts` would then be invisible, and every helper it
		// imports would look unused.
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "walk-mts-"));
		try {
			fs.writeFileSync(
				path.join(dir, "vite.config.mts"),
				'import { emit } from "./plugin";\nexport function config(): string {\n  return emit();\n}\n',
			);
			fs.writeFileSync(
				path.join(dir, "legacy.cts"),
				"export function old(): number {\n  return 1;\n}\n",
			);
			fs.writeFileSync(
				path.join(dir, "plugin.ts"),
				'export function emit(): string {\n  return "";\n}\n',
			);

			const files = walkFiles(dir)
				.map((f) => f.relativePath)
				.sort();
			expect(files).toEqual(["legacy.cts", "plugin.ts", "vite.config.mts"]);

			const parsed = parseFile(
				path.join(dir, "vite.config.mts"),
				"vite.config.mts",
			);
			expect(parsed.language).toBe("typescript");
			expect(parsed.functions.map((f) => f.name)).toEqual(["config"]);
			expect(parsed.imports.map((i) => i.source)).toEqual(["./plugin"]);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("dynamic import extraction", () => {
	const fixtureFile = path.join(
		FIXTURES_DIR,
		"dynamic-import-patterns/dynamic-imports.ts",
	);

	it("extracts destructured dynamic imports: const { a, b } = await import(...)", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		const destructured = result.imports.find(
			(i) => i.source === "./destructured-module.js",
		);
		expect(destructured).toBeDefined();
		expect(destructured!.symbols).toEqual(["a", "b"]);
		expect(destructured!.isNamespace).toBe(false);
		expect(destructured!.isDefault).toBe(false);
	});

	it("extracts namespace dynamic imports: const mod = await import(...)", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		const namespace = result.imports.find(
			(i) => i.source === "./namespace-module.js",
		);
		expect(namespace).toBeDefined();
		expect(namespace!.symbols).toEqual(["mod"]);
		expect(namespace!.isNamespace).toBe(true);
	});

	it("extracts aliased destructured dynamic imports: const { Foo: bar } = await import(...)", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		const aliased = result.imports.find(
			(i) => i.source === "./aliased-module.js",
		);
		expect(aliased).toBeDefined();
		expect(aliased!.symbols).toEqual(["bar"]);
		expect(aliased!.aliases).toEqual([{ local: "bar", original: "Foo" }]);
	});

	it("skips bare dynamic imports with no assignment", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		const bare = result.imports.find((i) => i.source === "./bare-module.js");
		expect(bare).toBeUndefined();
	});

	it("preserves static imports alongside dynamic imports", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		const staticImport = result.imports.find(
			(i) => i.source === "./static-module.js",
		);
		expect(staticImport).toBeDefined();
		expect(staticImport!.symbols).toEqual(["staticFn"]);
	});

	it("produces entries for both static and dynamic imports in same file", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		// 1 static + 5 dynamic (destructured, namespace, aliased, inner, multi) = 6 total
		expect(result.imports).toHaveLength(6);
	});

	it("captures dynamic imports inside function bodies", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		const inner = result.imports.find((i) => i.source === "./inner-module.js");
		expect(inner).toBeDefined();
		expect(inner!.symbols).toEqual(["inner"]);
		expect(inner!.isNamespace).toBe(false);
	});

	it("captures multiple destructured symbols from dynamic import", () => {
		const result = parseFile(fixtureFile, "dynamic-imports.ts");

		const multi = result.imports.find((i) => i.source === "./multi-module.js");
		expect(multi).toBeDefined();
		expect(multi!.symbols).toEqual(["x", "y", "z"]);
	});
});

describe("module-detector", () => {
	it("detects modules from parsed files", () => {
		const simpleDir = path.join(FIXTURES_DIR, "simple-module");
		const files = walkFiles(simpleDir);
		const parsedFiles = files.map((f) =>
			parseFile(f.absolutePath, f.relativePath),
		);
		const modules = detectModules(parsedFiles, "test-repo");

		expect(modules.length).toBe(3);
		expect(modules.some((m) => m.name === "utils")).toBe(true);
		expect(modules.some((m) => m.name === "models")).toBe(true);
		expect(modules.some((m) => m.name === "root")).toBe(true);

		const utils = modules.find((m) => m.name === "utils")!;
		expect(utils.files).toHaveLength(1);
		expect(utils.loc).toBeGreaterThan(0);
	});
});

describe("default-exported declarations", () => {
	it("marks `export default function` and `export default class` as default exports", () => {
		// Breaks if a default-exported declaration is reported as a named export:
		// an importer uses it under any local name, so its own name may appear
		// nowhere else, and dead-code analysis must know it's the default.
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "default-exports-"));
		try {
			const file = path.join(dir, "page.tsx");
			fs.writeFileSync(
				file,
				[
					"export default function HomePage() {",
					"  return null;",
					"}",
					"export function helper() {",
					"  return 1;",
					"}",
					"export default class Store {}",
				].join("\n"),
			);
			const parsed = parseFile(file, "page.tsx");
			expect(parsed.exports).toEqual([
				{ name: "HomePage", kind: "function", isDefault: true },
				{ name: "helper", kind: "function", isDefault: false },
				{ name: "Store", kind: "class", isDefault: true },
			]);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("re-exports", () => {
	const parseLines = (lines: string[]) => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "re-exports-"));
		try {
			const file = path.join(dir, "index.ts");
			fs.writeFileSync(file, lines.join("\n"));
			return parseFile(file, "index.ts");
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	};

	it("exports a renamed re-export under its new name, and imports the original", () => {
		// Breaks if `export { default as Button }` is recorded as an export named
		// default: an importer asks this file for Button, which it then lacks.
		const parsed = parseLines([
			"export { default as Button } from './Button';",
			"export { a, b as c } from './ab';",
		]);
		expect(parsed.exports).toEqual([
			{ name: "Button", kind: "re-export", isDefault: false },
			{ name: "a", kind: "re-export", isDefault: false },
			{ name: "c", kind: "re-export", isDefault: false },
		]);
		expect(parsed.imports).toEqual([
			{
				source: "./Button",
				symbols: ["default"],
				isDefault: false,
				isNamespace: false,
				line: 1,
			},
			{
				source: "./ab",
				symbols: ["a", "b"],
				isDefault: false,
				isNamespace: false,
				line: 2,
			},
		]);
	});

	it("records `export * as ns` as an export named ns over a namespace import", () => {
		// Breaks if `export * as ns` records nothing (its `*` sits inside
		// namespace_export), or reads as `export *`, which re-exports every name.
		const parsed = parseLines([
			"export * as ns from './x';",
			"export * from './all';",
		]);
		expect(parsed.exports).toEqual([
			{ name: "ns", kind: "re-export", isDefault: false },
		]);
		expect(parsed.imports).toEqual([
			{
				source: "./x",
				symbols: ["ns"],
				isDefault: false,
				isNamespace: true,
				line: 1,
			},
			{
				source: "./all",
				symbols: ["*"],
				isDefault: false,
				isNamespace: true,
				line: 2,
			},
		]);
	});
});

describe("class heads", () => {
	it("reads extends, implements and decorators, cutting a long decorator to 500 characters", () => {
		// Breaks if a class loses its extends, its implements or its decorators
		// (an exported class's sit on its export statement, in order), or a long
		// decorator is cut anywhere but 497 characters plus "...".
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "class-heads-"));
		try {
			const file = path.join(dir, "service.ts");
			fs.writeFileSync(
				file,
				[
					"interface A {}",
					"interface B<T> {}",
					"class Base {}",
					"@Injectable()",
					`@Meta("${"x".repeat(600)}")`,
					"export class Service extends Base implements A, B<string> {}",
					"@Own()",
					"class Local extends Base {}",
				].join("\n"),
			);
			const parsed = parseFile(file, "service.ts");
			const service = parsed.classes.find((c) => c.name === "Service");
			expect(service).toMatchObject({
				isExported: true,
				extends: "Base",
				implements: ["A", "B<string>"],
			});
			expect(service?.decorators?.[0]).toBe("@Injectable()");
			expect(service?.decorators?.[1]).toHaveLength(500);
			expect(service?.decorators?.[1]).toMatch(/^@Meta\("x+\.\.\.$/);
			const local = parsed.classes.find((c) => c.name === "Local");
			expect(local).toMatchObject({
				isExported: false,
				extends: "Base",
				implements: undefined,
				decorators: ["@Own()"],
			});
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("source offsets", () => {
	it("gives each function's UTF-16 span and starts a binding at its declarator", () => {
		// Breaks if an offset moves (node vs declarator, holder vs value) or counts
		// bytes instead of UTF-16 units (the first line has multi-byte characters
		// and a surrogate pair), or a second declarator starts on the first's line.
		const source = [
			"// Prefix: naïve café — ✓ 😀",
			"export function decl(a) {",
			"\treturn a;",
			"}",
			"class C {",
			"\tfield = (x) => x;",
			"}",
			"const arrow = (a) => a + 1;",
			"export const fx = function (a) {",
			"\treturn a;",
			"};",
			"const one = () => 1,",
			"\ttwo = () => 2;",
		].join("\n");
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "source-offsets-"));
		try {
			const file = path.join(dir, "lib.ts");
			fs.writeFileSync(file, source);
			const parsed = parseFile(file, "lib.ts");
			expect(
				parsed.functions.map((f) => [
					f.name,
					f.lineStart,
					f.lineEnd,
					source.slice(f.sourceStart, f.sourceEnd),
				]),
			).toEqual([
				["decl", 2, 4, "function decl(a) {\n\treturn a;\n}"],
				["field", 6, 6, "field = (x) => x"],
				["arrow", 8, 8, "arrow = (a) => a + 1"],
				["fx", 9, 11, "fx = function (a) {\n\treturn a;\n}"],
				["one", 12, 12, "one = () => 1"],
				["two", 13, 13, "two = () => 2"],
			]);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("function expressions held by variables", () => {
	it("extracts direct function bindings without duplicate constants or destructuring patterns", () => {
		// Breaks if a variable holding a function expression isn't a function: its
		// calls go unattributed and its callers' edges have nowhere to land.
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "function-expressions-"));
		try {
			const file = path.join(dir, "lib.js");
			fs.writeFileSync(
				file,
				[
					"const plain = function (a, b) {",
					"  return a + b;",
					"};",
					"export const loader = async function load(importer) {",
					"  return importer();",
					"};",
					"(function ($) {",
					"  var formatName = function (name) { return name; };",
					"  var wrap = function () { var inner = function () {}; return inner; };",
					"})(jQuery);",
					"const handlers = register(function () {});",
					"const { tag = 'fallback' } = function () {};",
					"const limit = 5;",
				].join("\n"),
			);
			const parsed = parseFile(file, "lib.js");
			const fns = parsed.functions.map((f) => ({
				name: f.name,
				lines: `${f.lineStart}-${f.lineEnd}`,
				exported: f.isExported,
				async: f.isAsync,
				params: f.paramCount,
			}));
			expect(fns).toEqual([
				{
					name: "plain",
					lines: "1-3",
					exported: false,
					async: false,
					params: 2,
				},
				{
					name: "loader",
					lines: "4-6",
					exported: true,
					async: true,
					params: 1,
				},
				// formatName, wrap and inner, function expressions inside the IIFE, aren't
				// listed: no listed function holds them to tell them apart from another
				// binding of their name, so outside one function expressions stay at
				// module scope (however deep they sit).
			]);
			expect(parsed.functions[1].signature).toBe(
				"async const loader = function (importer)",
			);
			expect(parsed.exports).toContainEqual({
				name: "loader",
				kind: "function",
				isDefault: false,
			});
			expect(parsed.constants.map((constant) => constant.name)).toEqual([
				"handlers",
				"limit",
			]);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("functions nested in other functions", () => {
	it("names a Vue Options member as the owner of the functions it declares", () => {
		// Breaks if owners are named before the Vue step adds Options members:
		// each method's `helper` would then be one unqualified function.
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nested-vue-"));
		try {
			const file = path.join(dir, "Widget.vue");
			fs.writeFileSync(
				file,
				[
					"<template><div /></template>",
					"<script>",
					"export default {",
					"  methods: {",
					"    one() { const helper = () => 1; return helper(); },",
					"    two() { const helper = () => 2; return helper(); },",
					"  },",
					"};",
					"</script>",
				].join("\n"),
			);
			const parsed = parseFile(file, "Widget.vue");
			const owners = parsed.functions
				.filter((f) => f.name === "helper")
				.map((f) => f.owner)
				.sort();
			expect(owners).toEqual(["Widget.one", "Widget.two"]);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});

	it("extracts them wherever they're declared and names the function each sits in", () => {
		// Breaks if a named function inside an exported function or a method is
		// missed (its calls then land on its owner, a hop too close) or if a
		// nested function loses its owner (two of one name become one function).
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nested-functions-"));
		try {
			const file = path.join(dir, "server.ts");
			fs.writeFileSync(
				file,
				[
					"export function instrumentServer() {",
					"  function wrapHandler() { return mapErrors(); }",
					"  const mapErrors = () => 1;",
					"  return wrapHandler;",
					"}",
					"export const startServer = async () => {",
					"  const createServer = function () {",
					"    function inner() {}",
					"    return inner;",
					"  };",
					"  return createServer();",
					"};",
					"function local() { const helper = function () {}; return helper; }",
					"export class Api {",
					"  handle() { const check = () => true; return check(); }",
					"  field = () => { function deep() {} return deep; };",
					"}",
					"export default function () { function fromDefault() {} return fromDefault; }",
					"function outer() {",
					"  class Local { run() { const step = () => 0; return step(); } }",
					"  return new Local();",
					"}",
					"export async function* pages() { function* page() {} yield* page(); }",
					"export namespace Ns { export function member() {} }",
					"function one() { function helper() {} return helper; }",
					"function two() { function helper() {} return helper; }",
					"const rows = function* () {};",
				].join("\n"),
			);
			const parsed = parseFile(file, "server.ts");
			const shape = parsed.functions
				.map((f) => ({
					fn: f.className ? `${f.className}.${f.name}` : f.name,
					owner: f.owner,
					exported: f.isExported,
				}))
				.sort((a, b) => {
					const x = `${a.fn} ${a.owner}`;
					const y = `${b.fn} ${b.owner}`;
					return x < y ? -1 : x > y ? 1 : 0;
				});
			expect(shape).toEqual([
				{ fn: "Api.field", owner: undefined, exported: false },
				{ fn: "Api.handle", owner: undefined, exported: false },
				{ fn: "Local.run", owner: "outer", exported: false },
				{ fn: "check", owner: "Api.handle", exported: false },
				{ fn: "createServer", owner: "startServer", exported: false },
				{ fn: "deep", owner: "Api.field", exported: false },
				{ fn: "fromDefault", owner: undefined, exported: false },
				{ fn: "helper", owner: "local", exported: false },
				// One name in two functions: two functions, told apart by their owner
				{ fn: "helper", owner: "one", exported: false },
				{ fn: "helper", owner: "two", exported: false },
				{ fn: "inner", owner: "startServer.createServer", exported: false },
				{ fn: "instrumentServer", owner: undefined, exported: true },
				{ fn: "local", owner: undefined, exported: false },
				{ fn: "mapErrors", owner: "instrumentServer", exported: false },
				{ fn: "one", owner: undefined, exported: false },
				{ fn: "outer", owner: undefined, exported: false },
				{ fn: "page", owner: "pages", exported: false },
				{ fn: "pages", owner: undefined, exported: true },
				{ fn: "rows", owner: undefined, exported: false },
				{ fn: "startServer", owner: undefined, exported: true },
				{ fn: "step", owner: "outer.Local.run", exported: false },
				{ fn: "two", owner: undefined, exported: false },
				{ fn: "wrapHandler", owner: "instrumentServer", exported: false },
			]);
			expect(parsed.functions.find((f) => f.name === "pages")?.signature).toBe(
				"async function* pages()",
			);
			expect(parsed.functions.find((f) => f.name === "rows")?.signature).toBe(
				"const rows = function* ()",
			);
			// A namespace's members are its own, never the file's exports
			expect(parsed.exports.map((e) => e.name)).not.toContain("member");
			// Nested functions are neither exports nor duplicated classes.
			const nested = new Set(shape.filter((s) => s.owner).map((s) => s.fn));
			expect(parsed.exports.filter((e) => nested.has(e.name))).toEqual([]);
			expect(parsed.classes.map((c) => c.name).sort()).toEqual([
				"Api",
				"Local",
			]);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});
