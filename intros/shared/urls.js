// Data links may leave the site. Media and the embedded CV may not.
export function externalLink(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  return ["http:", "https:", "mailto:"].includes(new URL(value).protocol) ? value : null;
}

export function localMedia(value, base = document.baseURI) {
  if (!value || !URL.canParse(value, base)) return null;
  const url = new URL(value, base);
  return ["http:", "https:"].includes(url.protocol) && url.origin === location.origin ? url.href : null;
}
