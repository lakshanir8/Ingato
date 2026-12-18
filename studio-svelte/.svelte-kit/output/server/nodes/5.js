

export const index = 5;
let component_cache;
export const component = async () => component_cache ??= (await import('../entries/pages/groups/_page.svelte.js')).default;
export const imports = ["_app/immutable/nodes/5.BlXy0ZiF.js","_app/immutable/chunks/disclose-version.BDH-ecUV.js","_app/immutable/chunks/effects.CjnZ6e3h.js","_app/immutable/chunks/legacy.D6xrgguf.js"];
export const stylesheets = [];
export const fonts = [];
