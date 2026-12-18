import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import logo from './assets/uet.jpg';
import './teacher.css';
import { supabase } from './lib/supabaseClient.js';

async function getTeacherProfile(userId) {
    return supabase
        .from('teachers')
        .select('id, full_name')
        .eq('id', userId)
        .maybeSingle();
}

function Teacher() {
    const navigate = useNavigate();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        async function restoreTeacherSession() {
            const { data, error: authError } = await supabase.auth.getUser();
            if (!active || authError || !data.user) return;

            const { data: profile, error: profileError } = await getTeacherProfile(data.user.id);
            if (!active) return;
            if (profileError) {
                setError(profileError.message);
            } else if (profile) {
                navigate('/tdashboard', { replace: true });
            } else {
                await supabase.auth.signOut({ scope: 'local' });
            }
        }
        restoreTeacherSession();
        return () => { active = false; };
    }, [navigate]);

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError('');

        try {
            const { data, error: authError } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            });
            if (authError) throw authError;
            if (!data.user) throw new Error('Sign-in did not return an account. Please try again.');

            const { data: profile, error: profileError } = await getTeacherProfile(data.user.id);
            if (profileError) throw profileError;
            if (!profile) {
                await supabase.auth.signOut({ scope: 'local' });
                throw new Error('This account is not authorized as a teacher. Contact an administrator.');
            }

            navigate('/tdashboard', { replace: true });
        } catch (submitError) {
            setError(submitError.message || 'Unable to sign in. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <>
            <div className="theader">
                <img src={logo} alt="University logo" width="150" />
            </div>
            <main className="tbody">
                <h1 className="answer">TEACHER SIGN IN</h1>
                <form className="student-auth-form" onSubmit={handleSubmit}>
                    <label className="student-field-label" htmlFor="teacher-email">EMAIL ADDRESS</label>
                    <input
                        id="teacher-email"
                        className="it"
                        type="email"
                        autoComplete="username"
                        placeholder="you@example.com"
                        value={email}
                        onChange={event => setEmail(event.target.value)}
                        required
                    />

                    <label className="student-field-label" htmlFor="teacher-password">PASSWORD</label>
                    <input
                        id="teacher-password"
                        className="it2"
                        type="password"
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={event => setPassword(event.target.value)}
                        required
                    />

                    {error && <p className="student-auth-error" role="alert">{error}</p>}
                    <div className="c">
                        <button className="login1" type="submit" disabled={loading}>
                            {loading ? 'PLEASE WAIT…' : 'LOGIN'}
                        </button>
                    </div>
                </form>
                <div className="x"><Link to="/">Back to Home</Link></div>
            </main>
        </>
    );
}

export default Teacher;
