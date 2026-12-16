/**
 * Mobile numbers of the admins (organisers). Only these can register, delete, create
 * tournaments and run the auction. Use the international form: +91 and the 10 digits.
 *
 * Keep this list the same as the one in firestore.rules, which enforces it online.
 */
export const ADMIN_PHONES: readonly string[] = ['+910000000000'];
