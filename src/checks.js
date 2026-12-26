// Checks for data from outside the script: files and public databases.
export const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isId = (id) => typeof id === 'string' && /^[1-9]\d*$/.test(id);
export const isItem = (item) => isRecord(item) && isId(item.id) && typeof item.title === 'string';
