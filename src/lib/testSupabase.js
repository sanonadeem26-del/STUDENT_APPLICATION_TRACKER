
import { supabase } from './supabaseClient.js';

async function testSupabase() {
    const { data, error } = await supabase
        .from('students')
        .select('*');

    if (error) {
        console.error('Supabase connection error:', error.message);
        return;
    }

    console.log('Students table connected successfully:', data);
}

testSupabase();
