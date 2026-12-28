/** Number of rounds in one game of Overlap. */
export const OVERLAP_TOTAL_ROUNDS = 3;

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th" ... */
export function ordinal(n: number): string {
	const rem100 = n % 100;
	if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
	return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** Players rate each other answer from 1 to this many stars. */
export const OVERLAP_MAX_RATING = 3;
