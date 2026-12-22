/**
 * The practice salesperson: one made-up account for trying the CRM as sales
 * staff. ".test" can never be a real mail domain, so it can't collide with a
 * person. Real enquiries are never assigned to it and nothing is emailed to it.
 */
export const PRACTICE_EMAIL = "practice.sales@yaadigo.test";
export const PRACTICE_SOURCE = "practice";
export const isPractice = (user) => String(user?.email ?? "").toLowerCase() === PRACTICE_EMAIL;
