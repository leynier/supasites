export const EXPIRY_OPTIONS = [
  { value: "never", label: "Never", days: null },
  { value: "1", label: "1 day", days: 1 },
  { value: "7", label: "7 days", days: 7 },
  { value: "30", label: "30 days", days: 30 },
] as const;

export function expiryOption(value: string) {
  return EXPIRY_OPTIONS.find((option) => option.value === value);
}
