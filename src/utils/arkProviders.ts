export const d25Provider = { value: "volcengine-d25", label: "火山方舟 · D2.5" };

export function isArkProvider(provider?: string) {
  return provider === "volcengine" || provider === d25Provider.value;
}
