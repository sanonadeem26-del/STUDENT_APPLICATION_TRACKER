import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';

function RequireAdmin({ children }) {
    const [state, setState] = useState('checking');
    const [error, setError] = useState('');

    const verifyAdmin = useCallback(async () => {
        const { data, error: authError } = await supabase.auth.getUser();
        if (authError || !data.user) {
            await supabase.auth.signOut({ scope: 'local' });
            return { state: 'unauthenticated' };
        }

        const { data: profile, error: profileError } = await supabase
            .from('admins')
            .select('id')
            .eq('id', data.user.id)
            .maybeSingle();

        if (profileError) return { state: 'error', error: profileError.message };
        if (!profile) {
            await supabase.auth.signOut({ scope: 'local' });
            return { state: 'unauthorized' };
        }
        return { state: 'authorized' };
    }, []);

    useEffect(() => {
        let active = true;
        verifyAdmin().then(result => {
            if (!active) return;
            setError(result.error ?? '');
            setState(result.state);
        });
        const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
            if (event === 'SIGNED_OUT') setState('unauthenticated');
        });
        return () => { active = false; subscription.unsubscribe(); };
    }, [verifyAdmin]);

    async function retryVerification() {
        setError('');
        setState('checking');
        const result = await verifyAdmin();
        setError(result.error ?? '');
        setState(result.state);
    }

    if (state === 'checking') {
        return <main className="admin-state-page">Verifying administrator access…</main>;
    }
    if (state === 'unauthenticated' || state === 'unauthorized') {
        return <Navigate to="/admin" replace />;
    }
    if (state === 'error') {
        return (
            <main className="admin-state-page" role="alert">
                <p>We could not verify admin access: {error}</p>
                <button className="admin-primary-button" type="button" onClick={retryVerification}>Try again</button>
                <a className="admin-back-link" href="/admin">Go to Admin sign in</a>
            </main>
        );
    }
    return children;
}

export default RequireAdmin;
