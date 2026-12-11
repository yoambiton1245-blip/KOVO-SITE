/**
 * Kitchen designs travel inside the link itself, so sharing needs no server, no storage and no account:
 *   ?d=2.<style|->.<upper>:<finish>.<lower>:<finish>.<island>:<finish>.<counter>.<handles>.<backsplash>
 *   ?d=3. ...the same... .<size>      (3 adds the kitchen size of the 3D designer)
 * The first number is the format version (2 added the island, 3 the size). Version 1 links, sent before Dec 2026,
 * still open: their island takes the lower cabinets' choice. Option ids (not positions) are used, so adding colours never breaks old links.
 * Separators are "." and ":" only: WhatsApp treats _ * ~ as text formatting, which could break the link.
 * Every link is validated against the catalog before it is applied.
 */
import { CATEGORIES, STYLES, SIZES, normalizeDesignState } from "./kitchenCatalog.js";

const VERSION = "2", VERSION_SIZE = "3";
const ORDER = Object.keys(CATEGORIES); // upper, lower, island, counter, handles, backsplash
const ORDER_V1 = ORDER.filter(c => c !== "island");
const TOKEN = /^[a-z0-9-]{1,40}$/;

/** Design state + style (+ kitchen size) -> compact link value. */
export function encodeDesign(state, styleId = null, size = null) {
  const parts = ORDER.map(cat => (Array.isArray(state[cat]) ? state[cat].join(":") : state[cat]));
  return size && SIZES[size] ? [VERSION_SIZE, styleId || "-", ...parts, size].join(".") : [VERSION, styleId || "-", ...parts].join(".");
}

/** Link value -> { state, styleId } (+ size from version 3), or null when the value is malformed or names unknown options. */
export function decodeDesign(value) {
  if (typeof value !== "string" || value.length > 400) return null;
  const [version, style, ...parts] = value.split(".");
  let size = null;
  if (version === VERSION_SIZE) {
    size = parts.pop();
    if (!Object.prototype.hasOwnProperty.call(SIZES, size)) return null;
  }
  const order = version === VERSION || version === VERSION_SIZE ? ORDER : version === "1" ? ORDER_V1 : null;
  if (!order || parts.length !== order.length) return null;
  if (![style, ...parts.flatMap(p => p.split(":"))].every(t => TOKEN.test(t))) return null;
  const input = {};
  order.forEach((cat, i) => { input[cat] = CATEGORIES[cat].hasFinish ? parts[i].split(":") : parts[i]; });
  if (version === "1") input.island = input.lower;
  const state = normalizeDesignState(input);
  if (!state) return null;
  const styleId = style === "-" ? null : style;
  if (styleId && !STYLES.some(s => s.id === styleId)) return null;
  return size ? { state, styleId, size } : { state, styleId };
}
