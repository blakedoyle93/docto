/** An evidence source longer than this (and not a link) is said to be long: by check, and by the add that writes it. */
export const SRC_LONG = 200;
export const srcTooLong = (src: string | undefined): src is string => src !== undefined && src.length > SRC_LONG && !/^https?:\/\//i.test(src);
