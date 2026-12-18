import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';

function RequireStudent({ children }) {
    const [state, setState] = useState('checking');
    const [error, setError] = useState('');

    const checkStudent = useCallback(async () => {
        const { data, error: authError } = await supabase.auth.getUser();
        if (authError || !data.user) {
            await supabase.auth.signOut({ scope: 'local' });
            return { state: 'unauthenticated' };
        }

        const { data: profile, error: profileError } = await supabase
            .from('students')
            .select('id')
            .eq('id', data.user.id)
            .maybeSingle();

        if (profileError) {
            return { state: 'error', error: profileError.message };
        }
        return { state: profile ? 'authorized' : 'needs-profile' };
    }, []);

    useEffect(() => {
        let active = true;
        checkStudent().then(result => {
            if (!active) return;
            setError(result.error ?? '');
            setState(result.state);
        });
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT') setState('unauthenticated');
        });
        return () => { active = false; subscription.unsubscribe(); };
    }, [checkStudent]);

    async function retryCheck() {
        setError('');
        setState('checking');
        const result = await checkStudent();
        setError(result.error ?? '');
        setState(result.state);
    }

    if (state === 'checking') {
        return <main className="student-auth-state">Checking your student session…</main>;
    }
    if (state === 'unauthenticated' || state === 'needs-profile') {
        return <Navigate to="/student" replace />;
    }
    if (state === 'error') {
        return (
            <main className="student-auth-state" role="alert">
                <p>We could not verify your student access: {error}</p>
                <button type="button" onClick={retryCheck}>Try again</button>
                <a href="/student">Go to student sign in</a>
            </main>
        );
    }

    return children;
}

export default RequireStudent;
