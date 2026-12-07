/** Lowercase hex, the form the lore CLI prints repository ids in. */
export function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
