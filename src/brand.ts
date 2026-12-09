// The product's name and command, in one place. Every string the code prints or writes into a page is built from these.

/** The product name, as people read it. */
export const NAME = "Doctopus";
/** The command people type, and the prefix of the names a page and the server share (meta tags, the author header, element ids). */
export const CMD = "docto";
/** Environment variables are `${ENV_PREFIX}_<NAME>`. */
export const ENV_PREFIX = "DOCTO";
/** localStorage keys are `${STORAGE_PREFIX}-<name>`. */
export const STORAGE_PREFIX = "docto";

/** The header wordmark: the name in lowercase. */
export const WORDMARK = NAME.toLowerCase();
/** Page title: `<doc title> · Doctopus`. */
export const TITLE_SUFFIX = ` · ${NAME}`;
/** `<meta>` names the author page carries, and the request header it sends the token back in. */
export const META_AUTHOR = `${CMD}-author`;
export const META_BASE = `${CMD}-base`;
/** Author mode: what the last change was, when it can be undone. */
export const META_UNDO = `${CMD}-undo`;
/** `<meta>` that tells a page which doc it is (the doc id, see reviews.ts): what its comments are filed under. */
export const META_DOC = `${CMD}-doc`;
/** `<meta>` with the key a page keeps its own unsent comments and drafts under: the doc id plus a hash of id and title. */
export const META_DOC_KEY = `${CMD}-doc-key`;
/** `<meta>` with the doc title, carried in a comments export so the author can see what it was written on. */
export const META_DOC_TITLE = `${CMD}-doc-title`;
export const AUTHOR_HEADER = `x-${CMD}-author`;
/** Sent by the page on every reviews and ask call: the id of the doc the page shows (URI-encoded). The server refuses a call for another doc than the one it serves. */
/** Element id of the header mark, which the launcher draws again with <use>. */
export const MARK_ID = `${CMD}-mark`;
export const DOC_HEADER = `x-${CMD}-doc`;
/** Element ids for the data blocks a built page carries. */
export const FIGS_ID = `${CMD}-figs`;
export const BODIES_ID = `${CMD}-bodies`;
/** Every page: the raw body of each text record, for a reader's "Suggest a change" to prefill from. */
export const RAW_ID = `${CMD}-raw`;
/** Author mode: each record's field values as `set` takes them, for the Set menu. */
export const VALS_ID = `${CMD}-vals`;
/** Author mode: what the guided steps need to know about the doc (its sections, which records there are). */
export const GUIDE_ID = `${CMD}-guide`;

/** The id of the script block that carries a built page's saved comments. */
export const SAVED_ID = `${STORAGE_PREFIX}-saved`;
