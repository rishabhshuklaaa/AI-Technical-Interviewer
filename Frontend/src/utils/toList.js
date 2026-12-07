const ignoredLabels = new Set(['none', 'insufficient data']);

const splitItems = (value) => String(value)
  .split(/[\n;•]+/)
  .map((item) => item.replace(/^\s*[-*]\s*/, '').trim())
  .filter((item) => item && !ignoredLabels.has(item.toLowerCase()));

export const toList = (value) => {
  if (value == null) return [];
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((item) => item == null ? [] : splitItems(item));
};

export default toList;
