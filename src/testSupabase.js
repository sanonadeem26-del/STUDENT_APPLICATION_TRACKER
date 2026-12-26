import { supabase } from './lib/supabaseClient.js';

async function testConnection() {
    try {
        const { count, error } = await supabase
            .from('students')
            .select('id', { count: 'exact', head: true });

        if (error) throw error;

        console.log(`Supabase connected successfully. Student rows visible: ${count ?? 0}.`);
    } catch (error) {
        console.error('Supabase connection error:', error.message || error);
    }
}

testConnection();
