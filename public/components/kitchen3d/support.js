/**
 * Can this device run the 3D kitchen? Small on purpose: it decides before the 3D code (about 160 KB) is loaded.
 * No: without WebGL 2, when the visitor asked to save data, or after the 3D kitchen failed here this session.
 */
export function canUse3D() {
  if (navigator.connection?.saveData) return false;
  try { if (sessionStorage.getItem("kovo-no3d")) return false; } catch { /* private mode */ }
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

/** Remember for this session that the 3D kitchen failed here, so the photo designer and stills are used. */
export function mark3DFailed() {
  try { sessionStorage.setItem("kovo-no3d", "1"); } catch { /* private mode */ }
}
