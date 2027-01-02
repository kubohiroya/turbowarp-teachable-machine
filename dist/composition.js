//#region src/class-aliases.ts
function requireLabel(value) {
	if (typeof value !== "string" || !value.trim()) throw new Error("TM: Class names and aliases must be non-empty strings.");
	return value;
}
var ClassAliasMap = class ClassAliasMap {
	aliases = /* @__PURE__ */ new Map();
	constructor(input = {}) {
		if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("TM: Class aliases must be an object.");
		const names = new Set(Object.keys(input).map(requireLabel));
		for (const [canonical, aliases] of Object.entries(input)) {
			if (!Array.isArray(aliases)) throw new Error("TM: Class aliases must be arrays.");
			for (const candidate of aliases) {
				const alias = requireLabel(candidate);
				if (alias === canonical) continue;
				if (names.has(alias) || this.aliases.has(alias) && this.aliases.get(alias) !== canonical) throw new Error("TM: Conflicting class alias: " + alias);
				this.aliases.set(alias, canonical);
			}
		}
	}
	resolve(name) {
		return this.aliases.get(name) ?? name;
	}
	get empty() {
		return this.aliases.size === 0;
	}
	toConfig() {
		const groups = /* @__PURE__ */ new Map();
		for (const [alias, canonical] of this.aliases) {
			if (!groups.has(canonical)) groups.set(canonical, []);
			groups.get(canonical).push(alias);
		}
		return Object.fromEntries([...groups].map(([canonical, aliases]) => [canonical, [...aliases]]));
	}
	add(canonical, alias) {
		requireLabel(canonical);
		requireLabel(alias);
		const config = this.toConfig();
		return new ClassAliasMap({
			...config,
			[canonical]: [...Object.hasOwn(config, canonical) ? config[canonical] : [], alias]
		});
	}
	remove(canonical, alias) {
		requireLabel(canonical);
		requireLabel(alias);
		return new ClassAliasMap(Object.fromEntries(Object.entries(this.toConfig()).map(([name, aliases]) => [name, name === canonical ? aliases.filter((value) => value !== alias) : aliases])));
	}
	equals(other) {
		return this.aliases.size === other.aliases.size && [...this.aliases].every(([alias, canonical]) => other.aliases.get(alias) === canonical);
	}
	validateLabels(labels) {
		if (this.empty) return;
		const seen = /* @__PURE__ */ new Map();
		for (const raw of labels) {
			const canonical = this.resolve(raw);
			if (seen.has(canonical) && seen.get(canonical) !== raw) throw new Error("TM: Multiple model classes resolve to the same class: " + canonical);
			seen.set(canonical, raw);
		}
	}
};
//#endregion
//#region src/compute-backend.ts
/**
* Compute backend negotiation for the reviewed TensorFlow.js runtime.
*
* TensorFlow.js binds every tensor to the backend that was active when the
* tensor was created, so the backend has to be settled before a Teachable
* Machine model is loaded. This module keeps the ordering and fallback rules
* free of any TensorFlow.js or DOM dependency so they stay testable.
*/
var COMPUTE_MODES = [
	"auto",
	"webgpu",
	"webgl",
	"wasm",
	"cpu"
];
Object.freeze([
	"webgpu",
	"webgl",
	"wasm",
	"cpu"
]);
var COMPUTE_MODE_ALIASES = Object.freeze({
	auto: "auto",
	automatic: "auto",
	default: "auto",
	fastest: "auto",
	自動: "auto",
	おまかせ: "auto",
	webgpu: "webgpu",
	gpu: "webgpu",
	webgl: "webgl",
	wasm: "wasm",
	webassembly: "wasm",
	simd: "wasm",
	cpu: "cpu",
	javascript: "cpu"
});
function normalizeComputeMode(value, fallback = "auto") {
	const text = String(value ?? "").trim().toLowerCase();
	if (text === "") return fallback;
	return COMPUTE_MODE_ALIASES[text] ?? fallback;
}
function requireComputeMode(value) {
	const text = String(value ?? "").trim().toLowerCase();
	const mode = text === "" ? void 0 : COMPUTE_MODE_ALIASES[text];
	if (!mode) throw new TypeError(`TM: Unknown compute mode: ${String(value)}`);
	return mode;
}
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-runtime-adapter@0.8.2/node_modules/@kubohiroya/turbowarp-runtime-adapter/dist/extension.js
var isJapanese = ({ translate }) => /^ja(?:-|$)/i.test(translate?.language ?? "");
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-runtime-adapter@0.8.2/node_modules/@kubohiroya/turbowarp-runtime-adapter/dist/palette.js
/** The palette of an extension: headings, and a button for the less common blocks. No DOM and no VM. */
/** The method of the extension that the button calls. TurboWarp looks it up by name on the extension. */
var PALETTE_BUTTON_METHOD = "toggleMoreBlocks";
/**
* Puts the blocks that `getInfo` offers under headings. Every block given comes back once, also those that the palette
* does not show: the VM learns the blocks of saved projects from here, so they are declared with `hideFromPalette`.
* That is so for the sections with `more` until `showsMore`, and always for a block that is in no section.
*/
function arrangePalette(scratch, sections, blocks, showsMore) {
	const { LABEL, BUTTON } = scratch.BlockType;
	const text = (en, ja) => isJapanese(scratch) ? ja : scratch.translate(en);
	const members = ({ opcodes }) => opcodes.flatMap((opcode) => blocks.filter((block) => block.opcode === opcode));
	const list = (more) => sections.filter((section) => Boolean(section.more) === more).flatMap((section) => {
		const found = members(section);
		return found.length === 0 ? [] : [...LABEL ? [{
			blockType: LABEL,
			text: text(section.label, section.labelJa)
		}] : [], ...found];
	});
	const common = list(false);
	const others = list(true);
	const hide = (entries) => entries.filter(({ opcode }) => opcode !== void 0).map((block) => ({
		...block,
		hideFromPalette: true
	}));
	const listed = new Set(sections.flatMap(({ opcodes }) => opcodes));
	const unlisted = hide(blocks.filter(({ opcode }) => opcode !== void 0 && !listed.has(opcode)));
	if (!BUTTON || others.length === 0) return [
		...common,
		...others,
		...unlisted
	];
	const button = {
		blockType: BUTTON,
		func: PALETTE_BUTTON_METHOD,
		text: showsMore ? text("Hide more blocks", "詳しいブロックを隠す") : text("Show more blocks", "詳しいブロックを表示")
	};
	return [
		...common,
		button,
		...showsMore ? others : hide(others),
		...unlisted
	];
}
/** The palette of one extension, which remembers whether it shows more blocks until the page is closed. */
function createPalette(extensionId, sections) {
	let showsMore = false;
	return {
		arrange: (scratch, blocks) => arrangePalette(scratch, sections, blocks, showsMore),
		toggleMore(manager) {
			showsMore = !showsMore;
			manager?.refreshBlocks?.(extensionId)?.catch(() => void 0);
		}
	};
}
//#endregion
//#region src/palette.ts
/** What the palette shows, in order. `satisfies` keeps the bundled package out of the published types. */
var PALETTE = [
	{
		label: "Prepare",
		labelJa: "準備する",
		opcodes: [
			"setRecognitionMode",
			"setModelURL",
			"loadModel",
			"startCamera",
			"stopCamera"
		]
	},
	{
		label: "Recognize",
		labelJa: "認識する",
		opcodes: [
			"startRecognition",
			"stopRecognition",
			"currentPoseReporter",
			"scoreReporter",
			"poseScoreReporter",
			"isPose"
		]
	},
	{
		label: "Camera picture",
		labelJa: "カメラの映像",
		opcodes: [
			"showPreview",
			"hidePreview",
			"setPreviewOpacity"
		]
	},
	{
		label: "When something goes wrong",
		labelJa: "うまくいかないとき",
		opcodes: ["lastErrorReporter"]
	},
	{
		label: "Check the state",
		labelJa: "状態を調べる",
		more: true,
		opcodes: [
			"isModelLoaded",
			"isCameraRunning",
			"isRecognizing",
			"isPreviewVisible",
			"isPoseWithThreshold",
			"recognitionModeReporter"
		]
	},
	{
		label: "Choose a camera",
		labelJa: "カメラを選ぶ",
		more: true,
		opcodes: [
			"refreshCameraList",
			"setCameraSelection",
			"cameraCountReporter",
			"cameraDeviceIdReporter",
			"cameraDeviceNameReporter"
		]
	},
	{
		label: "Position and mirroring",
		labelJa: "映像の位置と左右反転",
		more: true,
		opcodes: [
			"setPreviewPosition",
			"setPreviewMirroring",
			"previewMirroringReporter",
			"setRecognitionMirroring",
			"recognitionMirroringReporter"
		]
	},
	{
		label: "Pose skeleton",
		labelJa: "骨格の表示",
		more: true,
		opcodes: [
			"setPoseOverlayVisibility",
			"isPoseOverlayVisible",
			"setPoseJointStyle",
			"setPoseBoneStyle",
			"setPoseOverlayMinimumConfidence",
			"setPoseConfidenceScaling"
		]
	},
	{
		label: "Accumulated pose",
		labelJa: "ポーズの累積判定",
		more: true,
		opcodes: [
			"setAccumulatedPoseParameters",
			"setAccumulatedPoseThreshold",
			"resetAccumulatedPose",
			"accumulatedPoseReporter",
			"accumulatedScoreReporter",
			"accumulatedPoseScoreReporter"
		]
	},
	{
		label: "Other names for labels",
		labelJa: "ラベルの別名",
		more: true,
		opcodes: [
			"addClassAlias",
			"removeClassAlias",
			"clearClassAliases"
		]
	},
	{
		label: "Speed and version",
		labelJa: "計算方法・所要時間・版",
		more: true,
		opcodes: [
			"setComputeMode",
			"computeModeReporter",
			"computeBackendReporter",
			"cameraMsReporter",
			"modelLoadMsReporter",
			"firstRecognitionMsReporter",
			"versionReporter"
		]
	}
];
//#endregion
//#region src/config.ts
var extensionConfig = {
	id: "kubohiroyatm",
	slug: "teachable-machine",
	name: "Teachable Machine",
	description: "Use Teachable Machine pose, image, or audio models for recognition in TurboWarp.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	unsandboxed: true,
	blockIconURI: `data:image/svg+xml,${encodeURIComponent("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\"><circle cx=\"24\" cy=\"15\" r=\"4\" fill=\"#4C97FF\"/><path d=\"M24 20v10M24 23l-7 4M24 23l7 4M24 30l-5 9M24 30l5 9\" fill=\"none\" stroke=\"#4C97FF\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M9 15V9h6M39 15V9h-6M9 33v6h6M39 33v6h-6\" fill=\"none\" stroke=\"#59C059\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>")}`
};
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/fixed-input-schema.js
var numberToken = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/u;
var invalidNumber = Object.freeze({
	kind: "invalid",
	code: "fixed-number-input-invalid"
});
/**
* Parse a NEW numeric draft according to NP-finite-new-input-v1.
* Never apply this to opening/no-op raw values or use it as an owner validator.
* Keep the validated token so negative zero, precision and exponent spelling survive.
*/
function parseFixedNumberInput(input) {
	if (typeof input === "number") {
		if (!Number.isFinite(input)) return invalidNumber;
		return Object.freeze({
			kind: "valid",
			token: Object.is(input, -0) ? "-0" : String(input),
			value: input
		});
	}
	if (typeof input !== "string") return invalidNumber;
	const token = input.trim();
	if (!numberToken.test(token)) return invalidNumber;
	const value = Number(token);
	return Number.isFinite(value) ? Object.freeze({
		kind: "valid",
		token,
		value
	}) : invalidNumber;
}
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/fixed-input-bindings.js
/** Reads a saved number. Spellings such as `001` are projections only; blank and nonfinite text throws. */
function readFixedNumber(value) {
	if (typeof value !== "string" && typeof value !== "number" || typeof value === "string" && value.trim() === "") throw new TypeError("Invalid numeric projection.");
	const number = Number(value);
	if (!Number.isFinite(number)) throw new TypeError("Invalid numeric projection.");
	return number;
}
var validateCandidate = ({ argument, validate }, accepts) => (candidate, _context, snapshot) => {
	try {
		if (accepts(candidate) && (!validate || validate(candidate, snapshot))) return [];
	} catch (_a) {}
	return [{
		path: argument,
		message: "Check this value before saving."
	}];
};
var labelled = ({ label, help }) => ({
	...label === void 0 ? {} : { label },
	...help === void 0 ? {} : { help }
});
/** A number input: old spellings are shown, and only a strict new number is written. */
function fixedNumberBinding(options) {
	return {
		argument: options.argument,
		schemaBundle: options.schemaBundle,
		control: {
			kind: "number",
			...labelled(options)
		},
		read: readFixedNumber,
		encode(value) {
			const parsed = parseFixedNumberInput(value);
			if (parsed.kind !== "valid") throw new TypeError("Invalid new number.");
			return parsed.token;
		},
		validateCandidate: validateCandidate(options, (candidate) => {
			readFixedNumber(candidate);
			return true;
		})
	};
}
/** A closed list of values. An unknown saved value is shown as it is until a choice replaces it. */
function fixedChoiceBinding(options) {
	const { choices, normalize = (value) => value } = options;
	const known = (value) => choices.some((choice) => choice.value === value);
	return {
		argument: options.argument,
		schemaBundle: options.schemaBundle,
		control: {
			kind: "enum",
			...labelled(options),
			choices
		},
		read(value) {
			if (typeof value !== "string") throw new TypeError("Invalid string projection.");
			const choice = normalize(value);
			return known(choice) ? choice : value;
		},
		encode(value) {
			if (typeof value !== "string" || !known(value)) throw new TypeError("Invalid new enum value.");
			return value;
		},
		validateCandidate: validateCandidate(options, known)
	};
}
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/block-editor-registration.js
var methods = {
	fixedInputs: "registerFixedInputEditor",
	schemaBundles: "registerSchemaBundle",
	sourceEditors: "registerSourceEditor"
};
/** Registers at once, and again for each project until disposed. Kinds that the GUI lacks are left out. */
function startRegistration(scratch, runtime, definitions) {
	const { gui = {} } = scratch || {};
	const api = gui.blockEditors;
	if (!api || api.apiVersion !== 1) return void 0;
	const kinds = Object.keys(methods).filter((kind) => definitions[kind] && typeof api[methods[kind]] === "function");
	if (!kinds.length) return void 0;
	const events = runtime || {};
	const removers = [];
	let registered = false;
	let disposed = false;
	let between = false;
	const release = () => {
		registered = false;
		for (const remove of removers.splice(0).reverse()) remove();
	};
	const read = () => kinds.map((kind) => [methods[kind], definitions[kind]()]);
	const add = (groups) => {
		registered = true;
		try {
			for (const [method, group] of groups) for (const definition of group) {
				const remove = api[method](definition);
				if (typeof remove !== "function") throw new TypeError("Invalid block editor registration disposer.");
				removers.push(remove);
			}
		} catch (error) {
			release();
			throw error;
		}
	};
	const register = () => {
		if (!disposed && !registered) add(read());
	};
	const refresh = () => {
		if (disposed || between) return;
		const groups = read();
		release();
		add(groups);
	};
	const restore = () => {
		between = false;
		try {
			register();
		} catch (error) {
			console.error("Block editors were not registered again:", error);
		}
	};
	const suspend = () => {
		between = true;
		release();
	};
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		if (events.off) {
			events.off("RUNTIME_DISPOSED", suspend);
			events.off("PROJECT_LOADED", restore);
		}
		release();
	};
	try {
		register();
		if (events.on) {
			events.on("RUNTIME_DISPOSED", suspend);
			events.on("PROJECT_LOADED", restore);
		}
	} catch (error) {
		dispose();
		throw error;
	}
	return {
		register,
		refresh,
		betweenProjects: () => between,
		dispose
	};
}
//#endregion
//#region node_modules/.pnpm/@kubohiroya+turbowarp-extension-data-editor@0.13.12_react@18.3.1/node_modules/@kubohiroya/turbowarp-extension-data-editor/dist/fixed-input-owner.js
/**
* For an extension whose blocks change: call `ensure` from each `getInfo`. It registers again only
* when the blocks or the GUI changed, or when the editors are not registered now.
*/
function createFixedInputRegistration(scratch, definitions, { waitForProject = false } = {}) {
	const host = scratch || {};
	let current;
	let activeApi;
	let activeEditors = "";
	let disposed = false;
	const stop = () => {
		const previous = current;
		current = void 0;
		if (previous) previous.dispose();
	};
	return {
		ensure(opcodes) {
			if (disposed) return;
			const visible = definitions().filter((definition) => definition.opcodes.every((opcode) => opcodes.includes(opcode)));
			const { gui = {}, vm = {} } = host;
			const editors = visible.map(({ editorId }) => editorId).join("\n");
			if (current && gui.blockEditors === activeApi && editors === activeEditors) {
				if (!waitForProject || !current.betweenProjects()) current.register();
				return;
			}
			stop();
			if (!visible.length) return;
			activeApi = gui.blockEditors;
			activeEditors = editors;
			current = startRegistration(scratch, vm.runtime, { fixedInputs: () => visible });
		},
		dispose() {
			disposed = true;
			stop();
		}
	};
}
var block_editor_fixed_inputs_schema_default = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	$id: "https://kubohiroya.github.io/turbowarp-teachable-machine/schemas/block-editor-fixed-inputs.schema.json",
	title: "turbowarp-teachable-machine fixed input registration schema",
	$defs: {
		"setRecognitionMode": {
			"type": "object",
			"properties": { "MODE": {
				"type": "string",
				"enum": [
					"pose",
					"image",
					"audio"
				]
			} }
		},
		"setComputeMode": {
			"type": "object",
			"properties": { "MODE": {
				"type": "string",
				"enum": [
					"auto",
					"webgpu",
					"webgl",
					"wasm",
					"cpu"
				]
			} }
		},
		"setPreviewOpacity": {
			"type": "object",
			"properties": { "OPACITY": {
				"type": "number",
				"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
			} }
		},
		"setPreviewPosition": {
			"type": "object",
			"properties": { "POSITION": {
				"type": "string",
				"enum": [
					"top-left",
					"top-right",
					"bottom-left",
					"bottom-right",
					"center",
					"full-stage"
				]
			} }
		},
		"setPreviewMirroring": {
			"type": "object",
			"properties": { "MIRRORING": {
				"type": "string",
				"enum": ["mirrored", "unmirrored"]
			} }
		},
		"setRecognitionMirroring": {
			"type": "object",
			"properties": { "MIRRORING": {
				"type": "string",
				"enum": ["mirrored", "unmirrored"]
			} }
		},
		"setPoseOverlayVisibility": {
			"type": "object",
			"properties": { "VISIBILITY": {
				"type": "string",
				"enum": ["on", "off"]
			} }
		},
		"setPoseJointStyle": {
			"type": "object",
			"properties": {
				"PART": {
					"type": "string",
					"enum": [
						"nose",
						"leftEye",
						"rightEye",
						"leftEar",
						"rightEar",
						"leftShoulder",
						"rightShoulder",
						"leftElbow",
						"rightElbow",
						"leftWrist",
						"rightWrist",
						"leftHip",
						"rightHip",
						"leftKnee",
						"rightKnee",
						"leftAnkle",
						"rightAnkle"
					]
				},
				"OPACITY": {
					"type": "number",
					"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
				},
				"RADIUS": {
					"type": "number",
					"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
				}
			}
		},
		"setPoseBoneStyle": {
			"type": "object",
			"properties": {
				"OPACITY": {
					"type": "number",
					"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
				},
				"WIDTH": {
					"type": "number",
					"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
				}
			}
		},
		"setPoseOverlayMinimumConfidence": {
			"type": "object",
			"properties": { "CONFIDENCE": {
				"type": "number",
				"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
			} }
		},
		"setPoseConfidenceScaling": {
			"type": "object",
			"properties": {
				"PROPERTY": {
					"type": "string",
					"enum": [
						"joint-opacity",
						"joint-radius",
						"bone-opacity",
						"bone-width"
					]
				},
				"STATE": {
					"type": "string",
					"enum": ["on", "off"]
				}
			}
		},
		"setAccumulatedPoseParameters": {
			"type": "object",
			"properties": {
				"ACCUMULATION": {
					"type": "number",
					"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
				},
				"DECAY": {
					"type": "number",
					"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
				}
			}
		},
		"setAccumulatedPoseThreshold": {
			"type": "object",
			"properties": { "THRESHOLD": {
				"type": "number",
				"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
			} }
		},
		"isPoseWithThreshold": {
			"type": "object",
			"properties": { "THRESHOLD": {
				"type": "number",
				"$comment": "New finite numeric input uses NP-finite-new-input-v1. Existing raw is preserved on no-op; runtime clamp/floor is not applied to stored raw."
			} }
		}
	}
};
//#endregion
//#region src/fixed-input-schema.ts
/** Owner canonical fragments, distinct from older SOURCE/editor schemas. */
function fixedInputBundle(opcode, argument) {
	const source = {
		repository: "turbowarp-teachable-machine",
		path: "schemas/block-editor-fixed-inputs.schema.json",
		symbol: `#/$defs/${opcode}/properties/${argument}`
	};
	const fragment = block_editor_fixed_inputs_schema_default.$defs[opcode].properties[argument];
	return {
		identity: {
			ownerId: "turbowarp-teachable-machine",
			contractId: "fixed-inputs",
			revision: "1",
			variantId: `${opcode}.${argument}`
		},
		dialect: "2020-12",
		root: {
			retrievalUri: block_editor_fixed_inputs_schema_default.$id,
			document: fragment,
			artifact: {
				role: "canonical-schema",
				source
			}
		},
		resources: [],
		provenance: {
			canonicalSources: [source, {
				repository: "turbowarp-teachable-machine",
				path: "src/extension.ts",
				symbol: opcode
			}],
			generatedFiles: [],
			referenceSchemas: [],
			generationSources: []
		}
	};
}
block_editor_fixed_inputs_schema_default.$defs;
//#endregion
//#region src/fixed-input-editors.ts
var aliases = {
	"setRecognitionMode.MODE": {
		"pose": "pose",
		"poses": "pose",
		"body": "pose",
		"image": "image",
		"images": "image",
		"object": "image",
		"card": "image",
		"marker": "image",
		"audio": "audio",
		"sound": "audio",
		"voice": "audio",
		"microphone": "audio",
		"mic": "audio",
		"ポーズ": "pose",
		"姿勢": "pose",
		"画像": "image",
		"物体": "image",
		"カード": "image",
		"記号": "image",
		"音声": "audio",
		"音": "audio",
		"声": "audio",
		"マイク": "audio"
	},
	"setPreviewPosition.POSITION": {
		"左上": "top-left",
		"右上": "top-right",
		"左下": "bottom-left",
		"右下": "bottom-right",
		"中央": "center",
		"ステージ全体": "full-stage",
		"top-left": "top-left",
		"top-right": "top-right",
		"bottom-left": "bottom-left",
		"bottom-right": "bottom-right",
		"center": "center",
		"full-stage": "full-stage"
	},
	"setRecognitionMirroring.MIRRORING": {
		"mirrored": "mirrored",
		"unmirrored": "unmirrored",
		"mirror": "mirrored",
		"normal": "unmirrored",
		"左右反転": "mirrored",
		"そのまま": "unmirrored"
	},
	"setPreviewMirroring.MIRRORING": {
		"mirrored": "mirrored",
		"unmirrored": "unmirrored",
		"mirror": "mirrored",
		"normal": "unmirrored",
		"左右反転": "mirrored",
		"そのまま": "unmirrored"
	},
	"setPoseOverlayVisibility.VISIBILITY": {
		"on": "on",
		"off": "off",
		"show": "on",
		"hide": "off",
		"true": "on",
		"false": "off",
		"表示": "on",
		"非表示": "off"
	},
	"setPoseConfidenceScaling.STATE": {
		"on": "on",
		"off": "off",
		"show": "on",
		"hide": "off",
		"true": "on",
		"false": "off",
		"表示": "on",
		"非表示": "off"
	},
	"setComputeMode.MODE": {
		"auto": "auto",
		"automatic": "auto",
		"default": "auto",
		"fastest": "auto",
		"自動": "auto",
		"おまかせ": "auto",
		"webgpu": "webgpu",
		"gpu": "webgpu",
		"webgl": "webgl",
		"wasm": "wasm",
		"webassembly": "wasm",
		"simd": "wasm",
		"cpu": "cpu",
		"javascript": "cpu"
	}
};
var binding = (opcode, argument, values) => {
	const schemaBundle = fixedInputBundle(opcode, argument);
	return values ? fixedChoiceBinding({
		argument,
		schemaBundle,
		choices: values.map((value) => ({ value })),
		normalize: (value) => projectEnum(opcode, argument, value)
	}) : fixedNumberBinding({
		argument,
		schemaBundle
	});
};
function projectEnum(opcode, argument, value) {
	const key = `${opcode}.${argument}`;
	const token = argument === "POSITION" ? value : value.trim().toLowerCase();
	return aliases[key]?.[token] ?? value;
}
var fixedInputEditors = [
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setRecognitionMode",
		opcodes: ["kubohiroyatm_setRecognitionMode"],
		contractId: "turbowarp-teachable-machine/setRecognitionMode",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setRecognitionMode", "MODE", [
			"pose",
			"image",
			"audio"
		])]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setComputeMode",
		opcodes: ["kubohiroyatm_setComputeMode"],
		contractId: "turbowarp-teachable-machine/setComputeMode",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setComputeMode", "MODE", [
			"auto",
			"webgpu",
			"webgl",
			"wasm",
			"cpu"
		])]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPreviewOpacity",
		opcodes: ["kubohiroyatm_setPreviewOpacity"],
		contractId: "turbowarp-teachable-machine/setPreviewOpacity",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setPreviewOpacity", "OPACITY")]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPreviewPosition",
		opcodes: ["kubohiroyatm_setPreviewPosition"],
		contractId: "turbowarp-teachable-machine/setPreviewPosition",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setPreviewPosition", "POSITION", [
			"top-left",
			"top-right",
			"bottom-left",
			"bottom-right",
			"center",
			"full-stage"
		])]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPreviewMirroring",
		opcodes: ["kubohiroyatm_setPreviewMirroring"],
		contractId: "turbowarp-teachable-machine/setPreviewMirroring",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setPreviewMirroring", "MIRRORING", ["mirrored", "unmirrored"])]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setRecognitionMirroring",
		opcodes: ["kubohiroyatm_setRecognitionMirroring"],
		contractId: "turbowarp-teachable-machine/setRecognitionMirroring",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setRecognitionMirroring", "MIRRORING", ["mirrored", "unmirrored"])]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPoseOverlayVisibility",
		opcodes: ["kubohiroyatm_setPoseOverlayVisibility"],
		contractId: "turbowarp-teachable-machine/setPoseOverlayVisibility",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setPoseOverlayVisibility", "VISIBILITY", ["on", "off"])]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPoseJointStyle",
		opcodes: ["kubohiroyatm_setPoseJointStyle"],
		contractId: "turbowarp-teachable-machine/setPoseJointStyle",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [
			binding("setPoseJointStyle", "PART", [
				"nose",
				"leftEye",
				"rightEye",
				"leftEar",
				"rightEar",
				"leftShoulder",
				"rightShoulder",
				"leftElbow",
				"rightElbow",
				"leftWrist",
				"rightWrist",
				"leftHip",
				"rightHip",
				"leftKnee",
				"rightKnee",
				"leftAnkle",
				"rightAnkle"
			]),
			binding("setPoseJointStyle", "OPACITY"),
			binding("setPoseJointStyle", "RADIUS")
		]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPoseBoneStyle",
		opcodes: ["kubohiroyatm_setPoseBoneStyle"],
		contractId: "turbowarp-teachable-machine/setPoseBoneStyle",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setPoseBoneStyle", "OPACITY"), binding("setPoseBoneStyle", "WIDTH")]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPoseOverlayMinimumConfidence",
		opcodes: ["kubohiroyatm_setPoseOverlayMinimumConfidence"],
		contractId: "turbowarp-teachable-machine/setPoseOverlayMinimumConfidence",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setPoseOverlayMinimumConfidence", "CONFIDENCE")]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setPoseConfidenceScaling",
		opcodes: ["kubohiroyatm_setPoseConfidenceScaling"],
		contractId: "turbowarp-teachable-machine/setPoseConfidenceScaling",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setPoseConfidenceScaling", "PROPERTY", [
			"joint-opacity",
			"joint-radius",
			"bone-opacity",
			"bone-width"
		]), binding("setPoseConfidenceScaling", "STATE", ["on", "off"])]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setAccumulatedPoseParameters",
		opcodes: ["kubohiroyatm_setAccumulatedPoseParameters"],
		contractId: "turbowarp-teachable-machine/setAccumulatedPoseParameters",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setAccumulatedPoseParameters", "ACCUMULATION"), binding("setAccumulatedPoseParameters", "DECAY")]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-setAccumulatedPoseThreshold",
		opcodes: ["kubohiroyatm_setAccumulatedPoseThreshold"],
		contractId: "turbowarp-teachable-machine/setAccumulatedPoseThreshold",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("setAccumulatedPoseThreshold", "THRESHOLD")]
	},
	{
		apiVersion: 1,
		extensionId: "kubohiroyatm",
		editorId: "fixed-isPoseWithThreshold",
		opcodes: ["kubohiroyatm_isPoseWithThreshold"],
		contractId: "turbowarp-teachable-machine/isPoseWithThreshold",
		contractRevision: "1",
		validationContext: () => ({
			consumerId: "turbowarp-teachable-machine",
			nowMs: 0,
			settings: null
		}),
		bindings: [binding("isPoseWithThreshold", "THRESHOLD")]
	}
];
var fixedInputRegistration = (scratch) => createFixedInputRegistration(scratch, () => fixedInputEditors, { waitForProject: true });
var block_definitions_default = {
	extensionName: "Teachable Machine",
	blocks: [
		{
			"opcode": "versionReporter",
			"blockType": "REPORTER",
			"text": "Teachable Machine version",
			"description": "Returns the extension version."
		},
		{
			"opcode": "setRecognitionMode",
			"blockType": "COMMAND",
			"text": "set recognition mode to [MODE]",
			"description": "Selects whether the current Teachable Machine model recognizes poses, images, or audio.",
			"arguments": { "MODE": {
				"type": "STRING",
				"menu": "recognitionModeMenu",
				"defaultValue": "pose"
			} }
		},
		{
			"opcode": "recognitionModeReporter",
			"blockType": "REPORTER",
			"text": "recognition mode",
			"description": "Returns the current recognition mode."
		},
		{
			"opcode": "setComputeMode",
			"blockType": "COMMAND",
			"text": "set compute mode to [MODE]",
			"description": "Selects the TensorFlow.js compute backend. \"auto\" negotiates WebGPU, WebGL, WASM, and CPU in that order and falls back automatically when a backend is unusable. Changing the mode releases a model that was loaded from a URL so it can be reloaded on the new backend.",
			"arguments": { "MODE": {
				"type": "STRING",
				"menu": "computeModeMenu",
				"defaultValue": "auto"
			} }
		},
		{
			"opcode": "computeModeReporter",
			"blockType": "REPORTER",
			"text": "compute mode",
			"description": "Returns the requested compute mode."
		},
		{
			"opcode": "computeBackendReporter",
			"blockType": "REPORTER",
			"text": "active compute backend",
			"description": "Returns the TensorFlow.js backend recognition is actually running on, which can differ from the requested mode when the browser could not provide it."
		},
		{
			"opcode": "setModelURL",
			"blockType": "COMMAND",
			"text": "set model URL to [URL]",
			"description": "Sets the Teachable Machine model URL.",
			"arguments": { "URL": {
				"type": "STRING",
				"defaultValue": "https://teachablemachine.withgoogle.com/models/XXXX/"
			} }
		},
		{
			"opcode": "addClassAlias",
			"blockType": "COMMAND",
			"text": "add alias [ALIAS] to class [NAME]",
			"description": "Adds an alternative model label to a canonical class name. Stop recognition before changing aliases.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "stand"
				},
				"ALIAS": {
					"type": "STRING",
					"defaultValue": "Class 1"
				}
			}
		},
		{
			"opcode": "removeClassAlias",
			"blockType": "COMMAND",
			"text": "remove alias [ALIAS] from class [NAME]",
			"description": "Removes one alias from a canonical class name. Stop recognition before changing aliases.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "stand"
				},
				"ALIAS": {
					"type": "STRING",
					"defaultValue": "Class 1"
				}
			}
		},
		{
			"opcode": "clearClassAliases",
			"blockType": "COMMAND",
			"text": "clear all class aliases",
			"description": "Removes all alternative labels. Stop recognition before changing aliases."
		},
		{
			"opcode": "startCamera",
			"blockType": "COMMAND",
			"text": "start camera",
			"description": "Starts the camera and attaches the preview."
		},
		{
			"opcode": "stopCamera",
			"blockType": "COMMAND",
			"text": "stop camera",
			"description": "Stops the camera and recognition loop."
		},
		{
			"opcode": "isCameraRunning",
			"blockType": "BOOLEAN",
			"text": "camera is running?",
			"description": "Reports whether the camera is running."
		},
		{
			"opcode": "refreshCameraList",
			"blockType": "COMMAND",
			"text": "refresh camera list",
			"description": "Refreshes the list of available video input devices."
		},
		{
			"opcode": "setCameraSelection",
			"blockType": "COMMAND",
			"text": "set camera to [CAMERA]",
			"description": "Selects the default, front, back, or a detected camera and switches a running camera.",
			"arguments": { "CAMERA": {
				"type": "STRING",
				"menu": "cameraMenu",
				"defaultValue": "default"
			} }
		},
		{
			"opcode": "cameraCountReporter",
			"blockType": "REPORTER",
			"text": "camera count",
			"description": "Returns the number of video input devices found by the latest refresh."
		},
		{
			"opcode": "cameraDeviceIdReporter",
			"blockType": "REPORTER",
			"text": "camera device ID",
			"description": "Returns the active camera device ID when available."
		},
		{
			"opcode": "cameraDeviceNameReporter",
			"blockType": "REPORTER",
			"text": "camera device name",
			"description": "Returns the active camera device name when available."
		},
		{
			"opcode": "showPreview",
			"blockType": "COMMAND",
			"text": "show camera preview",
			"description": "Shows the camera preview."
		},
		{
			"opcode": "hidePreview",
			"blockType": "COMMAND",
			"text": "hide camera preview",
			"description": "Hides the camera preview."
		},
		{
			"opcode": "isPreviewVisible",
			"blockType": "BOOLEAN",
			"text": "camera preview is visible?",
			"description": "Reports whether the preview is configured as visible."
		},
		{
			"opcode": "setPreviewOpacity",
			"blockType": "COMMAND",
			"text": "set camera preview opacity to [OPACITY]",
			"description": "Sets preview opacity from 0 to 1.",
			"arguments": { "OPACITY": {
				"type": "NUMBER",
				"defaultValue": .6
			} }
		},
		{
			"opcode": "setPreviewPosition",
			"blockType": "COMMAND",
			"text": "set camera preview position to [POSITION]",
			"description": "Sets the preview position on the stage.",
			"arguments": { "POSITION": {
				"type": "STRING",
				"menu": "positionMenu",
				"defaultValue": "bottom-right"
			} }
		},
		{
			"opcode": "setPreviewMirroring",
			"blockType": "COMMAND",
			"text": "set camera preview to [MIRRORING]",
			"description": "Sets whether the preview is mirrored without changing the recognition input.",
			"arguments": { "MIRRORING": {
				"type": "STRING",
				"menu": "previewMirroringMenu",
				"defaultValue": "mirrored"
			} }
		},
		{
			"opcode": "previewMirroringReporter",
			"blockType": "REPORTER",
			"text": "camera preview mirroring",
			"description": "Returns mirrored or unmirrored for the current preview setting."
		},
		{
			"opcode": "setRecognitionMirroring",
			"blockType": "COMMAND",
			"text": "set recognition input to [MIRRORING]",
			"description": "Sets whether the camera frame given to the model is left-right mirrored (the self-view orientation the model was trained on). Leaves the preview untouched.",
			"arguments": { "MIRRORING": {
				"type": "STRING",
				"menu": "recognitionMirroringMenu",
				"defaultValue": "mirrored"
			} }
		},
		{
			"opcode": "recognitionMirroringReporter",
			"blockType": "REPORTER",
			"text": "recognition input mirroring",
			"description": "Returns mirrored or unmirrored for the frame given to the model."
		},
		{
			"opcode": "setPoseOverlayVisibility",
			"blockType": "COMMAND",
			"text": "set pose overlay [VISIBILITY]",
			"description": "Shows or hides the SVG pose overlay without stopping recognition.",
			"featureFlag": "poseOverlay",
			"arguments": { "VISIBILITY": {
				"type": "STRING",
				"menu": "poseOverlayVisibilityMenu",
				"defaultValue": "on"
			} }
		},
		{
			"opcode": "isPoseOverlayVisible",
			"blockType": "BOOLEAN",
			"text": "pose overlay is visible?",
			"description": "Reports whether the SVG pose overlay is configured as visible.",
			"featureFlag": "poseOverlay"
		},
		{
			"opcode": "setPoseJointStyle",
			"blockType": "COMMAND",
			"text": "set [PART] joint color [COLOR] opacity [OPACITY] radius [RADIUS]",
			"description": "Sets the SVG circle style for one PoseNet joint.",
			"featureFlag": "poseOverlay",
			"arguments": {
				"PART": {
					"type": "STRING",
					"menu": "poseKeypointMenu",
					"defaultValue": "nose"
				},
				"COLOR": {
					"type": "STRING",
					"defaultValue": "#00e5ff"
				},
				"OPACITY": {
					"type": "NUMBER",
					"defaultValue": 1
				},
				"RADIUS": {
					"type": "NUMBER",
					"defaultValue": 4
				}
			}
		},
		{
			"opcode": "setPoseBoneStyle",
			"blockType": "COMMAND",
			"text": "set pose bone color [COLOR] opacity [OPACITY] width [WIDTH]",
			"description": "Sets the color, opacity, and line width for all SVG pose bones.",
			"featureFlag": "poseOverlay",
			"arguments": {
				"COLOR": {
					"type": "STRING",
					"defaultValue": "#00e5ff"
				},
				"OPACITY": {
					"type": "NUMBER",
					"defaultValue": .9
				},
				"WIDTH": {
					"type": "NUMBER",
					"defaultValue": 3
				}
			}
		},
		{
			"opcode": "setPoseOverlayMinimumConfidence",
			"blockType": "COMMAND",
			"text": "set pose overlay minimum confidence to [CONFIDENCE]",
			"description": "Hides joints and bones whose keypoint confidence is below the given value.",
			"featureFlag": "poseOverlay",
			"arguments": { "CONFIDENCE": {
				"type": "NUMBER",
				"defaultValue": .5
			} }
		},
		{
			"opcode": "setPoseConfidenceScaling",
			"blockType": "COMMAND",
			"text": "set pose [PROPERTY] confidence scaling [STATE]",
			"description": "Scales the selected SVG style property from zero to its configured value using keypoint confidence.",
			"featureFlag": "poseOverlay",
			"arguments": {
				"PROPERTY": {
					"type": "STRING",
					"menu": "poseConfidencePropertyMenu",
					"defaultValue": "joint-opacity"
				},
				"STATE": {
					"type": "STRING",
					"menu": "poseOverlayVisibilityMenu",
					"defaultValue": "off"
				}
			}
		},
		{
			"opcode": "loadModel",
			"blockType": "COMMAND",
			"text": "load model",
			"description": "Loads the configured Teachable Machine model."
		},
		{
			"opcode": "isModelLoaded",
			"blockType": "BOOLEAN",
			"text": "model is loaded?",
			"description": "Reports whether the model is loaded."
		},
		{
			"opcode": "startRecognition",
			"blockType": "COMMAND",
			"text": "start recognition",
			"description": "Starts recognition."
		},
		{
			"opcode": "stopRecognition",
			"blockType": "COMMAND",
			"text": "stop recognition",
			"description": "Stops recognition."
		},
		{
			"opcode": "isRecognizing",
			"blockType": "BOOLEAN",
			"text": "recognition is running?",
			"description": "Reports whether recognition is running."
		},
		{
			"opcode": "currentPoseReporter",
			"blockType": "REPORTER",
			"text": "current label",
			"description": "Returns the highest-scoring label."
		},
		{
			"opcode": "scoreReporter",
			"blockType": "REPORTER",
			"text": "confidence",
			"description": "Returns the confidence of the current label."
		},
		{
			"opcode": "poseScoreReporter",
			"blockType": "REPORTER",
			"text": "confidence of [NAME]",
			"description": "Returns the confidence for a named label.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "jump"
			} }
		},
		{
			"opcode": "setAccumulatedPoseParameters",
			"blockType": "COMMAND",
			"text": "set accumulated pose accumulation [ACCUMULATION] decay [DECAY]",
			"description": "Sets the accumulation rate per second and the decay retained per second; decay changes apply to the next recognition session.",
			"featureFlag": "temporalPoseScoring",
			"arguments": {
				"ACCUMULATION": {
					"type": "NUMBER",
					"defaultValue": 1
				},
				"DECAY": {
					"type": "NUMBER",
					"defaultValue": .9
				}
			}
		},
		{
			"opcode": "setAccumulatedPoseThreshold",
			"blockType": "COMMAND",
			"text": "set accumulated pose threshold [THRESHOLD]",
			"description": "Sets the minimum accumulated score required to report a pose; values below the threshold report an empty string.",
			"featureFlag": "temporalPoseScoring",
			"arguments": { "THRESHOLD": {
				"type": "NUMBER",
				"defaultValue": 0
			} }
		},
		{
			"opcode": "resetAccumulatedPose",
			"blockType": "COMMAND",
			"text": "reset accumulated pose scores",
			"description": "Clears all accumulated pose scores.",
			"featureFlag": "temporalPoseScoring"
		},
		{
			"opcode": "accumulatedPoseReporter",
			"blockType": "REPORTER",
			"text": "accumulated pose",
			"description": "Returns the pose label whose accumulated score is highest and meets the threshold, or an empty string otherwise.",
			"featureFlag": "temporalPoseScoring"
		},
		{
			"opcode": "accumulatedScoreReporter",
			"blockType": "REPORTER",
			"text": "accumulated score",
			"description": "Returns the highest accumulated pose score without rounding.",
			"featureFlag": "temporalPoseScoring"
		},
		{
			"opcode": "accumulatedPoseScoreReporter",
			"blockType": "REPORTER",
			"text": "accumulated score of [NAME]",
			"description": "Returns the accumulated score for a named pose without rounding.",
			"featureFlag": "temporalPoseScoring",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "jump"
			} }
		},
		{
			"opcode": "isPose",
			"blockType": "BOOLEAN",
			"text": "label is [NAME]?",
			"description": "Reports whether the named label has at least 0.75 confidence.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "jump"
			} }
		},
		{
			"opcode": "isPoseWithThreshold",
			"blockType": "BOOLEAN",
			"text": "label is [NAME] with confidence at least [THRESHOLD]?",
			"description": "Reports whether the named label meets the given threshold.",
			"arguments": {
				"NAME": {
					"type": "STRING",
					"defaultValue": "jump"
				},
				"THRESHOLD": {
					"type": "NUMBER",
					"defaultValue": .75
				}
			}
		},
		{
			"opcode": "cameraMsReporter",
			"blockType": "REPORTER",
			"text": "camera startup time (ms)",
			"description": "Returns camera startup time in milliseconds."
		},
		{
			"opcode": "modelLoadMsReporter",
			"blockType": "REPORTER",
			"text": "model load time (ms)",
			"description": "Returns model load time in milliseconds."
		},
		{
			"opcode": "firstRecognitionMsReporter",
			"blockType": "REPORTER",
			"text": "first recognition time (ms)",
			"description": "Returns first recognition time in milliseconds."
		},
		{
			"opcode": "lastErrorReporter",
			"blockType": "REPORTER",
			"text": "last error",
			"description": "Returns the latest recorded error message."
		}
	],
	menus: {
		"positionMenu": { "acceptReporters": true },
		"previewMirroringMenu": { "acceptReporters": true },
		"recognitionMirroringMenu": { "acceptReporters": true },
		"recognitionModeMenu": { "acceptReporters": true },
		"computeModeMenu": { "acceptReporters": true },
		"poseOverlayVisibilityMenu": { "acceptReporters": true },
		"poseKeypointMenu": { "acceptReporters": true },
		"poseConfidencePropertyMenu": { "acceptReporters": true },
		"cameraMenu": { "acceptReporters": true }
	}
};
//#endregion
//#region src/config/feature-flags.ts
var FEATURE_FLAGS = {
	/**
	* Per-frame confidence flickers near a decision boundary, so the accumulated
	* score blocks — which integrate confidence over time and decay it — are the
	* built-in answer to a noisy recognition result. They are on by default; the
	* event bridge that republishes those changes to other extensions is not.
	*/
	temporalPoseScoring: true,
	accumulatedPoseEvents: false,
	poseOverlay: true
};
//#endregion
//#region src/pose-overlay.ts
var POSE_KEYPOINT_NAMES = [
	"nose",
	"leftEye",
	"rightEye",
	"leftEar",
	"rightEar",
	"leftShoulder",
	"rightShoulder",
	"leftElbow",
	"rightElbow",
	"leftWrist",
	"rightWrist",
	"leftHip",
	"rightHip",
	"leftKnee",
	"rightKnee",
	"leftAnkle",
	"rightAnkle"
];
var POSE_BONE_CONNECTIONS = Object.freeze([
	["leftHip", "leftShoulder"],
	["leftElbow", "leftShoulder"],
	["leftElbow", "leftWrist"],
	["leftHip", "leftKnee"],
	["leftKnee", "leftAnkle"],
	["rightHip", "rightShoulder"],
	["rightElbow", "rightShoulder"],
	["rightElbow", "rightWrist"],
	["rightHip", "rightKnee"],
	["rightKnee", "rightAnkle"],
	["leftShoulder", "rightShoulder"],
	["leftHip", "rightHip"]
]);
var DEFAULT_POSE_JOINT_STYLE = Object.freeze({
	color: "#00e5ff",
	opacity: 1,
	radius: 4
});
var DEFAULT_POSE_BONE_STYLE = Object.freeze({
	color: "#00e5ff",
	opacity: .9,
	width: 3
});
var DEFAULT_POSE_OVERLAY_CONFIDENCE_SCALING = Object.freeze({
	jointOpacity: false,
	jointRadius: false,
	boneOpacity: false,
	boneWidth: false
});
function isPoseKeypointName(value) {
	return POSE_KEYPOINT_NAMES.includes(value);
}
function confidenceMultiplier(value) {
	const confidence = Number(value);
	if (!Number.isFinite(confidence)) return 0;
	return Math.max(0, Math.min(1, confidence));
}
//#endregion
//#region src/package-metadata.ts
var packageMetadata = {
	"name": "@kubohiroya/turbowarp-teachable-machine",
	"version": "4.6.7",
	"devDependencies": {
		"@tensorflow/tfjs": "4.22.0",
		"@tensorflow/tfjs-backend-wasm": "4.22.0",
		"@tensorflow/tfjs-backend-webgpu": "4.22.0",
		"@tensorflow-models/speech-commands": "0.5.4",
		"@teachablemachine/image": "0.8.5",
		"@teachablemachine/pose": "0.8.6"
	}
};
//#endregion
//#region src/extension.ts
/**
* Where Camera Source puts itself on the VM runtime.
*
* Declared here rather than imported as a value, because this file is bundled into a single-file
* extension and no dependency's code has ever been inlined into it. The key and the member read
* below are pinned against Camera Source's own published constant and narrowing function in the
* tests, which import both and are not shipped, so a rename upstream fails here rather than
* silently reading an absent extension as "not loaded".
*/
var CAMERA_SOURCE_RUNTIME_KEY = "ext_kubohiroyacamerasource";
function readCameraSource(runtime) {
	if (typeof runtime !== "object" || runtime === null) return void 0;
	const candidate = runtime[CAMERA_SOURCE_RUNTIME_KEY];
	if (typeof candidate !== "object" || candidate === null) return void 0;
	const { acquireCamera } = candidate;
	return typeof acquireCamera === "function" ? candidate : void 0;
}
var EXTENSION_ID = "kubohiroyatm";
var VERSION = `${packageMetadata.version}-typescript`;
var DOCS_URI = "https://kubohiroya.github.io/turbowarp-teachable-machine/";
var ACCUMULATED_POSE_CHANGED_EVENT = "TM_ACCUMULATED_POSE_CHANGED";
var BLOCK_ICON_URI = extensionConfig.blockIconURI;
/**
* Put keypoints where the preview shows them: in the camera frame's own space.
*
* The model sees a square centre crop with the pixels mirrored, so a keypoint comes back measured
* from the mirrored square's left edge. Undoing the mirror and adding the crop's offset puts it
* back on the frame, which is what the preview shows and what the overlay's viewBox spans. The
* preview's own mirroring is a CSS transform over both the video and the overlay, so these
* coordinates stay in frame space either way.
*/
function mapKeypointsToFrame(keypoints, crop, mirrored = true) {
	if (!Array.isArray(keypoints) || !(crop.size > 0)) return keypoints;
	return keypoints.map((keypoint) => {
		if (typeof keypoint !== "object" || keypoint === null) return keypoint;
		const position = keypoint.position;
		const x = Number(position?.x);
		const y = Number(position?.y);
		if (!Number.isFinite(x) || !Number.isFinite(y)) return keypoint;
		return {
			...keypoint,
			position: {
				...position,
				x: crop.left + (mirrored ? crop.size - x : x),
				y: crop.top + y
			}
		};
	});
}
var BROWSER_RUNTIME_URL = `https://cdn.jsdelivr.net/npm/${packageMetadata.name}@${packageMetadata.version}/dist/runtime.js`;
var POSITION_ITEMS = [
	{
		text: "top left",
		value: "top-left"
	},
	{
		text: "top right",
		value: "top-right"
	},
	{
		text: "bottom left",
		value: "bottom-left"
	},
	{
		text: "bottom right",
		value: "bottom-right"
	},
	{
		text: "center",
		value: "center"
	},
	{
		text: "full stage",
		value: "full-stage"
	}
];
var POSITION_ALIASES = {
	左上: "top-left",
	右上: "top-right",
	左下: "bottom-left",
	右下: "bottom-right",
	中央: "center",
	ステージ全体: "full-stage",
	"top-left": "top-left",
	"top-right": "top-right",
	"bottom-left": "bottom-left",
	"bottom-right": "bottom-right",
	center: "center",
	"full-stage": "full-stage"
};
var PREVIEW_MIRRORING_ITEMS = [{
	text: "mirrored",
	value: "mirrored"
}, {
	text: "unmirrored",
	value: "unmirrored"
}];
var PREVIEW_MIRRORING_ALIASES = {
	mirrored: true,
	unmirrored: false,
	mirror: true,
	normal: false,
	"左右反転": true,
	"そのまま": false
};
var COMPUTE_MODE_ITEMS = COMPUTE_MODES.map((value) => ({
	text: value,
	value
}));
var RECOGNITION_MODE_ITEMS = [
	{
		text: "pose",
		value: "pose"
	},
	{
		text: "image",
		value: "image"
	},
	{
		text: "audio",
		value: "audio"
	}
];
var RECOGNITION_MODE_ALIASES = {
	pose: "pose",
	poses: "pose",
	body: "pose",
	image: "image",
	images: "image",
	object: "image",
	card: "image",
	marker: "image",
	audio: "audio",
	sound: "audio",
	voice: "audio",
	microphone: "audio",
	mic: "audio",
	"ポーズ": "pose",
	"姿勢": "pose",
	"画像": "image",
	"物体": "image",
	"カード": "image",
	"記号": "image",
	"音声": "audio",
	"音": "audio",
	"声": "audio",
	"マイク": "audio"
};
var POSE_OVERLAY_VISIBILITY_ITEMS = [{
	text: "on",
	value: "on"
}, {
	text: "off",
	value: "off"
}];
var POSE_OVERLAY_VISIBILITY_ALIASES = {
	on: true,
	off: false,
	show: true,
	hide: false,
	true: true,
	false: false,
	表示: true,
	非表示: false
};
var POSE_CONFIDENCE_PROPERTY_ITEMS = [
	{
		text: "joint opacity",
		value: "joint-opacity"
	},
	{
		text: "joint radius",
		value: "joint-radius"
	},
	{
		text: "bone opacity",
		value: "bone-opacity"
	},
	{
		text: "bone width",
		value: "bone-width"
	}
];
var CAMERA_SELECTION_ITEMS = [
	{
		text: "default camera",
		value: "default"
	},
	{
		text: "front camera",
		value: "front"
	},
	{
		text: "back camera",
		value: "back"
	}
];
var CAMERA_SELECTION_ALIASES = {
	default: "default",
	front: "front",
	back: "back",
	user: "front",
	environment: "back",
	"既定": "default",
	"インカメラ": "front",
	"前面カメラ": "front",
	"背面カメラ": "back"
};
var loadingPromises = /* @__PURE__ */ new Map();
function normalizePosition(value) {
	return POSITION_ALIASES[String(value ?? "bottom-right")] ?? "bottom-right";
}
function normalizePreviewMirroring(value) {
	return PREVIEW_MIRRORING_ALIASES[String(value ?? "mirrored").trim().toLowerCase()] ?? true;
}
function normalizeRecognitionMode(value) {
	return RECOGNITION_MODE_ALIASES[String(value ?? "pose").trim().toLowerCase()] ?? "pose";
}
function normalizeCameraSelection(value) {
	const selection = String(value ?? "default").trim();
	const normalized = CAMERA_SELECTION_ALIASES[selection.toLowerCase() || "default"];
	if (normalized === "default" || normalized === "front" || normalized === "back") return {
		kind: "preference",
		value: normalized
	};
	return {
		kind: "device",
		value: selection
	};
}
function normalizePoseOverlayVisibility(value) {
	return POSE_OVERLAY_VISIBILITY_ALIASES[String(value ?? "on").trim().toLowerCase()] ?? true;
}
function normalizePoseStyleNumber(value, fallback, maximum) {
	const number = value === "" ? fallback : Number(value);
	if (!Number.isFinite(number)) return fallback;
	return Math.max(0, maximum === void 0 ? number : Math.min(maximum, number));
}
function normalizePoseColor(value, fallback) {
	return String(value ?? "").trim() || fallback;
}
function cameraConstraints(selection) {
	if (selection.kind === "device") return { deviceId: { exact: selection.value } };
	if (selection.value === "front") return { facingMode: { ideal: "user" } };
	if (selection.value === "back") return { facingMode: { ideal: "environment" } };
}
function scriptLoadedFor(src) {
	if (src === BROWSER_RUNTIME_URL) return typeof globalThis.tf !== "undefined" && typeof globalThis.tmPose !== "undefined" && typeof globalThis.tmImage !== "undefined" && typeof globalThis.tmAudio !== "undefined";
	return false;
}
function loadScript(src) {
	if (scriptLoadedFor(src)) return Promise.resolve();
	const active = loadingPromises.get(src);
	if (active) return active;
	const existing = Array.from(document.scripts).find((script) => script.src === src);
	if (existing?.dataset.kubohiroyatmLoaded === "true") return Promise.resolve();
	const promise = new Promise((resolve, reject) => {
		const script = existing ?? document.createElement("script");
		const cleanup = () => {
			script.removeEventListener("load", handleLoad);
			script.removeEventListener("error", handleError);
		};
		const handleLoad = () => {
			cleanup();
			script.dataset.kubohiroyatmLoaded = "true";
			resolve();
		};
		const handleError = () => {
			cleanup();
			loadingPromises.delete(src);
			reject(/* @__PURE__ */ new Error("TM: Failed to load script: " + src));
		};
		script.addEventListener("load", handleLoad, { once: true });
		script.addEventListener("error", handleError, { once: true });
		if (!existing) {
			script.src = src;
			document.head.appendChild(script);
		} else queueMicrotask(() => {
			if (scriptLoadedFor(src)) handleLoad();
		});
	});
	loadingPromises.set(src, promise);
	return promise;
}
function rectanglesIntersect(left, right) {
	return left.right > right.left && left.left < right.right && left.bottom > right.top && left.top < right.bottom;
}
function canvasScore(width, height) {
	if (width <= 0 || height <= 0) return Number.NEGATIVE_INFINITY;
	return width * height / (1 + Math.abs(width / height - 4 / 3) * 4);
}
function isDocumentHidden() {
	return typeof document !== "undefined" && document.visibilityState === "hidden";
}
/**
* Initialize the camera canvas before Teachable Machine or TensorFlow.js requests its context.
* The camera path is independent of the selected compute mode: whichever backend recognition runs
* on, TM intentionally uses the browser's normal Canvas2D context here. Its one-draw/one-read
* camera path does not demonstrate a repeatable end-to-end benefit from forcing a
* readback-optimized context, and the legacy backend parameter remains accepted for compatibility.
*/
function initializeCameraReadbackContext(canvas, _tensorflowBackend) {
	if (typeof canvas !== "object" || canvas === null || typeof canvas.getContext !== "function") throw new Error("TM: Webcam canvas does not provide a 2D context.");
	const context = canvas.getContext("2d");
	if (!context) throw new Error("TM: Webcam canvas 2D context is unavailable.");
	return context;
}
var TMExtension = class {
	classAliases = new ClassAliasMap();
	classAliasRevision = 0;
	palette = createPalette(EXTENSION_ID, PALETTE);
	poseOverlayViewportRevision = 0;
	handlePosePreviewResize = () => this.updatePoseOverlayViewBox();
	constructor(featureFlags = {}, dependencies = {}) {
		this.featureFlags = {
			...FEATURE_FLAGS,
			...featureFlags
		};
		this.tmPoseRuntime = dependencies.poseRuntime ?? dependencies.runtime ?? null;
		this.tmImageRuntime = dependencies.imageRuntime ?? null;
		this.tmAudioRuntime = dependencies.audioRuntime ?? null;
		this.tmComputeRuntime = dependencies.compute ?? null;
		this.computeMode = normalizeComputeMode(dependencies.computeMode);
		this.computeSelection = null;
		this.modelOwnedByExtension = false;
		this.allowRemoteLibraries = dependencies.allowRemoteLibraries ?? true;
		this.onAccumulatedPoseChanged = dependencies.onAccumulatedPoseChanged ?? null;
		this.recognitionMode = "pose";
		this.modelURL = "";
		this.model = null;
		this.webcam = null;
		this.cameraLease = null;
		this.cameraRunning = false;
		this.cameraSelection = "default";
		this.cameraSelectionIsDeviceId = false;
		this.cameraDevices = [];
		this.activeCameraDeviceId = "";
		this.activeCameraDeviceName = "";
		this.cameraSelectionQueue = Promise.resolve();
		this.recognizing = false;
		this.audioListening = false;
		this.loopStarted = false;
		this.loopGeneration = 0;
		this.activeModelOperations = /* @__PURE__ */ new Map();
		this.currentPoseName = "";
		this.score = 0;
		this.predictions = Object.create(null);
		this.accumulationCoefficient = 1;
		this.decayCoefficient = .9;
		this.activeDecayCoefficient = .9;
		this.accumulatedPoseThreshold = 0;
		this.accumulatedPoseName = "";
		this.accumulatedScore = 0;
		this.accumulatedPredictions = Object.create(null);
		this.lastAccumulationTime = null;
		this.previewOpacity = .6;
		this.previewPosition = "bottom-right";
		this.previewMirrored = true;
		this.recognitionMirrored = true;
		this.previewVisible = true;
		this.previewCanvas = null;
		this.previewStageElement = null;
		this.poseOverlayVisible = true;
		this.poseOverlayMinimumConfidence = .5;
		this.poseJointStyles = Object.fromEntries(POSE_KEYPOINT_NAMES.map((part) => [part, { ...DEFAULT_POSE_JOINT_STYLE }]));
		this.poseBoneStyle = { ...DEFAULT_POSE_BONE_STYLE };
		this.poseConfidenceScaling = { ...DEFAULT_POSE_OVERLAY_CONFIDENCE_SCALING };
		this.poseOverlaySvg = null;
		this.poseOverlayJointElements = /* @__PURE__ */ new Map();
		this.poseOverlayBoneElements = [];
		this.latestPoseKeypoints = [];
		this.cameraMs = 0;
		this.modelLoadMs = 0;
		this.firstRecognitionMs = 0;
		this.lastError = "";
		this.accumulatedPosePausedForBackground = isDocumentHidden();
		this.visibilityChangeListener = () => this.handleDocumentVisibilityChange();
		if (this.featureFlags.temporalPoseScoring && typeof document !== "undefined") document.addEventListener("visibilitychange", this.visibilityChangeListener);
	}
	fixedEditors = fixedInputRegistration(typeof Scratch === "undefined" ? void 0 : Scratch);
	/** The button under the blocks. */
	toggleMoreBlocks() {
		this.palette.toggleMore(Scratch.vm?.extensionManager);
	}
	getInfo() {
		const visibleOpcodes = block_definitions_default.blocks.filter((block) => !block.featureFlag || this.featureFlags[block.featureFlag]).map((block) => `${EXTENSION_ID}_${block.opcode}`);
		this.fixedEditors.ensure(visibleOpcodes);
		return {
			id: EXTENSION_ID,
			name: Scratch.translate(block_definitions_default.extensionName),
			docsURI: DOCS_URI,
			blockIconURI: BLOCK_ICON_URI,
			blocks: this.palette.arrange(Scratch, block_definitions_default.blocks.filter((block) => !block.featureFlag || this.featureFlags[block.featureFlag]).map((block) => ({
				opcode: block.opcode,
				blockType: Scratch.BlockType[block.blockType],
				text: Scratch.translate(block.text),
				...block.disableMonitor ? { disableMonitor: true } : {},
				...block.arguments ? { arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, argument]) => [name, {
					type: Scratch.ArgumentType[argument.type],
					defaultValue: argument.defaultValue,
					...argument.menu ? { menu: argument.menu } : {}
				}])) } : {}
			}))),
			menus: {
				positionMenu: {
					...block_definitions_default.menus.positionMenu,
					items: POSITION_ITEMS.map((item) => ({
						text: Scratch.translate(item.text),
						value: item.value
					}))
				},
				previewMirroringMenu: {
					...block_definitions_default.menus.previewMirroringMenu,
					items: PREVIEW_MIRRORING_ITEMS.map((item) => ({
						text: Scratch.translate(item.text),
						value: item.value
					}))
				},
				recognitionMirroringMenu: {
					...block_definitions_default.menus.recognitionMirroringMenu,
					items: PREVIEW_MIRRORING_ITEMS.map((item) => ({
						text: Scratch.translate(item.text),
						value: item.value
					}))
				},
				recognitionModeMenu: {
					...block_definitions_default.menus.recognitionModeMenu,
					items: RECOGNITION_MODE_ITEMS.map((item) => ({
						text: Scratch.translate(item.text),
						value: item.value
					}))
				},
				computeModeMenu: {
					...block_definitions_default.menus.computeModeMenu,
					items: COMPUTE_MODE_ITEMS.map((item) => ({
						text: Scratch.translate(item.text),
						value: item.value
					}))
				},
				poseOverlayVisibilityMenu: {
					...block_definitions_default.menus.poseOverlayVisibilityMenu,
					items: POSE_OVERLAY_VISIBILITY_ITEMS.map((item) => ({
						text: Scratch.translate(item.text),
						value: item.value
					}))
				},
				poseKeypointMenu: {
					...block_definitions_default.menus.poseKeypointMenu,
					items: POSE_KEYPOINT_NAMES.map((part) => ({
						text: part,
						value: part
					}))
				},
				poseConfidencePropertyMenu: {
					...block_definitions_default.menus.poseConfidencePropertyMenu,
					items: POSE_CONFIDENCE_PROPERTY_ITEMS.map((item) => ({
						text: Scratch.translate(item.text),
						value: item.value
					}))
				},
				cameraMenu: {
					...block_definitions_default.menus.cameraMenu,
					items: "getCameraMenuItems"
				}
			}
		};
	}
	versionReporter() {
		return VERSION;
	}
	setLastError(error) {
		this.lastError = String(error?.message ?? error);
	}
	setRecognitionMode(args) {
		const mode = normalizeRecognitionMode(args.MODE);
		if (mode === this.recognitionMode) return;
		if (this.recognizing) throw new Error("Teachable Machine: Stop recognition before changing recognition mode.");
		if (this.cameraRunning) throw new Error("Teachable Machine: Stop the camera before changing recognition mode.");
		this.recognitionMode = mode;
		this.model = null;
		this.modelOwnedByExtension = false;
		this.modelURL = "";
		this.modelLoadMs = 0;
		this.firstRecognitionMs = 0;
		this.currentPoseName = "";
		this.score = 0;
		this.predictions = Object.create(null);
		this.clearPoseOverlay();
		this.resetAccumulatedPose();
	}
	recognitionModeReporter() {
		return this.recognitionMode;
	}
	activeComputeRuntime() {
		if (this.tmComputeRuntime) return this.tmComputeRuntime;
		const runtime = globalThis.tmCompute;
		return runtime && typeof runtime.select === "function" ? runtime : null;
	}
	/**
	* TensorFlow.js binds every tensor to the backend that was active when the
	* tensor was created, so the backend is negotiated before any model loads. A
	* host that preloads a runtime without a compute controller keeps whatever
	* backend TensorFlow.js selected for itself.
	*/
	async ensureComputeBackend() {
		const compute = this.activeComputeRuntime();
		if (!compute) return null;
		const selection = await compute.select(this.computeMode);
		this.computeSelection = selection;
		if (selection.fallback) this.setLastError(/* @__PURE__ */ new Error(`Teachable Machine: The ${selection.requested} compute backend was unavailable, so ${selection.backend} is in use.`));
		return selection;
	}
	async setComputeMode(args) {
		const mode = normalizeComputeMode(args.MODE, this.computeMode);
		if (mode === this.computeMode) return;
		if (this.recognizing) throw new Error("Teachable Machine: Stop recognition before changing the compute mode.");
		if (this.model && !this.modelOwnedByExtension) throw new Error("Teachable Machine: Release the prepared model before changing the compute mode.");
		const previousModel = this.model;
		this.computeMode = mode;
		this.computeSelection = null;
		this.model = null;
		this.modelOwnedByExtension = false;
		this.modelLoadMs = 0;
		this.firstRecognitionMs = 0;
		if (previousModel) await this.releaseOwnedModel(previousModel);
		if (this.activeComputeRuntime()) await this.ensureComputeBackend();
	}
	async releaseOwnedModel(model) {
		try {
			await this.waitForPreparedModelIdle(model);
			await model.dispose?.();
		} catch (error) {
			this.setLastError(error);
		}
	}
	computeModeReporter() {
		return this.computeMode;
	}
	computeBackendReporter() {
		const compute = this.activeComputeRuntime();
		if (!compute) return "";
		return this.computeSelection?.backend ?? compute.getBackend() ?? "";
	}
	setModelURL(args) {
		this.modelURL = String(args.URL || "").trim();
		if (this.modelURL && !this.modelURL.endsWith("/")) this.modelURL += "/";
		this.model = null;
		this.modelLoadMs = 0;
		this.firstRecognitionMs = 0;
	}
	activeRuntime() {
		if (this.recognitionMode === "audio") return this.tmAudioRuntime;
		return this.recognitionMode === "image" ? this.tmImageRuntime : this.tmPoseRuntime;
	}
	async ensureLibrariesLoaded() {
		if (this.activeRuntime()) {
			if (this.activeComputeRuntime()) await this.ensureComputeBackend();
			return;
		}
		if (!this.allowRemoteLibraries) throw new Error("Teachable Machine: A preloaded runtime is required.");
		if (typeof globalThis.tf === "undefined" || typeof globalThis.tmPose === "undefined" || typeof globalThis.tmImage === "undefined" || typeof globalThis.tmAudio === "undefined") await loadScript(BROWSER_RUNTIME_URL);
		if (typeof globalThis.tf === "undefined" || typeof globalThis.tmPose === "undefined" || typeof globalThis.tmImage === "undefined" || typeof globalThis.tmAudio === "undefined") throw new Error("Teachable Machine: The reviewed browser runtime could not be loaded.");
		this.tmPoseRuntime = globalThis.tmPose;
		this.tmImageRuntime = globalThis.tmImage;
		this.tmAudioRuntime = globalThis.tmAudio;
		await this.ensureComputeBackend();
	}
	cleanupCameraResources() {
		const lease = this.cameraLease;
		this.cameraLease = null;
		const video = this.webcam?.webcam;
		if (lease) lease.release();
		else if (video?.srcObject) {
			video.srcObject.getTracks().forEach((track) => track.stop());
			video.srcObject = null;
		}
		this.previewCanvas?.removeEventListener?.("resize", this.handlePosePreviewResize);
		this.previewCanvas?.parentNode?.removeChild(this.previewCanvas);
		this.poseOverlaySvg?.parentNode?.removeChild(this.poseOverlaySvg);
		this.previewCanvas = null;
		this.previewStageElement = null;
		this.poseOverlaySvg = null;
		this.poseOverlayJointElements = /* @__PURE__ */ new Map();
		this.poseOverlayBoneElements = [];
		this.latestPoseKeypoints = [];
		this.webcam = null;
		this.cameraRunning = false;
		this.activeCameraDeviceId = "";
		this.activeCameraDeviceName = "";
		this.loopStarted = false;
		this.loopGeneration += 1;
	}
	async startCamera() {
		if (this.recognitionMode === "audio") throw new Error("Teachable Machine: Audio mode uses the microphone through start recognition.");
		if (this.cameraRunning && this.webcam) {
			this.attachPreviewToStage();
			return;
		}
		try {
			this.lastError = "";
			const startedAt = performance.now();
			await this.ensureLibrariesLoaded();
			const runtime = this.activeRuntime();
			if (!runtime) throw new Error("Teachable Machine: Runtime is unavailable.");
			if (!("Webcam" in runtime)) throw new Error("Teachable Machine: Camera runtime is unavailable in the current mode.");
			this.webcam = new runtime.Webcam(320, 240, true);
			const selection = this.resolvedCameraSelection();
			const lease = await this.acquireSharedCamera();
			if (lease) {
				this.cameraLease = lease;
				this.webcam.webcam = lease.getFrameSource().element;
			}
			if (!this.webcam.webcam) {
				const element = await this.openCameraElement(cameraConstraints(selection));
				if (element) this.webcam.webcam = element;
			}
			if (this.webcam.webcam) await this.webcam.setup();
			else await this.webcam.setup(cameraConstraints(selection));
			this.ensureCameraCanvas();
			initializeCameraReadbackContext(this.webcam.canvas);
			if (!lease) await this.webcam.play();
			this.attachPreviewToStage();
			this.cameraRunning = true;
			try {
				await this.refreshCameraDevices();
			} catch {}
			this.updateActiveCameraInfo();
			this.cameraMs = Math.round(performance.now() - startedAt);
			this.startLoopIfNeeded();
		} catch (error) {
			this.cleanupCameraResources();
			this.setLastError(error);
			throw error;
		}
	}
	/**
	* Give the camera the readback canvas `setup()` did not build.
	*
	* Upstream creates that canvas inside the same branch that opens the camera, so an injected
	* element skips the canvas with the `getUserMedia` call. 3.4.0 shipped assuming the two were
	* separate, and every leased start then failed at the first context request with "Webcam canvas
	* does not provide a 2D context" -- which is to say pose recognition did not start at all
	* wherever Camera Source was present. The canvas built here is the one upstream would have
	* built, so the mirrored centre crop every downstream reader expects is unchanged.
	*/
	ensureCameraCanvas() {
		if (!this.webcam || this.webcam.canvas) return;
		const canvas = document.createElement("canvas");
		canvas.width = this.webcam.width ?? 320;
		canvas.height = this.webcam.height ?? 240;
		this.webcam.canvas = canvas;
	}
	/**
	* A lease on the shared camera, or null when Camera Source is not loaded.
	*
	* Camera Source owns the device and decides when a stream stops, which is what lets one camera
	* serve pose recognition and anything else reading frames at the same time. It is a separate
	* TurboWarp extension, and this one is also distributed for standalone URL loading, so its
	* absence is ordinary rather than a failure: the self-acquired path stays for it.
	*
	* One camera id for every visual recognition mode. Opening a second device for a work that
	* recognises both poses and images is not what sharing is for, and `pose` is the role name
	* Camera Source's own documentation uses for this consumer.
	*/
	/**
	* Open the camera here, so the frames arrive at the resolution the camera itself offers.
	*
	* `Webcam.setup()` hands its options to `getWebcam`, which overwrites `options.width` with 640
	* before every `getUserMedia` call it makes. A 1080p camera then negotiates 640x360 with
	* `resizeMode: "crop-and-scale"` -- the browser downscales, and the native frame is gone before
	* anything here can show it. The constraint cannot be passed around, only avoided: `setup()`
	* skips `getWebcam` entirely once the element is there, which is the door the Camera Source
	* lease already goes through.
	*
	* No size is asked for. That is deliberate, and it is what Camera Source passes too: both paths
	* leave the mode to the browser and the camera rather than this extension naming one.
	*
	* Null where the browser has no `getUserMedia`. There the library keeps its own path, and its
	* own error, rather than this reporting a different failure for the same missing capability.
	*/
	async openCameraElement(constraints) {
		const mediaDevices = typeof navigator === "undefined" ? void 0 : navigator.mediaDevices;
		if (typeof mediaDevices?.getUserMedia !== "function") return null;
		const stream = await mediaDevices.getUserMedia({ video: constraints ?? true });
		const video = document.createElement("video");
		video.autoplay = true;
		video.muted = true;
		video.playsInline = true;
		video.addEventListener("loadedmetadata", () => {
			video.width = video.videoWidth;
			video.height = video.videoHeight;
		});
		video.srcObject = stream;
		return video;
	}
	async acquireSharedCamera() {
		const cameraSource = readCameraSource(Scratch.vm?.runtime);
		if (!cameraSource) return null;
		const selection = this.resolvedCameraSelection();
		const options = {
			owner: packageMetadata.name,
			cameraId: "pose"
		};
		if (selection.kind === "device") options.deviceId = selection.value;
		return cameraSource.acquireCamera(options);
	}
	stopCamera() {
		try {
			this.stopRecognition();
			this.cleanupCameraResources();
			this.currentPoseName = "";
			this.score = 0;
			this.predictions = Object.create(null);
		} catch (error) {
			this.setLastError(error);
			throw error;
		}
	}
	isCameraRunning() {
		return this.cameraRunning;
	}
	getCameraMenuItems() {
		const fixedItems = CAMERA_SELECTION_ITEMS.map((item) => ({
			text: Scratch.translate(item.text),
			value: item.value
		}));
		const seen = /* @__PURE__ */ new Set();
		const deviceItems = [];
		this.cameraDevices.forEach((device, index) => {
			if (!device.deviceId || seen.has(device.deviceId)) return;
			seen.add(device.deviceId);
			deviceItems.push({
				text: device.label || `${Scratch.translate("camera")} ${index + 1}`,
				value: device.deviceId
			});
		});
		return [...fixedItems, ...deviceItems];
	}
	async refreshCameraDevices() {
		const mediaDevices = typeof navigator === "undefined" ? void 0 : navigator.mediaDevices;
		if (!mediaDevices || typeof mediaDevices.enumerateDevices !== "function") throw new Error("TM: Camera enumeration is not available in this browser.");
		const devices = await mediaDevices.enumerateDevices();
		this.cameraDevices = devices.filter((device) => device.kind === "videoinput").map((device) => ({
			deviceId: device.deviceId,
			label: device.label
		}));
		return this.cameraDevices;
	}
	async refreshCameraList() {
		try {
			this.lastError = "";
			await this.refreshCameraDevices();
			if (this.cameraRunning) this.updateActiveCameraInfo();
		} catch (error) {
			this.setLastError(error);
			throw error;
		}
	}
	setCameraSelection(args) {
		const selection = normalizeCameraSelection(args.CAMERA);
		return this.enqueueCameraSelection(selection);
	}
	setCameraDeviceId(deviceId) {
		if (typeof deviceId !== "string" || deviceId.trim().length === 0) return Promise.reject(/* @__PURE__ */ new Error("TM: Camera device ID must be a non-empty string."));
		return this.enqueueCameraSelection({
			kind: "device",
			value: deviceId
		});
	}
	resolvedCameraSelection() {
		return this.cameraSelectionIsDeviceId ? {
			kind: "device",
			value: this.cameraSelection
		} : {
			kind: "preference",
			value: this.cameraSelection
		};
	}
	enqueueCameraSelection(selection) {
		const operation = this.cameraSelectionQueue.then(() => this.applyCameraSelection(selection));
		this.cameraSelectionQueue = operation.catch(() => void 0);
		return operation;
	}
	async applyCameraSelection(selection) {
		const previousSelection = this.cameraSelection;
		const previousSelectionIsDeviceId = this.cameraSelectionIsDeviceId;
		const wasRunning = this.cameraRunning;
		this.cameraSelection = selection.value;
		this.cameraSelectionIsDeviceId = selection.kind === "device";
		if (!wasRunning) return;
		this.cleanupCameraResources();
		try {
			await this.startCamera();
		} catch (switchError) {
			this.cameraSelection = previousSelection;
			this.cameraSelectionIsDeviceId = previousSelectionIsDeviceId;
			try {
				await this.startCamera();
			} catch (rollbackError) {
				const error = new AggregateError([switchError, rollbackError], "TM: Camera switch and rollback both failed.");
				this.setLastError(error);
				throw error;
			}
			this.setLastError(switchError);
			throw switchError;
		}
	}
	updateActiveCameraInfo() {
		const stream = this.webcam?.webcam?.srcObject;
		const videoTrack = stream?.getVideoTracks?.()[0] ?? stream?.getTracks?.().find((track) => track.kind === "video" || track.kind === void 0);
		const settings = videoTrack?.getSettings?.() ?? {};
		const selectedDeviceId = this.cameraSelectionIsDeviceId ? this.cameraSelection : "";
		this.activeCameraDeviceId = String(settings.deviceId || selectedDeviceId);
		const device = this.cameraDevices.find((candidate) => candidate.deviceId === this.activeCameraDeviceId);
		this.activeCameraDeviceName = String(videoTrack?.label || device?.label || "");
	}
	cameraCountReporter() {
		return this.cameraDevices.length;
	}
	cameraDeviceIdReporter() {
		return this.activeCameraDeviceId;
	}
	cameraDeviceNameReporter() {
		return this.activeCameraDeviceName;
	}
	showPreview() {
		try {
			this.previewVisible = true;
			if (!this.webcam?.canvas) throw new Error("TM: Start the camera before showing the preview.");
			this.attachPreviewToStage();
			this.previewCanvas.style.display = "block";
			this.updatePoseOverlayVisibility();
			this.validatePreviewAttachment(this.previewStageElement, this.previewCanvas);
		} catch (error) {
			this.setLastError(error);
			throw error;
		}
	}
	hidePreview() {
		this.previewVisible = false;
		if (this.previewCanvas) this.previewCanvas.style.display = "none";
		this.updatePoseOverlayVisibility();
	}
	isPreviewVisible() {
		return this.previewVisible;
	}
	setPreviewOpacity(args) {
		let opacity = args.OPACITY === "" ? .6 : Number(args.OPACITY);
		if (Number.isNaN(opacity)) opacity = .6;
		this.previewOpacity = Math.max(0, Math.min(1, opacity));
		if (this.previewCanvas) this.previewCanvas.style.opacity = String(this.previewOpacity);
	}
	setPreviewPosition(args) {
		this.previewPosition = normalizePosition(args.POSITION);
		if (this.previewCanvas) {
			this.updatePreviewStyle();
			this.validatePreviewAttachment(this.previewStageElement, this.previewCanvas);
		}
	}
	setPreviewMirroring(args) {
		this.previewMirrored = normalizePreviewMirroring(args.MIRRORING);
		if (this.previewCanvas) this.updatePreviewStyle();
	}
	previewMirroringReporter() {
		return this.previewMirrored ? "mirrored" : "unmirrored";
	}
	setRecognitionMirroring(args) {
		this.recognitionMirrored = normalizePreviewMirroring(args.MIRRORING);
	}
	recognitionMirroringReporter() {
		return this.recognitionMirrored ? "mirrored" : "unmirrored";
	}
	setPoseOverlayVisibility(args) {
		this.poseOverlayVisible = normalizePoseOverlayVisibility(args.VISIBILITY);
		this.updatePoseOverlayVisibility();
	}
	showPoseOverlay() {
		this.poseOverlayVisible = true;
		this.updatePoseOverlayVisibility();
	}
	hidePoseOverlay() {
		this.poseOverlayVisible = false;
		this.updatePoseOverlayVisibility();
	}
	isPoseOverlayVisible() {
		return this.featureFlags.poseOverlay && this.poseOverlayVisible;
	}
	setPoseJointStyle(args) {
		const part = String(args.PART ?? "");
		if (!isPoseKeypointName(part)) throw new Error(`TM: Unknown PoseNet joint: ${part}`);
		const previous = this.poseJointStyles[part];
		this.poseJointStyles[part] = {
			color: normalizePoseColor(args.COLOR, previous.color),
			opacity: normalizePoseStyleNumber(args.OPACITY, previous.opacity, 1),
			radius: normalizePoseStyleNumber(args.RADIUS, previous.radius)
		};
		this.redrawPoseOverlay();
	}
	setPoseBoneStyle(args) {
		this.poseBoneStyle = {
			color: normalizePoseColor(args.COLOR, this.poseBoneStyle.color),
			opacity: normalizePoseStyleNumber(args.OPACITY, this.poseBoneStyle.opacity, 1),
			width: normalizePoseStyleNumber(args.WIDTH, this.poseBoneStyle.width)
		};
		this.redrawPoseOverlay();
	}
	setPoseOverlayMinimumConfidence(args) {
		this.poseOverlayMinimumConfidence = normalizePoseStyleNumber(args.CONFIDENCE, this.poseOverlayMinimumConfidence, 1);
		this.redrawPoseOverlay();
	}
	setPoseConfidenceScaling(args) {
		const property = String(args.PROPERTY ?? "");
		const key = {
			"joint-opacity": "jointOpacity",
			"joint-radius": "jointRadius",
			"bone-opacity": "boneOpacity",
			"bone-width": "boneWidth"
		}[property];
		if (!key) throw new Error(`TM: Unknown confidence-scaled property: ${property}`);
		this.poseConfidenceScaling[key] = normalizePoseOverlayVisibility(args.STATE);
		this.redrawPoseOverlay();
	}
	async loadModel() {
		if (this.model) return;
		if (!this.modelURL) throw new Error("Teachable Machine: Set the model URL first.");
		try {
			this.lastError = "";
			const startedAt = performance.now();
			await this.ensureLibrariesLoaded();
			const runtime = this.activeRuntime();
			if (!runtime || typeof runtime.load !== "function") throw new Error("Teachable Machine: The URL loader is not available.");
			const loadedModel = await runtime.load(this.modelURL + "model.json", this.modelURL + "metadata.json");
			try {
				this.validateClassAliases(this.classAliases, loadedModel);
			} catch (error) {
				await this.releaseOwnedModel(loadedModel);
				throw error;
			}
			this.model = loadedModel;
			this.modelOwnedByExtension = true;
			this.modelLoadMs = Math.round(performance.now() - startedAt);
		} catch (error) {
			this.setLastError(error);
			throw error;
		}
	}
	isModelLoaded() {
		return Boolean(this.model);
	}
	usePreparedModel(model, classAliases) {
		if (!model || typeof model !== "object") throw new TypeError("TM: Prepared model must be an object.");
		if (this.recognizing && this.model !== model) throw new Error("TM: Stop recognition before changing the active model.");
		const aliases = classAliases === void 0 ? this.classAliases : new ClassAliasMap(classAliases);
		if (this.recognizing && !this.classAliases.equals(aliases)) throw new Error("TM: Stop recognition before changing class aliases.");
		this.validateClassAliases(aliases, model);
		const changed = !this.classAliases.equals(aliases);
		this.model = model;
		if (changed) this.replaceClassAliases(aliases);
		this.modelOwnedByExtension = false;
		this.modelURL = "";
		this.modelLoadMs = 0;
		this.firstRecognitionMs = 0;
	}
	clearPreparedModel(model) {
		if (model !== void 0 && this.model !== model) return;
		this.stopRecognition();
		this.model = null;
		this.modelOwnedByExtension = false;
		this.modelURL = "";
		this.modelLoadMs = 0;
		this.firstRecognitionMs = 0;
	}
	async startRecognition() {
		try {
			this.lastError = "";
			const startingNewSession = !this.recognizing;
			if (this.recognitionMode !== "audio" && !this.cameraRunning) await this.startCamera();
			await this.loadModel();
			this.validateClassAliases(this.classAliases);
			if (startingNewSession && this.featureFlags.temporalPoseScoring) this.startAccumulatedPoseSession();
			this.recognizing = true;
			if (this.recognitionMode === "audio") await this.startAudioRecognition();
			else this.startLoopIfNeeded();
		} catch (error) {
			this.setLastError(error);
			throw error;
		}
	}
	stopRecognition() {
		this.recognizing = false;
		this.stopAudioRecognition();
		this.currentPoseName = "";
		this.score = 0;
		this.predictions = Object.create(null);
		this.clearPoseOverlay();
		this.resetAccumulatedPose("stop");
	}
	isRecognizing() {
		return this.recognizing;
	}
	async startAudioRecognition() {
		if (!this.model || typeof this.model.listen !== "function") throw new Error("Teachable Machine: The active model does not support audio recognition.");
		if (typeof this.model.isListening === "function" && this.model.isListening()) {
			this.audioListening = true;
			return;
		}
		const first = this.firstRecognitionMs === 0;
		const startedAt = first ? performance.now() : 0;
		await this.model.listen(async (result) => {
			if (!this.recognizing || this.recognitionMode !== "audio" || this.model === null) return;
			if (first && this.firstRecognitionMs === 0) this.firstRecognitionMs = Math.round(performance.now() - startedAt);
			this.applyPredictions(this.audioPredictionFromResult(this.model, result));
		}, {
			probabilityThreshold: 0,
			overlapFactor: .5,
			invokeCallbackOnNoiseAndUnknown: true
		});
		this.audioListening = true;
	}
	stopAudioRecognition() {
		if (!this.audioListening || !this.model || typeof this.model.stopListening !== "function") {
			this.audioListening = false;
			return;
		}
		this.audioListening = false;
		this.model.stopListening().catch((error) => this.setLastError(error));
	}
	audioPredictionFromResult(model, result) {
		const labels = typeof model.wordLabels === "function" ? model.wordLabels() : [];
		const scores = Array.isArray(result?.scores) ? result.scores[0] : result?.scores;
		if (!labels.length || !scores || typeof scores.length !== "number") throw new Error("Teachable Machine: Audio recognition did not return labels and scores.");
		return labels.map((className, index) => ({
			className,
			probability: Number(scores[index] ?? 0)
		}));
	}
	validateClassAliases(aliases, model = this.model) {
		if (aliases.empty || !model) return;
		const labels = this.recognitionMode === "audio" ? model.wordLabels?.() : model.getClassLabels?.();
		if (Array.isArray(labels)) aliases.validateLabels(labels);
	}
	getClassAliases() {
		return this.classAliases.toConfig();
	}
	replaceClassAliases(aliases) {
		if (this.classAliases.equals(aliases)) return;
		if (this.recognizing) throw new Error("TM: Stop recognition before changing class aliases.");
		this.validateClassAliases(aliases);
		this.classAliases = aliases;
		this.classAliasRevision++;
		this.currentPoseName = "";
		this.score = 0;
		this.predictions = Object.create(null);
		this.resetAccumulatedPose();
	}
	setClassAliases(aliases) {
		this.replaceClassAliases(new ClassAliasMap(aliases));
	}
	addClassAlias(args) {
		this.replaceClassAliases(this.classAliases.add(String(args.NAME ?? ""), String(args.ALIAS ?? "")));
	}
	removeClassAlias(args) {
		this.replaceClassAliases(this.classAliases.remove(String(args.NAME ?? ""), String(args.ALIAS ?? "")));
	}
	clearClassAliases() {
		this.setClassAliases({});
	}
	resolveClassName(value) {
		return this.classAliases.resolve(String(value || ""));
	}
	applyPredictions(prediction) {
		this.classAliases.validateLabels(prediction.map((result) => result.className));
		if (!this.classAliases.empty) prediction = prediction.map((result) => ({
			...result,
			className: this.classAliases.resolve(result.className)
		}));
		let best = {
			className: "",
			probability: 0
		};
		this.predictions = Object.create(null);
		for (const result of prediction) {
			this.predictions[result.className] = result.probability;
			if (result.probability > best.probability) best = result;
		}
		this.currentPoseName = best.className;
		this.score = best.probability;
		if (this.featureFlags.temporalPoseScoring) this.updateAccumulatedPose(prediction);
	}
	findStageElement() {
		try {
			const stageCanvas = this.findLikelyStageCanvas();
			if (stageCanvas.parentElement) return stageCanvas.parentElement;
		} catch {}
		const editorStage = document.querySelector(".stage_stage-wrapper_2bejr") || document.querySelector("[class*=\"stage_stage-wrapper\"]") || document.querySelector("[class*=\"stage-wrapper\"]") || document.querySelector("[class*=\"stage-wrapper_stage-wrapper\"]");
		if (editorStage) return editorStage;
		throw new Error("TM: TurboWarp stage element was not found.");
	}
	findLikelyStageCanvas() {
		const webcamCanvas = this.webcam?.canvas ?? null;
		const allCanvases = Array.from(document.querySelectorAll("canvas")).filter((canvas) => canvas !== webcamCanvas && canvas !== this.previewCanvas);
		const visibleCandidates = allCanvases.map((canvas) => {
			const rect = canvas.getBoundingClientRect();
			return {
				canvas,
				rect,
				style: window.getComputedStyle(canvas),
				score: canvasScore(rect.width, rect.height)
			};
		}).filter((item) => item.rect.width >= 200 && item.rect.height >= 150).filter((item) => item.style.display !== "none").filter((item) => item.style.visibility !== "hidden").filter((item) => Number(item.style.opacity || 1) !== 0).sort((left, right) => right.score - left.score);
		if (visibleCandidates[0]) return visibleCandidates[0].canvas;
		const fallbackCandidates = allCanvases.map((canvas) => ({
			canvas,
			score: canvasScore(canvas.width, canvas.height)
		})).filter((item) => item.canvas.width >= 200 && item.canvas.height >= 150).sort((left, right) => right.score - left.score);
		if (fallbackCandidates[0]) return fallbackCandidates[0].canvas;
		throw new Error("TM: No likely stage canvas was found. The editor or packager DOM may be unsupported.");
	}
	validatePreviewAttachment(stage, canvas) {
		if (!stage || !canvas || canvas.parentElement !== stage) throw new Error("TM: Preview canvas was not attached to the stage.");
		const canvasStyle = window.getComputedStyle(canvas);
		if (canvasStyle.display === "none" && this.previewVisible) throw new Error("TM: Preview canvas is hidden by display:none.");
		if (canvasStyle.visibility === "hidden" && this.previewVisible) throw new Error("TM: Preview canvas is hidden by visibility:hidden.");
		const stageRect = stage.getBoundingClientRect();
		const canvasRect = canvas.getBoundingClientRect();
		const documentHidden = typeof document.visibilityState === "string" && document.visibilityState === "hidden";
		const layoutUnavailable = stageRect.width === 0 || stageRect.height === 0;
		if (!documentHidden && !layoutUnavailable && this.previewVisible) {
			if (canvasRect.width <= 0 || canvasRect.height <= 0) throw new Error("TM: Preview canvas was attached but has zero size.");
			if (!rectanglesIntersect(stageRect, canvasRect)) throw new Error("TM: Preview canvas does not intersect the stage.");
		}
	}
	createSvgElement(name) {
		if (typeof document.createElementNS === "function") return document.createElementNS("http://www.w3.org/2000/svg", name);
		return document.createElement(name);
	}
	ensurePoseOverlayElement() {
		if (!this.featureFlags.poseOverlay) return null;
		if (this.poseOverlaySvg) return this.poseOverlaySvg;
		const svg = this.createSvgElement("svg");
		svg.setAttribute("viewBox", `0 0 320 240`);
		svg.setAttribute("width", "320");
		svg.setAttribute("height", "240");
		svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
		svg.setAttribute("aria-hidden", "true");
		svg.setAttribute("focusable", "false");
		const boneGroup = this.createSvgElement("g");
		boneGroup.setAttribute("data-layer", "bones");
		this.poseOverlayBoneElements = POSE_BONE_CONNECTIONS.map(([first, second]) => {
			const line = this.createSvgElement("line");
			line.setAttribute("data-bone", `${first}-${second}`);
			line.setAttribute("stroke-linecap", "round");
			line.style.display = "none";
			boneGroup.appendChild(line);
			return {
				first,
				second,
				line
			};
		});
		svg.appendChild(boneGroup);
		const jointGroup = this.createSvgElement("g");
		jointGroup.setAttribute("data-layer", "joints");
		this.poseOverlayJointElements = /* @__PURE__ */ new Map();
		for (const part of POSE_KEYPOINT_NAMES) {
			const circle = this.createSvgElement("circle");
			circle.setAttribute("data-joint", part);
			circle.style.display = "none";
			jointGroup.appendChild(circle);
			this.poseOverlayJointElements.set(part, circle);
		}
		svg.appendChild(jointGroup);
		this.poseOverlaySvg = svg;
		return svg;
	}
	updatePoseOverlayVisibility() {
		if (!this.poseOverlaySvg) return;
		this.poseOverlaySvg.style.display = this.previewVisible && this.poseOverlayVisible ? "block" : "none";
	}
	clearPoseOverlay() {
		this.latestPoseKeypoints = [];
		for (const circle of this.poseOverlayJointElements.values()) circle.style.display = "none";
		for (const { line } of this.poseOverlayBoneElements) line.style.display = "none";
	}
	redrawPoseOverlay() {
		if (this.latestPoseKeypoints.length > 0) this.renderPoseOverlay(this.latestPoseKeypoints);
	}
	renderPoseOverlay(keypoints) {
		if (!this.featureFlags.poseOverlay || !this.poseOverlaySvg || !Array.isArray(keypoints)) {
			this.clearPoseOverlay();
			return;
		}
		this.latestPoseKeypoints = keypoints;
		const recognized = /* @__PURE__ */ new Map();
		for (const candidate of keypoints) {
			if (typeof candidate !== "object" || candidate === null || !isPoseKeypointName(candidate.part)) continue;
			const keypoint = candidate;
			const x = Number(keypoint.position?.x);
			const y = Number(keypoint.position?.y);
			if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
			recognized.set(keypoint.part, {
				part: keypoint.part,
				score: confidenceMultiplier(keypoint.score),
				position: {
					x,
					y
				}
			});
		}
		for (const part of POSE_KEYPOINT_NAMES) {
			const circle = this.poseOverlayJointElements.get(part);
			const keypoint = recognized.get(part);
			if (!circle || !keypoint || keypoint.score < this.poseOverlayMinimumConfidence) {
				if (circle) circle.style.display = "none";
				continue;
			}
			const style = this.poseJointStyles[part];
			const opacityMultiplier = this.poseConfidenceScaling.jointOpacity ? keypoint.score : 1;
			const radiusMultiplier = this.poseConfidenceScaling.jointRadius ? keypoint.score : 1;
			circle.setAttribute("cx", String(keypoint.position.x));
			circle.setAttribute("cy", String(keypoint.position.y));
			circle.setAttribute("r", String(style.radius * radiusMultiplier));
			circle.setAttribute("fill", style.color);
			circle.setAttribute("fill-opacity", String(style.opacity * opacityMultiplier));
			circle.style.display = "block";
		}
		for (const { first, second, line } of this.poseOverlayBoneElements) {
			const firstKeypoint = recognized.get(first);
			const secondKeypoint = recognized.get(second);
			if (!firstKeypoint || !secondKeypoint || firstKeypoint.score < this.poseOverlayMinimumConfidence || secondKeypoint.score < this.poseOverlayMinimumConfidence) {
				line.style.display = "none";
				continue;
			}
			const confidence = Math.min(firstKeypoint.score, secondKeypoint.score);
			const opacityMultiplier = this.poseConfidenceScaling.boneOpacity ? confidence : 1;
			const widthMultiplier = this.poseConfidenceScaling.boneWidth ? confidence : 1;
			line.setAttribute("x1", String(firstKeypoint.position.x));
			line.setAttribute("y1", String(firstKeypoint.position.y));
			line.setAttribute("x2", String(secondKeypoint.position.x));
			line.setAttribute("y2", String(secondKeypoint.position.y));
			line.setAttribute("stroke", this.poseBoneStyle.color);
			line.setAttribute("stroke-opacity", String(this.poseBoneStyle.opacity * opacityMultiplier));
			line.setAttribute("stroke-width", String(this.poseBoneStyle.width * widthMultiplier));
			line.style.display = "block";
		}
	}
	/**
	* The element the stage shows.
	*
	* The camera's own video, when there is one: it carries the camera's resolution and its aspect,
	* so the preview stops being a 320x240 readback canvas stretched to fit. The canvas remains the
	* preview only where there is no video to show, which is the same place inference falls back to
	* it.
	*/
	/**
	* Hand the preview over to the camera's own video once the camera says how big its frames are.
	*
	* `Webcam.setup()` resolves as soon as `getUserMedia` does and only then registers the
	* `loadedmetadata` listener, so the first attach can land while `videoWidth` is still 0 -- and
	* while it is, the readback canvas is the only thing that can be shown. The handover has to
	* happen when the size arrives, or the preview keeps the 320x240 upscale this extension stopped
	* showing, and freezes on top of that: the frame loop draws the readback canvas only while that
	* canvas is the preview.
	*/
	refreshPreviewSource() {
		if (!this.webcam || !this.previewStageElement) return;
		const source = this.previewSourceElement();
		if (!source) return;
		if (source === this.previewCanvas) {
			this.updatePoseOverlayViewBox();
			return;
		}
		this.previewCanvas?.parentNode?.removeChild(this.previewCanvas);
		this.attachPreviewToStage();
	}
	previewSourceElement() {
		const video = this.webcam?.webcam;
		return video && video.videoWidth > 0 ? video : this.webcam?.canvas;
	}
	attachPreviewToStage() {
		if (!this.webcam) throw new Error("TM: Start the camera before attaching the preview.");
		if (!this.webcam.canvas) throw new Error("TM: webcam.canvas is unavailable.");
		const stage = this.findStageElement();
		const canvas = this.previewSourceElement();
		let stageCanvas = null;
		try {
			const candidate = this.findLikelyStageCanvas();
			if (candidate.parentElement === stage) stageCanvas = candidate;
		} catch {}
		if (this.previewCanvas !== canvas) {
			this.previewCanvas?.removeEventListener?.("resize", this.handlePosePreviewResize);
			if (this.featureFlags.poseOverlay && canvas === this.webcam.webcam) canvas.addEventListener?.("resize", this.handlePosePreviewResize);
		}
		this.previewCanvas = canvas;
		this.previewStageElement = stage;
		const overlay = this.ensurePoseOverlayElement();
		if (window.getComputedStyle(stage).position === "static") stage.style.position = "relative";
		stage.style.overflow = "hidden";
		Object.assign(canvas.style, {
			position: "absolute",
			zIndex: "auto",
			pointerEvents: "none",
			border: "2px solid rgba(255, 255, 255, 0.7)",
			borderRadius: "8px",
			background: "#000",
			opacity: String(this.previewOpacity),
			display: this.previewVisible ? "block" : "none",
			boxSizing: "border-box"
		});
		if (overlay) Object.assign(overlay.style, {
			position: "absolute",
			zIndex: "auto",
			pointerEvents: "none",
			border: "2px solid transparent",
			background: "transparent",
			display: this.previewVisible && this.poseOverlayVisible ? "block" : "none",
			boxSizing: "border-box",
			overflow: "hidden"
		});
		let insertionPoint = stageCanvas?.nextSibling ?? null;
		while (insertionPoint && (insertionPoint === canvas || insertionPoint === overlay)) insertionPoint = insertionPoint.nextSibling;
		if (stageCanvas && typeof stage.insertBefore === "function") stage.insertBefore(canvas, insertionPoint);
		else if (canvas.parentNode !== stage) stage.appendChild(canvas);
		if (overlay) {
			if (stageCanvas && typeof stage.insertBefore === "function") stage.insertBefore(overlay, insertionPoint);
			else if (overlay.parentNode !== stage) stage.appendChild(overlay);
		}
		this.updatePreviewStyle();
		this.updatePoseOverlayVisibility();
		this.validatePreviewAttachment(stage, canvas);
	}
	/**
	* Span the overlay over what the preview is showing.
	*
	* Keypoints are in the camera frame's space, so the viewBox has to be the frame -- the video's
	* own width and height, not the readback canvas's fixed 320x240. On the canvas fallback the two
	* are the same thing.
	*/
	updatePoseOverlayViewBox() {
		const svg = this.poseOverlaySvg;
		const preview = this.previewCanvas;
		if (!svg || !preview) return;
		const width = preview.videoWidth ?? preview.width;
		const height = preview.videoHeight ?? preview.height;
		if (!(width > 0) || !(height > 0)) return;
		const viewBox = `0 0 ${width} ${height}`;
		if (svg.getAttribute("viewBox") === viewBox) return;
		this.poseOverlayViewportRevision += 1;
		this.clearPoseOverlay();
		svg.setAttribute("viewBox", viewBox);
	}
	updatePreviewStyle() {
		const canvas = this.previewCanvas;
		if (!canvas) throw new Error("TM: Start the camera before positioning the preview.");
		const targets = [canvas, this.poseOverlaySvg].filter(Boolean);
		for (const target of targets) Object.assign(target.style, {
			left: "",
			right: "",
			top: "",
			bottom: "",
			transform: "",
			objectFit: "",
			width: "35%",
			height: "auto",
			borderRadius: "8px"
		});
		let positionTransform = "";
		switch (this.previewPosition) {
			case "top-left":
				for (const target of targets) {
					target.style.left = "8px";
					target.style.top = "8px";
				}
				break;
			case "top-right":
				for (const target of targets) {
					target.style.right = "8px";
					target.style.top = "8px";
				}
				break;
			case "bottom-left":
				for (const target of targets) {
					target.style.left = "8px";
					target.style.bottom = "8px";
				}
				break;
			case "center":
				for (const target of targets) {
					target.style.left = "50%";
					target.style.top = "50%";
				}
				positionTransform = "translate(-50%, -50%)";
				break;
			case "full-stage":
				for (const target of targets) {
					target.style.left = "0";
					target.style.top = "0";
					target.style.width = "100%";
					target.style.height = "100%";
					target.style.objectFit = "cover";
					target.style.borderRadius = "0";
				}
				break;
			default: for (const target of targets) {
				target.style.right = "8px";
				target.style.bottom = "8px";
			}
		}
		const mirroringTransform = this.previewCanvas === this.webcam?.webcam ? this.previewMirrored ? "scaleX(-1)" : "" : this.previewMirrored ? "" : "scaleX(-1)";
		for (const target of targets) target.style.transform = [positionTransform, mirroringTransform].filter(Boolean).join(" ");
		this.poseOverlaySvg?.setAttribute("preserveAspectRatio", this.previewPosition === "full-stage" ? "xMidYMid slice" : "xMidYMid meet");
		this.updatePoseOverlayViewBox();
	}
	startLoopIfNeeded() {
		if (this.loopStarted || !this.cameraRunning || !this.webcam) return;
		this.loopStarted = true;
		const generation = ++this.loopGeneration;
		this.loop(generation);
	}
	trackPreparedModelOperation(model, operation) {
		let active = this.activeModelOperations.get(model);
		if (!active) {
			active = /* @__PURE__ */ new Set();
			this.activeModelOperations.set(model, active);
		}
		active.add(operation);
		operation.then(() => {
			active.delete(operation);
			if (active.size === 0) this.activeModelOperations.delete(model);
		}, () => {
			active.delete(operation);
			if (active.size === 0) this.activeModelOperations.delete(model);
		});
		return operation;
	}
	async waitForPreparedModelIdle(model) {
		await Promise.allSettled([...this.activeModelOperations.get(model) ?? []]);
	}
	async loop(generation = this.loopGeneration) {
		if (generation !== this.loopGeneration || !this.cameraRunning || !this.webcam) {
			if (generation === this.loopGeneration) this.loopStarted = false;
			return;
		}
		try {
			if (this.previewCanvas && this.previewCanvas !== this.webcam.webcam) this.webcam.update();
			this.refreshPreviewSource();
			if (this.recognizing && this.model) {
				const model = this.model;
				const recognitionMode = this.recognitionMode;
				const viewportRevision = this.poseOverlayViewportRevision;
				const aliasRevision = this.classAliasRevision;
				const first = this.firstRecognitionMs === 0;
				const startedAt = first ? performance.now() : 0;
				const recognition = await this.trackPreparedModelOperation(model, this.recognizeFrame(model, recognitionMode));
				if (generation !== this.loopGeneration || !this.cameraRunning || !this.recognizing || this.model !== model || aliasRevision !== this.classAliasRevision || this.recognitionMode !== recognitionMode) {} else {
					if (first) this.firstRecognitionMs = Math.round(performance.now() - startedAt);
					this.refreshPreviewSource();
					if (this.poseOverlayViewportRevision === viewportRevision) this.renderPoseOverlay(recognition.keypoints);
					this.applyPredictions(recognition.prediction);
				}
			}
		} catch (error) {
			this.setLastError(error);
		}
		if (generation === this.loopGeneration && this.cameraRunning && this.webcam) requestAnimationFrame(() => void this.loop(generation));
		else if (generation === this.loopGeneration) this.loopStarted = false;
	}
	/**
	* The square the model looks at, as a tensor, taken straight off the camera.
	*
	* The readback canvas is 320x240 and holds a 320x320 centre crop drawn into it, so its bottom
	* quarter -- 25% of the subject's height -- never reaches the model. Cropping the frame itself
	* keeps the whole square. The crop and the mirroring both run as tensor ops, which is where the
	* backend can keep them on the GPU; `fromPixels` uploads a video element directly to a texture
	* on the WebGL and WebGPU backends, so no Canvas2D stage sits in the path.
	*
	* The pixels are mirrored here rather than through `estimatePose(sample, flipHorizontal)`:
	* that flag flips the returned keypoints, not the image, and the classifier head was trained on
	* mirrored frames. Flipping the pixels is what keeps the model's input the same as before.
	*
	* The WASM and CPU backends have no texture to upload to, so `fromPixels` reads the frame back
	* through Canvas2D there and this path loses its advantage -- but not its correctness. Driving
	* one deterministic frame through every backend returns the same probabilities to two decimals
	* (webgl / wasm / cpu: 0.08, 0.90, 0.02, 0.00) and `tf.memory().numTensors` stays flat over a
	* six-second run on each, so nothing here depends on which backend `compute-backend.ts` picked.
	*
	* Returns null when there is no frame to take, and the canvas path answers instead.
	*/
	captureSquareFrame() {
		const tensorflow = globalThis.tf;
		const video = this.webcam?.webcam;
		if (typeof tensorflow?.browser?.fromPixels !== "function" || typeof tensorflow.tidy !== "function" || !video || !(video.videoWidth > 0) || !(video.videoHeight > 0)) return null;
		const size = Math.min(video.videoWidth, video.videoHeight);
		const frame = tensorflow.browser.fromPixels(video);
		try {
			const top = frame.shape[0] - size >> 1;
			const left = frame.shape[1] - size >> 1;
			const crop = () => tensorflow.slice(frame, [
				top,
				left,
				0
			], [
				size,
				size,
				3
			]);
			return {
				tensor: this.recognitionMirrored ? tensorflow.tidy(() => tensorflow.reverse(crop(), [1])) : tensorflow.tidy(crop),
				crop: {
					left,
					top,
					size
				}
			};
		} finally {
			frame.dispose();
		}
	}
	async recognizeFrame(model, recognitionMode) {
		if (recognitionMode === "pose") {
			if (typeof model.estimatePose !== "function") throw new Error("Teachable Machine: The active model does not support pose recognition.");
			const square = this.captureSquareFrame();
			if (!square) {
				this.webcam.update?.();
				const estimate = await model.estimatePose(this.webcam.canvas);
				const prediction = await model.predict(estimate.posenetOutput);
				return {
					keypoints: estimate.pose?.keypoints,
					prediction
				};
			}
			try {
				const estimate = await model.estimatePose(square.tensor);
				const prediction = await model.predict(estimate.posenetOutput);
				return {
					keypoints: mapKeypointsToFrame(estimate.pose?.keypoints, square.crop, this.recognitionMirrored),
					prediction
				};
			} finally {
				square.tensor.dispose();
			}
		}
		const video = this.webcam.webcam;
		const source = video ?? this.webcam.canvas;
		return {
			keypoints: [],
			prediction: await model.predict(source, video ? this.recognitionMirrored : false)
		};
	}
	currentPoseReporter() {
		return this.currentPoseName;
	}
	scoreReporter() {
		return Math.round(this.score * 100) / 100;
	}
	poseScoreReporter(args) {
		const value = this.predictions[this.resolveClassName(args.NAME)] || 0;
		return Math.round(value * 100) / 100;
	}
	setAccumulatedPoseParameters(args) {
		const accumulation = args.ACCUMULATION === "" ? 1 : Number(args.ACCUMULATION);
		const decay = args.DECAY === "" ? .9 : Number(args.DECAY);
		this.accumulationCoefficient = Number.isFinite(accumulation) ? Math.max(0, accumulation) : 1;
		this.decayCoefficient = Number.isFinite(decay) ? Math.max(0, Math.min(1, decay)) : .9;
	}
	setAccumulatedPoseThreshold(args) {
		const threshold = args.THRESHOLD === "" ? 0 : Number(args.THRESHOLD);
		this.accumulatedPoseThreshold = Number.isFinite(threshold) ? Math.max(0, threshold) : 0;
		this.updateAccumulatedPoseSelection();
	}
	startAccumulatedPoseSession(now = performance.now()) {
		this.activeDecayCoefficient = this.decayCoefficient;
		this.lastAccumulationTime = now;
	}
	supportsAccumulatedPoseEvents() {
		return this.featureFlags.temporalPoseScoring && this.featureFlags.accumulatedPoseEvents;
	}
	emitAccumulatedPoseChanged(previousPoseName, reason) {
		if (!this.supportsAccumulatedPoseEvents() || previousPoseName === this.accumulatedPoseName) return;
		const payload = {
			version: 2,
			poseName: this.accumulatedPoseName,
			previousPoseName,
			score: this.accumulatedScore,
			reason,
			timestamp: performance.now()
		};
		if (this.onAccumulatedPoseChanged) try {
			this.onAccumulatedPoseChanged(payload);
		} catch {}
		else if (typeof Scratch !== "undefined") Scratch.vm?.runtime?.emit(ACCUMULATED_POSE_CHANGED_EVENT, payload);
	}
	dispose() {
		this.fixedEditors.dispose();
		this.stopCamera();
		if (this.featureFlags.temporalPoseScoring && typeof document !== "undefined") document.removeEventListener("visibilitychange", this.visibilityChangeListener);
		this.onAccumulatedPoseChanged = null;
	}
	resetAccumulatedPose(reason = "reset") {
		const previousPoseName = this.accumulatedPoseName;
		this.accumulatedPoseName = "";
		this.accumulatedScore = 0;
		this.accumulatedPredictions = Object.create(null);
		this.lastAccumulationTime = this.recognizing ? performance.now() : null;
		this.emitAccumulatedPoseChanged(previousPoseName, reason);
	}
	handleDocumentVisibilityChange() {
		if (typeof document === "undefined") return;
		if (isDocumentHidden()) {
			this.accumulatedPosePausedForBackground = true;
			return;
		}
		if (this.accumulatedPosePausedForBackground) {
			this.accumulatedPosePausedForBackground = false;
			this.lastAccumulationTime = this.recognizing ? performance.now() : null;
		}
	}
	updateAccumulatedPose(prediction, now = performance.now()) {
		if (isDocumentHidden()) {
			this.accumulatedPosePausedForBackground = true;
			return;
		}
		if (this.accumulatedPosePausedForBackground) return;
		const elapsedSeconds = this.lastAccumulationTime === null ? 0 : Math.max(0, (now - this.lastAccumulationTime) / 1e3);
		const decayMultiplier = elapsedSeconds === 0 ? 1 : Math.pow(this.activeDecayCoefficient, elapsedSeconds);
		for (const name of Object.keys(this.accumulatedPredictions)) this.accumulatedPredictions[name] *= decayMultiplier;
		for (const result of prediction) {
			const name = String(result.className || "");
			const probability = Number(result.probability);
			if (!name || !Number.isFinite(probability)) continue;
			const contribution = Math.max(0, Math.min(1, probability)) * this.accumulationCoefficient * elapsedSeconds;
			this.accumulatedPredictions[name] = (this.accumulatedPredictions[name] || 0) + contribution;
		}
		this.lastAccumulationTime = now;
		this.updateAccumulatedPoseSelection();
	}
	updateAccumulatedPoseSelection() {
		const previousPoseName = this.accumulatedPoseName;
		this.accumulatedPoseName = "";
		this.accumulatedScore = 0;
		let bestPoseName = "";
		for (const [name, value] of Object.entries(this.accumulatedPredictions)) if (value > this.accumulatedScore) {
			bestPoseName = name;
			this.accumulatedScore = value;
		}
		if (bestPoseName && this.accumulatedScore >= this.accumulatedPoseThreshold) this.accumulatedPoseName = bestPoseName;
		this.emitAccumulatedPoseChanged(previousPoseName, "recognition");
	}
	accumulatedPoseReporter() {
		return this.accumulatedPoseName;
	}
	accumulatedScoreReporter() {
		return this.accumulatedScore;
	}
	accumulatedPoseScoreReporter(args) {
		return this.accumulatedPredictions[this.resolveClassName(args.NAME)] || 0;
	}
	isPose(args) {
		return (this.predictions[this.resolveClassName(args.NAME)] || 0) >= .75;
	}
	isPoseWithThreshold(args) {
		const name = this.resolveClassName(args.NAME);
		let threshold = args.THRESHOLD === "" ? .75 : Number(args.THRESHOLD);
		if (Number.isNaN(threshold)) threshold = .75;
		threshold = Math.max(0, Math.min(1, threshold));
		return (this.predictions[name] || 0) >= threshold;
	}
	cameraMsReporter() {
		return this.cameraMs;
	}
	modelLoadMsReporter() {
		return this.modelLoadMs;
	}
	firstRecognitionMsReporter() {
		return this.firstRecognitionMs;
	}
	lastErrorReporter() {
		return this.lastError;
	}
};
//#endregion
//#region src/composition.ts
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function compositionError(code, message) {
	const error = new Error(message);
	Object.defineProperty(error, "code", { value: code });
	return error;
}
function abortError(name) {
	const error = /* @__PURE__ */ new Error(`TM model registration was cancelled: ${name}`);
	error.name = "AbortError";
	Object.defineProperty(error, "code", { value: "TM-COMPOSITION-015" });
	return error;
}
function aggregateCompositionError(code, message, errors) {
	const error = new AggregateError(errors, message);
	Object.defineProperty(error, "code", { value: code });
	return error;
}
function disposableResource(value) {
	return isRecord(value) && typeof value.dispose === "function" ? value : null;
}
function hasOfficialResourceShape(model) {
	return Object.hasOwn(model, "model") || Object.hasOwn(model, "posenetModel");
}
function hasCompleteDisposalContract(model) {
	if (!hasOfficialResourceShape(model)) return disposableResource(model) !== null;
	const classifier = disposableResource(model.model);
	const poseNet = disposableResource(model.posenetModel);
	return classifier !== null && poseNet !== null && classifier !== poseNet;
}
function requireName(value) {
	if (typeof value !== "string" || value.trim().length === 0) throw compositionError("TM-COMPOSITION-001", "Pose model name must be a non-empty string.");
	return value.trim();
}
function copyBytes(value, path) {
	let bytes;
	if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
	else if (value instanceof Uint8Array) bytes = value;
	else throw compositionError("TM-COMPOSITION-002", `Pose model file ${path} must provide an ArrayBuffer or Uint8Array.`);
	if (bytes.byteLength === 0) throw compositionError("TM-COMPOSITION-002", `Pose model file ${path} is empty.`);
	return Uint8Array.from(bytes);
}
function labelsFor(model) {
	const labels = model.getClassLabels?.();
	if (labels === void 0) return Object.freeze([]);
	if (!Array.isArray(labels) || labels.some((label) => typeof label !== "string")) throw compositionError("TM-COMPOSITION-004", "Loaded pose model returned invalid labels.");
	return Object.freeze([...labels]);
}
function classOrderFor(input) {
	if (input.classOrder === void 0) return void 0;
	if (input.classAliases !== void 0) throw compositionError("TM-COMPOSITION-001", "Use classOrder or classAliases, not both.");
	if (!Array.isArray(input.classOrder) || !input.classOrder.length || [...input.classOrder].some((label) => typeof label !== "string" || !label.trim()) || new Set(input.classOrder).size !== input.classOrder.length) throw compositionError("TM-COMPOSITION-001", "classOrder must contain unique, non-empty canonical labels.");
	return Object.freeze([...input.classOrder]);
}
function orderedPoseModel(model, raw, order) {
	if (raw.length < order.length || new Set(raw).size !== raw.length || raw.some((label) => !label.trim()) || typeof model.predict !== "function" || typeof model.estimatePose !== "function") throw compositionError("TM-COMPOSITION-004", "Loaded pose model does not expose enough distinct classes for classOrder.");
	const labels = Object.freeze([...order, ...raw.slice(order.length).filter((label) => !order.includes(label))]);
	const remap = /* @__PURE__ */ new Map();
	const alternativeNames = [];
	for (const [index, inputLabel] of raw.entries()) {
		if (index >= order.length && order.includes(inputLabel)) continue;
		const canonical = order[index] ?? inputLabel;
		remap.set(inputLabel, canonical);
		if (canonical !== inputLabel && !labels.includes(inputLabel)) alternativeNames.push([canonical, [inputLabel]]);
	}
	const predict = model.predict.bind(model);
	return {
		labels,
		aliases: new ClassAliasMap(Object.fromEntries(alternativeNames)),
		model: {
			...Object.hasOwn(model, "model") ? { model: model.model } : {},
			...Object.hasOwn(model, "posenetModel") ? { posenetModel: model.posenetModel } : {},
			dispose: model.dispose?.bind(model),
			getClassLabels: () => labels,
			estimatePose: model.estimatePose.bind(model),
			predict: async (input) => (await predict(input)).flatMap((result) => {
				const className = remap.get(result.className);
				return className === void 0 ? [] : [{
					...result,
					className
				}];
			})
		}
	};
}
function defaultCreateFile(bytes, name, mimeType) {
	if (typeof File !== "function") throw compositionError("TM-COMPOSITION-003", "The browser File API is not available.");
	return new File([bytes], name, { type: mimeType });
}
function validateRuntime(value) {
	if (!isRecord(value) || typeof value.loadFromFiles !== "function" || typeof value.Webcam !== "function") throw new TypeError("TM composition runtime must provide loadFromFiles and Webcam.");
	return value;
}
function validateComputeController(value) {
	if (value === void 0) return null;
	if (!isRecord(value) || typeof value.select !== "function" || typeof value.getSelection !== "function" || typeof value.getBackend !== "function") throw new TypeError("TM composition compute controller must provide select, getSelection, and getBackend.");
	return value;
}
function validateComputeMode(value) {
	if (value === void 0) return "auto";
	return requireComputeMode(value);
}
function validateModelInitializationPolicy(value) {
	if (value === void 0 || value === "legacy") return "legacy";
	if (value === "latest-needed") return value;
	throw new TypeError("modelInitializationPolicy must be legacy or latest-needed.");
}
function validateParallelModelInitialization(value) {
	if (value === void 0 || value === false) return false;
	if (value === true) return true;
	throw new TypeError("parallelModelInitialization must be a boolean.");
}
function validateRegistrationOptions(value) {
	if (value === void 0) return {};
	if (!isRecord(value)) throw compositionError("TM-COMPOSITION-015", "Pose model registration options must be an object.");
	if (Object.keys(value).some((key) => key !== "signal")) throw compositionError("TM-COMPOSITION-015", "Pose model registration options may only provide signal.");
	const signal = value.signal;
	if (signal !== void 0 && (!isRecord(signal) || typeof signal.aborted !== "boolean" || typeof signal.addEventListener !== "function" || typeof signal.removeEventListener !== "function")) throw compositionError("TM-COMPOSITION-015", "Pose model registration signal must be an AbortSignal.");
	return signal === void 0 ? {} : { signal };
}
function validateAccumulatedPoseConfiguration(value) {
	if (!isRecord(value) || Object.keys(value).length !== 3 || !Object.hasOwn(value, "accumulationPerSecond") || !Object.hasOwn(value, "decayPerSecond") || !Object.hasOwn(value, "scoreThreshold")) throw compositionError("TM-COMPOSITION-008", "Accumulated pose configuration must provide accumulationPerSecond, decayPerSecond, and scoreThreshold.");
	const accumulationPerSecond = value.accumulationPerSecond;
	const decayPerSecond = value.decayPerSecond;
	const scoreThreshold = value.scoreThreshold;
	if (typeof accumulationPerSecond !== "number" || !Number.isFinite(accumulationPerSecond) || accumulationPerSecond < 0 || typeof decayPerSecond !== "number" || !Number.isFinite(decayPerSecond) || decayPerSecond < 0 || decayPerSecond > 1 || typeof scoreThreshold !== "number" || !Number.isFinite(scoreThreshold) || scoreThreshold < 0) throw compositionError("TM-COMPOSITION-008", "Accumulated pose configuration values are out of range.");
	return {
		accumulationPerSecond,
		decayPerSecond,
		scoreThreshold
	};
}
function validatePreviewMirroring(value) {
	if (value !== "mirrored" && value !== "unmirrored") throw compositionError("TM-COMPOSITION-010", "Preview mirroring must be either mirrored or unmirrored.");
	return value;
}
function validatePreviewPosition(value) {
	if (value !== "top-left" && value !== "top-right" && value !== "bottom-left" && value !== "bottom-right" && value !== "center" && value !== "full-stage") throw compositionError("TM-COMPOSITION-013", "Preview position must be top-left, top-right, bottom-left, bottom-right, center, or full-stage.");
	return value;
}
function validatePreviewOpacity(value) {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) throw compositionError("TM-COMPOSITION-014", "Preview opacity must be a finite number from 0 to 1.");
	return value;
}
function validatePoseStyleColor(value, property) {
	if (typeof value !== "string" || value.trim().length === 0) throw compositionError("TM-COMPOSITION-016", `Pose overlay ${property} must be a non-empty CSS color string.`);
	return value.trim();
}
function validatePoseStyleNumber(value, property, maximum) {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || maximum !== void 0 && value > maximum) throw compositionError("TM-COMPOSITION-016", `Pose overlay ${property} must be ${maximum === void 0 ? "a non-negative finite number" : `from 0 to ${maximum}`}.`);
	return value;
}
function validatePoseKeypointName(value) {
	if (!isPoseKeypointName(value)) throw compositionError("TM-COMPOSITION-016", "Pose overlay joint name is invalid.");
	return value;
}
function validatePoseJointStyle(value) {
	if (!isRecord(value) || Object.keys(value).length !== 3 || !Object.hasOwn(value, "color") || !Object.hasOwn(value, "opacity") || !Object.hasOwn(value, "radius")) throw compositionError("TM-COMPOSITION-016", "Pose joint style must provide color, opacity, and radius.");
	return {
		color: validatePoseStyleColor(value.color, "joint color"),
		opacity: validatePoseStyleNumber(value.opacity, "joint opacity", 1),
		radius: validatePoseStyleNumber(value.radius, "joint radius")
	};
}
function validatePoseBoneStyle(value) {
	if (!isRecord(value) || Object.keys(value).length !== 3 || !Object.hasOwn(value, "color") || !Object.hasOwn(value, "opacity") || !Object.hasOwn(value, "width")) throw compositionError("TM-COMPOSITION-016", "Pose bone style must provide color, opacity, and width.");
	return {
		color: validatePoseStyleColor(value.color, "bone color"),
		opacity: validatePoseStyleNumber(value.opacity, "bone opacity", 1),
		width: validatePoseStyleNumber(value.width, "bone width")
	};
}
function validatePoseOverlayConfidenceScaling(value) {
	const keys = [
		"jointOpacity",
		"jointRadius",
		"boneOpacity",
		"boneWidth"
	];
	if (!isRecord(value) || Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key) || typeof value[key] !== "boolean")) throw compositionError("TM-COMPOSITION-016", "Pose confidence scaling must provide four boolean style options.");
	return {
		jointOpacity: value.jointOpacity,
		jointRadius: value.jointRadius,
		boneOpacity: value.boneOpacity,
		boneWidth: value.boneWidth
	};
}
function validateCameraSelection(value) {
	if (value === "default" || value === "front" || value === "back") return value;
	if (!isRecord(value) || Object.keys(value).length !== 1 || !Object.hasOwn(value, "deviceId") || typeof value.deviceId !== "string" || value.deviceId.trim().length === 0) throw compositionError("TM-COMPOSITION-011", "Camera selection must be default, front, back, or an object with one non-empty deviceId.");
	return Object.freeze({ deviceId: value.deviceId });
}
function copyCameraSelection(selection) {
	return typeof selection === "string" ? selection : Object.freeze({ deviceId: selection.deviceId });
}
function canonicalCameraDevices(value) {
	if (!Array.isArray(value)) throw compositionError("TM-COMPOSITION-012", "Camera device enumeration returned an invalid result.");
	const devices = [];
	const seenDeviceIds = /* @__PURE__ */ new Set();
	for (const candidate of value) {
		if (!isRecord(candidate) || typeof candidate.deviceId !== "string") continue;
		const deviceId = candidate.deviceId;
		if (deviceId.trim().length === 0 || seenDeviceIds.has(deviceId)) continue;
		seenDeviceIds.add(deviceId);
		devices.push(Object.freeze({
			deviceId,
			label: typeof candidate.label === "string" ? candidate.label : ""
		}));
	}
	return Object.freeze(devices);
}
function validateFiles(input, createFile) {
	if (!Array.isArray(input.files) || input.files.length !== 3) throw compositionError("TM-COMPOSITION-002", "A pose model must contain model.json, metadata.json, and exactly one weights .bin file.");
	const files = /* @__PURE__ */ new Map();
	for (const candidate of input.files) {
		if (!isRecord(candidate) || typeof candidate.path !== "string" || candidate.path.length === 0) throw compositionError("TM-COMPOSITION-002", "Pose model file path is invalid.");
		const path = candidate.path;
		if (path.includes("/") || path.includes("\\") || files.has(path)) throw compositionError("TM-COMPOSITION-002", `Pose model file path must be a unique root filename: ${path}`);
		if (!(path === "model.json" || path === "metadata.json" || path.endsWith(".bin"))) throw compositionError("TM-COMPOSITION-002", `Unsupported pose model file: ${path}`);
		const mimeType = path.endsWith(".json") ? "application/json" : "application/octet-stream";
		const bytes = copyBytes(candidate.bytes, path);
		const file = createFile(bytes, path, mimeType);
		if (!isRecord(file) || file.name !== path) throw compositionError("TM-COMPOSITION-003", `File factory returned an invalid ${path}.`);
		files.set(path, {
			file,
			bytes
		});
	}
	const model = files.get("model.json");
	const metadata = files.get("metadata.json");
	const weights = [...files.entries()].filter(([path]) => path.endsWith(".bin"));
	if (!model || !metadata || weights.length !== 1) throw compositionError("TM-COMPOSITION-002", "A pose model must contain model.json, metadata.json, and exactly one weights .bin file.");
	return {
		model: model.file,
		weights: weights[0][1].file,
		metadata: metadata.file,
		sourceBytes: Object.freeze({
			model: model.bytes,
			weights: weights[0][1].bytes,
			metadata: metadata.bytes
		})
	};
}
function sameBytes(first, second) {
	if (first.byteLength !== second.byteLength) return false;
	for (let index = 0; index < first.byteLength; index += 1) if (first[index] !== second[index]) return false;
	return true;
}
function sameValidatedFiles(first, second) {
	return first.weights.name === second.weights.name && sameBytes(first.sourceBytes.model, second.sourceBytes.model) && sameBytes(first.sourceBytes.weights, second.sourceBytes.weights) && sameBytes(first.sourceBytes.metadata, second.sourceBytes.metadata);
}
function createTMComposition(options) {
	if (!isRecord(options)) throw new TypeError("TM composition options must be an object.");
	const runtime = validateRuntime(options.runtime);
	const createFile = options.createFile ?? defaultCreateFile;
	if (typeof createFile !== "function") throw new TypeError("createFile must be a function.");
	const modelInitializationPolicy = validateModelInitializationPolicy(options.modelInitializationPolicy);
	const parallelModelInitialization = validateParallelModelInitialization(options.parallelModelInitialization);
	const compute = validateComputeController(options.compute);
	let computeMode = validateComputeMode(options.computeMode);
	let computeSelection = null;
	const accumulatedPoseListeners = /* @__PURE__ */ new Set();
	const extension = new TMExtension({
		temporalPoseScoring: true,
		accumulatedPoseEvents: true,
		poseOverlay: true
	}, {
		runtime,
		...compute ? { compute } : {},
		computeMode,
		allowRemoteLibraries: false,
		onAccumulatedPoseChanged(event) {
			const immutableEvent = Object.freeze({ ...event });
			for (const listener of [...accumulatedPoseListeners]) try {
				listener(immutableEvent);
			} catch {}
		}
	});
	const models = /* @__PURE__ */ new Map();
	const versions = /* @__PURE__ */ new Map();
	const pendingRegistrations = /* @__PURE__ */ new Map();
	const registrationRequests = /* @__PURE__ */ new Set();
	const modelDisposals = /* @__PURE__ */ new WeakMap();
	const activeModelDisposals = /* @__PURE__ */ new Set();
	const resourceDisposals = /* @__PURE__ */ new WeakMap();
	let activeName = null;
	let cameraSelection = "default";
	let cameraSelectionQueue = Promise.resolve();
	let released = false;
	let releasePromise = null;
	let latestActiveRequest = null;
	let latestPendingRequest = null;
	function ensureActive() {
		if (released) throw compositionError("TM-COMPOSITION-007", "TM composition has been released.");
	}
	function nextVersion(name) {
		const version = (versions.get(name) ?? 0) + 1;
		versions.set(name, version);
		return version;
	}
	function trackRegistration(name, operation) {
		let pending = pendingRegistrations.get(name);
		if (!pending) {
			pending = /* @__PURE__ */ new Set();
			pendingRegistrations.set(name, pending);
		}
		pending.add(operation);
		operation.then(() => {
			pending.delete(operation);
			if (pending.size === 0) pendingRegistrations.delete(name);
		}, () => {
			pending.delete(operation);
			if (pending.size === 0) pendingRegistrations.delete(name);
		});
		return operation;
	}
	async function waitForRegistrations(operations, errors) {
		const results = await Promise.allSettled(operations);
		for (const result of results) if (result.status === "rejected" && result.reason?.name !== "AbortError") errors.push(result.reason);
	}
	async function waitForModelDisposals(operations, errors) {
		const results = await Promise.allSettled(operations);
		for (const result of results) if (result.status === "rejected") errors.push(result.reason);
	}
	async function disposeResource(resource) {
		const existing = resourceDisposals.get(resource);
		if (existing) return existing;
		const operation = Promise.resolve().then(() => resource.dispose());
		resourceDisposals.set(resource, operation);
		return operation;
	}
	function disposeModel(model) {
		const existing = modelDisposals.get(model);
		if (existing) return existing;
		const operation = Promise.resolve().then(async () => {
			await extension.waitForPreparedModelIdle(model);
			const errors = [];
			let resources;
			if (hasOfficialResourceShape(model)) {
				const classifier = disposableResource(model.model);
				const poseNet = disposableResource(model.posenetModel);
				resources = [classifier, poseNet].filter((resource) => resource !== null);
				if (!classifier || !poseNet || classifier === poseNet) errors.push(compositionError("TM-COMPOSITION-009", "Loaded pose model does not expose distinct disposable classifier and PoseNet resources."));
			} else {
				const legacy = disposableResource(model);
				resources = legacy ? [legacy] : [];
				if (!legacy) errors.push(compositionError("TM-COMPOSITION-009", "Loaded pose model does not expose a complete disposal contract."));
			}
			for (const resource of resources) try {
				await disposeResource(resource);
			} catch (error) {
				errors.push(error);
			}
			if (errors.length > 0) throw aggregateCompositionError("TM-COMPOSITION-009", "TM could not completely dispose a loaded pose model.", errors);
		});
		modelDisposals.set(model, operation);
		activeModelDisposals.add(operation);
		operation.then(() => activeModelDisposals.delete(operation), () => activeModelDisposals.delete(operation));
		return operation;
	}
	function stopActiveModel(model) {
		const errors = [];
		try {
			extension.clearPreparedModel(model);
			extension.clearClassAliases();
		} catch (error) {
			errors.push(error);
		}
		activeName = null;
		return errors;
	}
	function requestWasCancelled(request) {
		return request.controller.signal.aborted || released || versions.get(request.name) !== request.version;
	}
	function settleRegistrationRequest(request, result) {
		if (request.settled) return;
		request.settled = true;
		if (request.externalSignal && request.externalAbort) request.externalSignal.removeEventListener("abort", request.externalAbort);
		registrationRequests.delete(request);
		if ("registration" in result) request.resolve(result.registration);
		else request.reject(result.error);
	}
	function cancelRegistrationRequest(request, reason) {
		if (!request.controller.signal.aborted) request.controller.abort(reason);
		if (latestPendingRequest === request) latestPendingRequest = null;
		if (!request.started) settleRegistrationRequest(request, { error: abortError(request.name) });
	}
	async function ensureComputeBackend() {
		if (!compute) return;
		computeSelection = await extension.ensureComputeBackend();
	}
	async function executeRegistrationRequest(request) {
		if (requestWasCancelled(request)) throw abortError(request.name);
		if (compute) {
			await ensureComputeBackend();
			if (requestWasCancelled(request)) throw abortError(request.name);
		}
		let loaded;
		try {
			loaded = await runtime.loadFromFiles(request.files.model, request.files.weights, request.files.metadata, {
				signal: request.controller.signal,
				...parallelModelInitialization ? { parallelModelInitialization: true } : {}
			});
		} catch (error) {
			if (requestWasCancelled(request) && error?.name === "AbortError") throw abortError(request.name);
			throw error;
		}
		if (!isRecord(loaded)) {
			if (requestWasCancelled(request)) throw abortError(request.name);
			throw compositionError("TM-COMPOSITION-004", `TM failed to load model ${request.name}.`);
		}
		let model = loaded;
		if (!hasCompleteDisposalContract(model)) await disposeModel(model);
		if (requestWasCancelled(request)) {
			await disposeModel(model);
			throw abortError(request.name);
		}
		let registration;
		let aliases = request.classAliases;
		try {
			let labels = labelsFor(model);
			if (request.classOrder) {
				const ordered = orderedPoseModel(model, labels, request.classOrder);
				({model, labels, aliases} = ordered);
			}
			registration = Object.freeze({
				name: request.name,
				labels
			});
			aliases.validateLabels(labels);
			if (activeName === request.name) extension.usePreparedModel(model, aliases.toConfig());
		} catch (error) {
			await disposeModel(model);
			throw error;
		}
		const previous = models.get(request.name);
		models.set(request.name, {
			model,
			registration,
			classAliases: aliases,
			ordered: Boolean(request.classOrder)
		});
		if (previous) await disposeModel(previous.model);
		if (requestWasCancelled(request)) {
			if (models.get(request.name)?.model === model) models.delete(request.name);
			if (activeName === request.name) stopActiveModel(model);
			await disposeModel(model);
			throw abortError(request.name);
		}
		return registration;
	}
	function advanceLatestNeededQueue(request) {
		if (latestActiveRequest !== request) return;
		latestActiveRequest = null;
		const next = latestPendingRequest;
		latestPendingRequest = null;
		if (!next || next.settled) return;
		latestActiveRequest = next;
		startRegistrationRequest(next);
	}
	function startRegistrationRequest(request) {
		if (request.started || request.settled) return;
		request.started = true;
		executeRegistrationRequest(request).then((registration) => settleRegistrationRequest(request, { registration }), (error) => settleRegistrationRequest(request, { error })).finally(() => {
			if (modelInitializationPolicy === "latest-needed") advanceLatestNeededQueue(request);
		});
	}
	function scheduleRegistrationRequest(request) {
		if (modelInitializationPolicy === "legacy") {
			startRegistrationRequest(request);
			return;
		}
		if (!latestActiveRequest) {
			latestActiveRequest = request;
			startRegistrationRequest(request);
			return;
		}
		cancelRegistrationRequest(latestActiveRequest, "superseded");
		if (latestPendingRequest) cancelRegistrationRequest(latestPendingRequest, "superseded");
		latestPendingRequest = request;
	}
	function createRegistrationRequest(name, files, classAliases, classOrder, version, externalSignal) {
		let resolve;
		let reject;
		const promise = new Promise((resolvePromise, rejectPromise) => {
			resolve = resolvePromise;
			reject = rejectPromise;
		});
		const request = {
			name,
			files,
			classAliases,
			classOrder,
			version,
			controller: new AbortController(),
			externalSignal,
			promise,
			resolve,
			reject,
			started: false,
			settled: false
		};
		registrationRequests.add(request);
		if (externalSignal) {
			request.externalAbort = () => cancelRegistrationRequest(request, externalSignal.reason);
			externalSignal.addEventListener("abort", request.externalAbort, { once: true });
			if (externalSignal.aborted) request.externalAbort();
		}
		return request;
	}
	function equivalentRegistrationRequest(name, files, classAliases, classOrder, externalSignal) {
		if (modelInitializationPolicy !== "latest-needed") return void 0;
		for (const request of registrationRequests) if (!request.settled && request.name === name && request.externalSignal === externalSignal && request.classAliases.equals(classAliases) && request.classOrder?.length === classOrder?.length && (classOrder === void 0 || classOrder.every((name, index) => request.classOrder?.[index] === name)) && sameValidatedFiles(request.files, files)) return request;
	}
	function activeAliasEntry() {
		ensureActive();
		const entry = activeName === null ? void 0 : models.get(activeName);
		if (!entry) throw compositionError("TM-COMPOSITION-006", "Activate a pose model before configuring aliases.");
		if (entry.ordered) throw compositionError("TM-COMPOSITION-001", "Class aliases are fixed for a model registered with classOrder.");
		return entry;
	}
	function setActiveClassAliases(aliases) {
		const entry = activeAliasEntry();
		aliases.validateLabels(entry.registration.labels);
		extension.setClassAliases(aliases.toConfig());
		entry.classAliases = aliases;
	}
	return Object.freeze({
		registerPoseModel(input, registrationOptions) {
			let name;
			let files;
			let version;
			let classAliases;
			let classOrder;
			let signal;
			try {
				ensureActive();
				if (!isRecord(input)) throw compositionError("TM-COMPOSITION-001", "Pose model input must be an object.");
				name = requireName(input.name);
				({signal} = validateRegistrationOptions(registrationOptions));
				if (signal?.aborted) throw abortError(name);
				files = validateFiles(input, createFile);
				classOrder = classOrderFor(input);
				classAliases = new ClassAliasMap(input.classAliases);
				if (activeName === name && extension.isRecognizing()) throw compositionError("TM-COMPOSITION-005", `Stop recognition before replacing active pose model ${name}.`);
				const equivalent = equivalentRegistrationRequest(name, files, classAliases, classOrder, signal);
				if (equivalent) return equivalent.promise;
				version = nextVersion(name);
			} catch (error) {
				return Promise.reject(error);
			}
			const request = createRegistrationRequest(name, files, classAliases, classOrder, version, signal);
			const operation = trackRegistration(name, request.promise);
			if (!request.settled) scheduleRegistrationRequest(request);
			return operation;
		},
		activatePoseModel(name) {
			ensureActive();
			const normalizedName = requireName(name);
			const entry = models.get(normalizedName);
			if (!entry) throw compositionError("TM-COMPOSITION-006", `Pose model is not registered: ${normalizedName}`);
			if (extension.isRecognizing() && activeName !== normalizedName) throw compositionError("TM-COMPOSITION-005", "Stop recognition before changing the active pose model.");
			extension.usePreparedModel(entry.model, entry.classAliases.toConfig());
			activeName = normalizedName;
		},
		async releasePoseModel(name) {
			ensureActive();
			const normalizedName = requireName(name);
			nextVersion(normalizedName);
			const pending = [...pendingRegistrations.get(normalizedName) ?? []];
			for (const request of registrationRequests) if (request.name === normalizedName) cancelRegistrationRequest(request, "model-released");
			const entry = models.get(normalizedName);
			const errors = [];
			if (entry) {
				models.delete(normalizedName);
				if (activeName === normalizedName) errors.push(...stopActiveModel(entry.model));
				try {
					await disposeModel(entry.model);
				} catch (error) {
					errors.push(error);
				}
			}
			await waitForRegistrations(pending, errors);
			if (errors.length > 0) throw new AggregateError(errors, `Failed to release pose model ${normalizedName}.`);
		},
		async releaseAll() {
			if (releasePromise) return releasePromise;
			released = true;
			accumulatedPoseListeners.clear();
			releasePromise = (async () => {
				await cameraSelectionQueue;
				cameraSelection = "default";
				for (const name of versions.keys()) nextVersion(name);
				const startedDisposals = [...activeModelDisposals];
				const pending = [...pendingRegistrations.values()].flatMap((operations) => [...operations]);
				for (const request of [...registrationRequests]) cancelRegistrationRequest(request, "composition-released");
				const entries = [...models.values()].reverse();
				const activeEntry = activeName ? models.get(activeName) : null;
				models.clear();
				const errors = [];
				if (activeEntry) errors.push(...stopActiveModel(activeEntry.model));
				try {
					extension.stopCamera();
				} catch (error) {
					errors.push(error);
				}
				activeName = null;
				for (const entry of entries) try {
					await disposeModel(entry.model);
				} catch (error) {
					errors.push(error);
				}
				await waitForRegistrations(pending, errors);
				await waitForModelDisposals(startedDisposals, errors);
				try {
					extension.dispose();
				} catch (error) {
					errors.push(error);
				}
				if (errors.length > 0) throw new AggregateError(errors, "Failed to release all pose models.");
			})();
			return releasePromise;
		},
		isPoseModelRegistered(name) {
			return models.has(requireName(name));
		},
		getActivePoseModelName() {
			return activeName;
		},
		showPreview() {
			ensureActive();
			extension.showPreview();
		},
		hidePreview() {
			ensureActive();
			extension.hidePreview();
		},
		isPreviewVisible() {
			ensureActive();
			return extension.isPreviewVisible();
		},
		setPreviewOpacity(opacity) {
			ensureActive();
			extension.setPreviewOpacity({ OPACITY: validatePreviewOpacity(opacity) });
		},
		setPreviewPosition(position) {
			ensureActive();
			extension.setPreviewPosition({ POSITION: validatePreviewPosition(position) });
		},
		setPreviewMirroring(mode) {
			ensureActive();
			extension.setPreviewMirroring({ MIRRORING: validatePreviewMirroring(mode) });
		},
		setRecognitionMirroring(mode) {
			ensureActive();
			extension.setRecognitionMirroring({ MIRRORING: validatePreviewMirroring(mode) });
		},
		showPoseOverlay() {
			ensureActive();
			extension.showPoseOverlay();
		},
		hidePoseOverlay() {
			ensureActive();
			extension.hidePoseOverlay();
		},
		isPoseOverlayVisible() {
			ensureActive();
			return extension.isPoseOverlayVisible();
		},
		setPoseJointStyle(part, style) {
			ensureActive();
			const normalizedPart = validatePoseKeypointName(part);
			const normalizedStyle = validatePoseJointStyle(style);
			extension.setPoseJointStyle({
				PART: normalizedPart,
				COLOR: normalizedStyle.color,
				OPACITY: normalizedStyle.opacity,
				RADIUS: normalizedStyle.radius
			});
		},
		setPoseBoneStyle(style) {
			ensureActive();
			const normalizedStyle = validatePoseBoneStyle(style);
			extension.setPoseBoneStyle({
				COLOR: normalizedStyle.color,
				OPACITY: normalizedStyle.opacity,
				WIDTH: normalizedStyle.width
			});
		},
		setPoseOverlayMinimumConfidence(confidence) {
			ensureActive();
			extension.setPoseOverlayMinimumConfidence({ CONFIDENCE: validatePoseStyleNumber(confidence, "minimum confidence", 1) });
		},
		setPoseOverlayConfidenceScaling(options) {
			ensureActive();
			const scaling = validatePoseOverlayConfidenceScaling(options);
			const properties = [
				["joint-opacity", scaling.jointOpacity],
				["joint-radius", scaling.jointRadius],
				["bone-opacity", scaling.boneOpacity],
				["bone-width", scaling.boneWidth]
			];
			for (const [property, enabled] of properties) extension.setPoseConfidenceScaling({
				PROPERTY: property,
				STATE: enabled ? "on" : "off"
			});
		},
		async listCameraDevices() {
			ensureActive();
			try {
				const devices = await extension.refreshCameraDevices();
				ensureActive();
				return canonicalCameraDevices(devices);
			} catch (error) {
				if (released) ensureActive();
				const wrapped = compositionError("TM-COMPOSITION-012", "Camera device enumeration is unavailable.");
				Object.defineProperty(wrapped, "cause", { value: error });
				throw wrapped;
			}
		},
		selectCamera(selection) {
			let canonicalSelection;
			try {
				ensureActive();
				canonicalSelection = validateCameraSelection(selection);
			} catch (error) {
				return Promise.reject(error);
			}
			const operation = cameraSelectionQueue.then(async () => {
				ensureActive();
				if (typeof canonicalSelection === "string") await extension.setCameraSelection({ CAMERA: canonicalSelection });
				else await extension.setCameraDeviceId(canonicalSelection.deviceId);
				ensureActive();
				cameraSelection = canonicalSelection;
			});
			cameraSelectionQueue = operation.catch(() => void 0);
			return operation;
		},
		getCameraSelection() {
			ensureActive();
			return copyCameraSelection(cameraSelection);
		},
		getActiveCamera() {
			ensureActive();
			if (!extension.isCameraRunning()) return null;
			const deviceId = String(extension.cameraDeviceIdReporter());
			if (deviceId.trim().length === 0) return null;
			return Object.freeze({
				deviceId,
				label: String(extension.cameraDeviceNameReporter())
			});
		},
		startCamera() {
			ensureActive();
			return extension.startCamera();
		},
		stopCamera() {
			extension.stopCamera();
		},
		isCameraRunning() {
			return extension.isCameraRunning();
		},
		async startRecognition() {
			ensureActive();
			if (!activeName) throw compositionError("TM-COMPOSITION-006", "Activate a pose model first.");
			await extension.startRecognition();
		},
		stopRecognition() {
			extension.stopRecognition();
		},
		isRecognizing() {
			return extension.isRecognizing();
		},
		currentPose() {
			return String(extension.currentPoseReporter());
		},
		confidence() {
			return Number(extension.scoreReporter());
		},
		confidenceOf(name) {
			return Number(extension.poseScoreReporter({ NAME: requireName(name) }));
		},
		setClassAliases(aliases) {
			setActiveClassAliases(new ClassAliasMap(aliases));
		},
		addClassAlias(name, alias) {
			setActiveClassAliases(activeAliasEntry().classAliases.add(name, alias));
		},
		removeClassAlias(name, alias) {
			setActiveClassAliases(activeAliasEntry().classAliases.remove(name, alias));
		},
		clearClassAliases() {
			setActiveClassAliases(new ClassAliasMap());
		},
		configureAccumulatedPose(input) {
			ensureActive();
			const configuration = validateAccumulatedPoseConfiguration(input);
			extension.setAccumulatedPoseParameters({
				ACCUMULATION: configuration.accumulationPerSecond,
				DECAY: configuration.decayPerSecond
			});
			extension.setAccumulatedPoseThreshold({ THRESHOLD: configuration.scoreThreshold });
		},
		resetAccumulatedPose() {
			ensureActive();
			extension.resetAccumulatedPose();
		},
		accumulatedPose() {
			return String(extension.accumulatedPoseReporter());
		},
		accumulatedScore() {
			return Number(extension.accumulatedScoreReporter());
		},
		accumulatedScoreOf(name) {
			return Number(extension.accumulatedPoseScoreReporter({ NAME: requireName(name) }));
		},
		async selectComputeBackend(mode) {
			ensureActive();
			if (!compute) throw compositionError("TM-COMPOSITION-017", "TM composition was created without a compute controller.");
			const requested = validateComputeMode(mode);
			if (requested !== computeMode && (models.size > 0 || registrationRequests.size > 0)) throw compositionError("TM-COMPOSITION-018", "Release every registered pose model before changing the compute backend.");
			computeMode = requested;
			await extension.setComputeMode({ MODE: requested });
			computeSelection = await extension.ensureComputeBackend();
			if (!computeSelection) throw compositionError("TM-COMPOSITION-019", "TM compute controller did not report a backend selection.");
			return computeSelection;
		},
		getComputeBackend() {
			return computeSelection;
		},
		subscribeAccumulatedPose(listener) {
			ensureActive();
			if (typeof listener !== "function") throw compositionError("TM-COMPOSITION-008", "Accumulated pose listener must be a function.");
			accumulatedPoseListeners.add(listener);
			let subscribed = true;
			return () => {
				if (!subscribed) return;
				subscribed = false;
				accumulatedPoseListeners.delete(listener);
			};
		}
	});
}
//#endregion
export { createTMComposition };
