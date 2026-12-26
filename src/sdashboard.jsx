
import './sdashboard.css';
import { Link, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { supabase } from './lib/supabaseClient';
import uetLogo from './assets/logo.png';
import NotificationBell from './components/NotificationBell.jsx';

function Dashboard() {
    const navigate = useNavigate();

    const [studentName, setStudentName] = useState('');
    const [counts, setCounts] = useState({
        total: 0,
        pending: 0,
        approved: 0
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;

        async function fetchStudentData() {
            try {
                // Get logged-in user
                const { data: authData, error: authError } =
                    await supabase.auth.getUser();

                if (authError || !authData.user) {
                    navigate('/student', { replace: true });
                    return;
                }

                const userId = authData.user.id;

                // Fetch student profile and applications
                const [profileResult, applicationsResult] =
                    await Promise.all([
                        supabase
                            .from('students')
                            .select(
                                'id, full_name, email, department, student_number, semester'
                            )
                            .eq('id', userId)
                            .maybeSingle(),

                        supabase
                            .from('applications')
                            .select('id, status')
                            .eq('student_id', userId)
                    ]);

                if (profileResult.error) {
                    throw profileResult.error;
                }

                if (applicationsResult.error) {
                    throw applicationsResult.error;
                }

                if (!profileResult.data) {
                    setError(
                        'Your student profile was not found. Please contact the administrator.'
                    );
                    return;
                }

                if (active) {
                    const applications = applicationsResult.data ?? [];

                    setStudentName(
                        profileResult.data.full_name ?? 'Student'
                    );

                    setCounts({
                        total: applications.length,

                        pending: applications.filter(
                            app =>
                                app.status?.toLowerCase() === 'pending'
                        ).length,

                        approved: applications.filter(
                            app =>
                                app.status?.toLowerCase() === 'approved'
                        ).length
                    });
                }
            } catch (err) {
                console.error('Dashboard loading error:', err);

                if (active) {
                    setError(
                        err.message || 'Could not load your dashboard.'
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        fetchStudentData();

        return () => {
            active = false;
        };
    }, [navigate]);

    // Logout
    async function handleLogout() {
        const { error: signOutError } =
            await supabase.auth.signOut({
                scope: 'local'
            });

        if (signOutError) {
            setError('Could not clear this session. Please try again.');
            return;
        }

        navigate('/student', { replace: true });
    }

    // Student initials and first name
    const firstName =
        studentName.trim().split(/\s+/)[0] || 'Student';

    const initials = studentName
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0].toUpperCase())
        .join('') || 'S';

    return (
        <div className="student-dashboard">

            {/* Sidebar */}
            <aside className="student-sidebar">

                <div className="student-brand">
                    <div className="student-brand-logo">
                        <img
                            className="student-portal-logo"
                            src={uetLogo}
                            alt="UET Lahore"
                        />
                    </div>

                    <div className="student-brand-text">
                        <h2>UET Lahore</h2>
                        <span>Student Portal</span>
                    </div>
                </div>

                <nav className="student-navigation">

                    <Link to="/sdashboard" className="active">
                        <span className="student-nav-icon">⌂</span>
                        <span>Dashboard</span>
                    </Link>

                    <Link to="/my-applications">
                        <span className="student-nav-icon">▤</span>
                        <span>My Applications</span>
                    </Link>

                    <Link to="/new-application">
                        <span className="student-nav-icon">＋</span>
                        <span>New Application</span>
                    </Link>

                </nav>

                <div className="student-sidebar-bottom">

                    <button
                        type="button"
                        className="student-logout-button"
                        onClick={handleLogout}
                    >
                        <span className="student-nav-icon">↪</span>
                        Logout
                    </button>

                    <div className="student-sidebar-footer">
                        <span>University of Engineering</span>
                        <span>& Technology, Lahore</span>
                    </div>

                </div>
            </aside>

            {/* Main Content */}
            <main className="student-main">

                {/* Topbar */}
                <header className="student-topbar">

                    <div className="student-breadcrumb">
                        <span>Student Portal</span>
                        <span className="breadcrumb-divider">/</span>
                        <strong>Dashboard</strong>
                    </div>

                    <div className="student-header-actions">

                        <div className="student-notification-wrapper">
                            <NotificationBell role="student" />
                        </div>

                        <div className="student-profile">

                            <div className="student-avatar">
                                {initials}
                            </div>

                            <div className="student-profile-info">
                                <strong>
                                    {studentName || 'Student'}
                                </strong>
                                <span>Student Account</span>
                            </div>

                        </div>
                    </div>
                </header>

                {/* Welcome Banner */}
                <section className="student-welcome-banner">

                    <div className="student-welcome-content">

                        <span className="student-welcome-tag">
                            UET LAHORE · STUDENT SERVICES
                        </span>

                        <h1>
                            Welcome back, {firstName}!
                        </h1>

                        <p>
                            Your academic journey, all in one place.
                            Create applications and stay updated on every step.
                        </p>

                        <Link
                            to="/new-application"
                            className="student-banner-button"
                        >
                            Create an application <span>→</span>
                        </Link>

                    </div>

                    <div
                        className="student-banner-decoration"
                        aria-hidden="true"
                    >
                        <div className="student-banner-circle">
                            <span>✦</span>
                        </div>

                        <div className="student-banner-orbit orbit-one" />
                        <div className="student-banner-orbit orbit-two" />
                    </div>

                    <div className="student-banner-bottom">
                        <span>APPLY</span>
                        <span>•</span>
                        <span>TRACK</span>
                        <span>•</span>
                        <span>GET UPDATES</span>
                    </div>

                </section>

                {/* Application Overview */}
                <section className="student-overview-section">

                    <div className="student-section-heading">

                        <div>
                            <span className="student-section-eyebrow">
                                YOUR OVERVIEW
                            </span>

                            <h2>Application Overview</h2>

                            <p>
                                A quick look at your application activity.
                            </p>
                        </div>

                    </div>

                    {/* Error Message */}
                    {error && (
                        <div className="student-error-state">
                            <span>!</span>
                            <p>{error}</p>
                        </div>
                    )}

                    {/* Statistics */}
                    <div className="student-stats">

                        {/* Total Applications */}
                        <div className="student-card student-total-card">

                            <div className="student-stat-top">
                                <div className="student-stat-icon total-icon">
                                    ▤
                                </div>

                                <span className="student-stat-label">
                                    TOTAL
                                </span>
                            </div>

                            <p className="student-number">
                                {loading ? '—' : counts.total}
                            </p>

                            <h3>Total Applications</h3>

                            <span className="student-stat-description">
                                All applications submitted
                            </span>

                        </div>

                        {/* Pending Applications */}
                        <div className="student-card student-pending-card">

                            <div className="student-stat-top">
                                <div className="student-stat-icon pending-icon">
                                    ◷
                                </div>

                                <span className="student-stat-label">
                                    IN REVIEW
                                </span>
                            </div>

                            <p className="student-number">
                                {loading ? '—' : counts.pending}
                            </p>

                            <h3>Pending Applications</h3>

                            <span className="student-stat-description">
                                Awaiting a response
                            </span>

                        </div>

                        {/* Approved Applications */}
                        <div className="student-card student-approved-card">

                            <div className="student-stat-top">
                                <div className="student-stat-icon approved-icon">
                                    ✓
                                </div>

                                <span className="student-stat-label">
                                    COMPLETED
                                </span>
                            </div>

                            <p className="student-number">
                                {loading ? '—' : counts.approved}
                            </p>

                            <h3>Approved Applications</h3>

                            <span className="student-stat-description">
                                Successfully approved
                            </span>

                        </div>

                    </div>
                </section>

                {/* Footer */}
                <footer className="student-page-footer">
                    <span>
                        © University of Engineering & Technology, Lahore
                    </span>

                    <span>
                        Student Application Tracker
                    </span>
                </footer>

            </main>
        </div>
    );
}

export default Dashboard;
