import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';

/**
 * End the room for everyone: delete the game. Players, rounds, answers and votes
 * are removed by ON DELETE CASCADE. Phones and the TV see the room disappear
 * (404 from /state) on their next poll. Safe to call more than once.
 */
export const POST: RequestHandler = async ({ params }) => {
	try {
		const { roomId } = params;

		const { error: deleteError } = await supabase.from('games').delete().eq('room_code', roomId);

		if (deleteError) {
			console.error('Error ending room:', deleteError);
			return json({ error: 'Failed to end room' }, { status: 500 });
		}

		// Row-level security can make a delete silently remove nothing; check it worked
		const { count } = await supabase
			.from('games')
			.select('id', { count: 'exact', head: true })
			.eq('room_code', roomId);

		if (count) {
			console.error('End room: games row was not deleted (check Supabase RLS delete policies)');
			return json({ error: 'Failed to end room' }, { status: 500 });
		}

		return json({ success: true });
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
