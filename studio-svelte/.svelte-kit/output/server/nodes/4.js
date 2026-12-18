

export const index = 4;
let component_cache;
export const component = async () => component_cache ??= (await import('../entries/pages/apis/_page.svelte.js')).default;
export const imports = ["_app/immutable/nodes/4.CLIZdIzc.js","_app/immutable/chunks/disclose-version.BDH-ecUV.js","_app/immutable/chunks/effects.CjnZ6e3h.js","_app/immutable/chunks/legacy.D6xrgguf.js"];
export const stylesheets = [];
export const fonts = [];
