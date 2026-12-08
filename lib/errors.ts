/** An error whose message is safe to show to the customer. */
export class BookingError extends Error {}

export const READ_ONLY = "Your login is read-only. You can view everything you are allowed to see, but changes can only be made by an admin or manager.";
