import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import logo from './assets/uet.jpg';
import './student.css';
import { ensureStudentProfile } from './lib/studentAuth.js';
import { supabase } from './lib/supabaseClient.js';

const emptyProfile = {
    full_name: '',
    student_number: '',
    department: '',
    semester: '',
};

function profileFromMetadata(metadata = {}) {
    return {
        full_name: metadata.full_name ?? '',
        student_number: metadata.student_number ?? '',
        department: metadata.department ?? '',
        semester: metadata.semester == null ? '' : String(metadata.semester),
    };
}

function Student() {
    const navigate = useNavigate();
    const [mode, setMode] = useState('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [profile, setProfile] = useState(emptyProfile);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    async function finishStudentSignIn(user, profileDetails) {
        try {
            await ensureStudentProfile(user, profileDetails);
            navigate('/sdashboard', { replace: true });
        } catch (err) {
            if (err.code === 'ROLE_MISMATCH') {
                await supabase.auth.signOut({ scope: 'local' });
                setPassword('');
                setMode('login');
                setError(err.message);
                return;
            }
            setProfile(profileFromMetadata(profileDetails ?? user.user_metadata));
            setMode('recover');
            setError(err.message || 'We could not finish setting up your student profile.');
        }
    }

    useEffect(() => {
        let active = true;

        async function restoreSession() {
            const { data, error: sessionError } = await supabase.auth.getUser();
            if (!active || sessionError || !data.user) return;

            try {
                await ensureStudentProfile(data.user);
                if (active) navigate('/sdashboard', { replace: true });
            } catch (err) {
                if (!active) return;
                if (err.code === 'ROLE_MISMATCH') {
                    await supabase.auth.signOut({ scope: 'local' });
                    setError(err.message);
                    return;
                }
                setProfile(profileFromMetadata(data.user.user_metadata));
                setMode('recover');
                setError(err.message || 'Complete your student profile to continue.');
            }
        }

        restoreSession();
        return () => { active = false; };
    }, [navigate]);

    function switchMode(nextMode) {
        setMode(nextMode);
        setError('');
        setMessage('');
    }

    function updateProfile(event) {
        const { name, value } = event.target;
        setProfile(current => ({ ...current, [name]: value }));
    }

    async function handleLogin(event) {
        event.preventDefault();
        setLoading(true);
        setError('');
        setMessage('');

        try {
            const { data, error: authError } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            });

            if (authError) {
                setError(authError.message);
            } else if (data.user) {
                await finishStudentSignIn(data.user);
            } else {
                setError('Sign-in did not return a user. Please try again.');
            }
        } catch (err) {
            setError(err.message || 'Could not sign in. Check your connection and try again.');
        }

        setLoading(false);
    }

    async function handleRegistration(event) {
        event.preventDefault();
        setLoading(true);
        setError('');
        setMessage('');

        const semester = Number(profile.semester);
        if (!Number.isInteger(semester) || semester < 1) {
            setError('Enter a valid semester number.');
            setLoading(false);
            return;
        }

        const studentProfile = {
            full_name: profile.full_name.trim(),
            student_number: profile.student_number.trim(),
            department: profile.department.trim(),
            semester,
        };

        try {
            const { data, error: authError } = await supabase.auth.signUp({
                email: email.trim(),
                password,
                options: { data: studentProfile },
            });

            if (authError) {
                setError(authError.message);
            } else if (data.session && data.user) {
                await finishStudentSignIn(data.user, studentProfile);
            } else {
                setMessage('Check your email to confirm your account. After confirmation, sign in with the same email and password to finish setting up your student profile.');
                setPassword('');
                setMode('login');
            }
        } catch (err) {
            setError(err.message || 'Could not create your account. Check your connection and try again.');
        }

        setLoading(false);
    }

    async function handleProfileRecovery(event) {
        event.preventDefault();
        setLoading(true);
        setError('');
        setMessage('');

        const semester = Number(profile.semester);
        if (!Number.isInteger(semester) || semester < 1) {
            setError('Enter a valid semester number.');
            setLoading(false);
            return;
        }

        const { data, error: userError } = await supabase.auth.getUser();
        if (userError || !data.user) {
            setError('Your session has expired. Sign in again to finish your profile.');
            setMode('login');
            setPassword('');
            setLoading(false);
            return;
        }

        await finishStudentSignIn(data.user, {
            full_name: profile.full_name.trim(),
            student_number: profile.student_number.trim(),
            department: profile.department.trim(),
            semester,
        });
        setLoading(false);
    }

    const isProfileForm = mode === 'register' || mode === 'recover';

    return (
        <>
            <div className="sheader">
                <img src={logo} alt="University logo" width="150" />
            </div>
            <div className="sbody">
                <h1 className="question">
                    {mode === 'register' ? 'CREATE YOUR STUDENT ACCOUNT' : mode === 'recover' ? 'COMPLETE YOUR STUDENT PROFILE' : 'ENTER YOUR EMAIL ADDRESS:'}
                </h1>

                {mode !== 'recover' && (
                    <form className="student-auth-form" onSubmit={mode === 'register' ? handleRegistration : handleLogin}>
                        {mode === 'register' && (
                            <>
                                <label className="student-field-label" htmlFor="full_name">FULL NAME</label>
                                <input id="full_name" name="full_name" className="ik" value={profile.full_name} onChange={updateProfile} autoComplete="name" required />

                                <label className="student-field-label" htmlFor="student_number">STUDENT REGISTRATION NUMBER</label>
                                <input id="student_number" name="student_number" className="ik" value={profile.student_number} onChange={updateProfile} placeholder="e.g. 2024-CE-84" required />
                            </>
                        )}

                        <label className="student-field-label" htmlFor="student_email">EMAIL ADDRESS</label>
                        <input
                            id="student_email"
                            className="ik"
                            type="email"
                            placeholder="you@example.com"
                            autoComplete="email"
                            value={email}
                            onChange={event => setEmail(event.target.value)}
                            required
                        />

                        {isProfileForm && (
                            <>
                                <label className="student-field-label" htmlFor="department">DEPARTMENT</label>
                                <input id="department" name="department" className="ik" value={profile.department} onChange={updateProfile} required />

                                <label className="student-field-label" htmlFor="semester">SEMESTER</label>
                                <input id="semester" name="semester" className="ik" type="number" min="1" step="1" value={profile.semester} onChange={updateProfile} required />
                            </>
                        )}

                        <label className="student-field-label" htmlFor="student_password">PASSWORD</label>
                        <input
                            id="student_password"
                            className="ik2"
                            type="password"
                            placeholder="Enter your password"
                            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                            minLength={6}
                            value={password}
                            onChange={event => setPassword(event.target.value)}
                            required
                        />

                        <div className="d">
                            <button className="login2" type="submit" disabled={loading}>
                                {loading ? 'PLEASE WAIT…' : mode === 'register' ? 'CREATE ACCOUNT' : 'LOGIN'}
                            </button>
                        </div>
                    </form>
                )}

                {mode === 'recover' && (
                    <form className="student-auth-form" onSubmit={handleProfileRecovery}>
                        <label className="student-field-label" htmlFor="recover_full_name">FULL NAME</label>
                        <input id="recover_full_name" name="full_name" className="ik" value={profile.full_name} onChange={updateProfile} autoComplete="name" required />

                        <label className="student-field-label" htmlFor="recover_student_number">STUDENT REGISTRATION NUMBER</label>
                        <input id="recover_student_number" name="student_number" className="ik" value={profile.student_number} onChange={updateProfile} placeholder="e.g. 2024-CE-84" required />

                        <label className="student-field-label" htmlFor="recover_department">DEPARTMENT</label>
                        <input id="recover_department" name="department" className="ik" value={profile.department} onChange={updateProfile} required />

                        <label className="student-field-label" htmlFor="recover_semester">SEMESTER</label>
                        <input id="recover_semester" name="semester" className="ik" type="number" min="1" step="1" value={profile.semester} onChange={updateProfile} required />

                        <div className="d">
                            <button className="login2" type="submit" disabled={loading}>
                                {loading ? 'PLEASE WAIT…' : 'SAVE STUDENT PROFILE'}
                            </button>
                        </div>
                    </form>
                )}

                {error && <p className="student-auth-error" role="alert">{error}</p>}
                {message && <p className="student-auth-message" role="status">{message}</p>}

                {mode === 'login' && (
                    <p className="student-auth-switch">
                        New student? <button type="button" onClick={() => switchMode('register')}>Create an account</button>
                    </p>
                )}
                {mode === 'register' && (
                    <p className="student-auth-switch">
                        Already registered? <button type="button" onClick={() => switchMode('login')}>Sign in</button>
                    </p>
                )}
                {mode === 'recover' && (
                    <p className="student-auth-switch">
                        <button type="button" onClick={() => { setMode('login'); setError(''); }}>Return to sign in</button>
                    </p>
                )}

                <div className="x1">
                    <Link to="/">Back to Home</Link>
                </div>
            </div>
        </>
    );
}

export default Student;
