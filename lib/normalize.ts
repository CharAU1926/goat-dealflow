/** Adds https:// to a pasted web address such as "linkedin.com/in/you". Anything else is returned unchanged. */
export function withScheme(value: string) {
  const trimmed = value.trim();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]\S*)?$/i.test(trimmed) ? `https://${trimmed}` : trimmed;
}
