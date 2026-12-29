// Limits the forms and the API must agree on. Kept free of zod and the
// database client, so client components can import it.

export const MAX_NAME_LENGTH = 100;

// Far above real use. They stop one account from filling the database.
export const MAX_LISTS = 100;
export const MAX_ITEMS = 1000;
// Shows with saved episode progress.
export const MAX_SHOWS = 2000;
