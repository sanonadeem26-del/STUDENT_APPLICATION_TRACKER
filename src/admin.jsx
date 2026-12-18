import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import logo from './assets/uet.jpg';
import { supabase } from './lib/supabaseClient.js';
import './admin.css';

function AdminLogin() {
    const navigate = useNavigate();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError('');

        try {
            const { data, error: signInError } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            });

            if (signInError) throw signInError;
            if (!data.user) throw new Error('Sign-in did not return an account. Please try again.');

            const { data: adminProfile, error: profileError } = await supabase
                .from('admins')
                .select('id')
                .eq('id', data.user.id)
                .maybeSingle();

            if (profileError) throw profileError;
            if (!adminProfile) {
                await supabase.auth.signOut({ scope: 'local' });
                throw new Error('This account is not authorized for the Admin Panel. Ask an administrator to provision your account.');
            }

            navigate('/admin/dashboard', { replace: true });
        } catch (submitError) {
            setError(submitError.message || 'Unable to sign in. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <main className="admin-auth-page">
            <section className="admin-auth-card">
                <img className="admin-auth-logo" src={logo} alt="University of Engineering and Technology" />
                <p className="admin-eyebrow">STUDENT APPLICATION TRACKER</p>
                <h1>Admin sign in</h1>
                <p className="admin-muted">Sign in with an administrator account provisioned for this system.</p>

                <form className="admin-form" onSubmit={handleSubmit}>
                    <label htmlFor="admin-email">Email address</label>
                    <input
                        id="admin-email"
                        type="email"
                        autoComplete="username"
                        value={email}
                        onChange={event => setEmail(event.target.value)}
                        required
                    />

                    <label htmlFor="admin-password">Password</label>
                    <input
                        id="admin-password"
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={event => setPassword(event.target.value)}
                        required
                    />

                    {error && <p className="admin-error" role="alert">{error}</p>}

                    <button className="admin-primary-button" type="submit" disabled={loading}>
                        {loading ? 'Verifying…' : 'Sign in'}
                    </button>
                </form>

                <Link className="admin-back-link" to="/">Back to home</Link>
            </section>
        </main>
    );
}

export default AdminLogin;
