/** True when `a` is an array with the same items as `b`, in the same order. */
export const sameArray = (a, b) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);
