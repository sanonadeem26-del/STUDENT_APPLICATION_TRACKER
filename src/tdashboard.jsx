
import './tdashboard.css';
import { Link, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { supabase } from './lib/supabaseClient';
import uetLogo from './assets/logo.png';
import NotificationBell from './components/NotificationBell.jsx';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function dateInputValue(value) {
    if (!value) return '';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '';

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')
    ].join('-');
}

function normalizeUrgency(value) {
    const urgency = (value || 'Normal').trim().toLowerCase();
    if (['high', 'urgent', 'high urgency'].includes(urgency)) return 'high';
    if (['low', 'low urgency'].includes(urgency)) return 'low';
    if (['normal', 'moderate', 'moderately urgent', 'medium'].includes(urgency)) return 'normal';
    return urgency;
}

function urgencyLabel(value) {
    const normalized = normalizeUrgency(value);
    return normalized === 'high' ? 'High' : normalized === 'low' ? 'Low' : normalized === 'normal' ? 'Normal' : value || 'Normal';
}

function TDashboard({ showAllApplications = false }) {
    const navigate = useNavigate();

    const [applications, setApplications] = useState([]);

    const [filters, setFilters] = useState({
        search: '',
        status: 'all',
        type: 'all',
        urgency: 'all',
        date: ''
    });

    const [teacherName, setTeacherName] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;

        async function loadDashboard() {
            setLoading(true);
            setError('');

            try {
                const {
                    data: authData,
                    error: authError
                } = await supabase.auth.getUser();

                if (authError || !authData?.user) {
                    navigate('/teacher', { replace: true });
                    return;
                }

                const teacherId = authData.user.id;

                const [teacherResult, applicationResult] = await Promise.all([
                    supabase
                        .from('teachers')
                        .select('full_name')
                        .eq('id', teacherId)
                        .maybeSingle(),

                    supabase
                        .from('applications')
                        .select(`
                            id,
                            application_type,
                            subject,
                            content,
                            urgency,
                            created_at,
                            status,
                            student:students!applications_student_id_fkey(
                                full_name,
                                student_number,
                                department,
                                semester
                            )
                        `)
                        .eq('assigned_to', teacherId)
                        .order('created_at', { ascending: false })
                ]);

                if (teacherResult.error) {
                    throw teacherResult.error;
                }

                if (applicationResult.error) {
                    throw applicationResult.error;
                }

                if (!active) return;

                if (!teacherResult.data) {
                    navigate('/teacher', { replace: true });
                    return;
                }

                setTeacherName(
                    teacherResult.data.full_name || 'Teacher'
                );

                setApplications(applicationResult.data || []);

            } catch (err) {
                console.error('Teacher dashboard error:', err);

                if (active) {
                    setError(
                        err.message || 'Unable to load dashboard.'
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        loadDashboard();

        return () => {
            active = false;
        };
    }, [navigate]);

    async function handleLogout() {
        const confirmed = window.confirm(
            'Are you sure you want to log out?'
        );

        if (!confirmed) return;

        await supabase.auth.signOut({ scope: 'local' });

        navigate('/teacher', { replace: true });
    }

    const totalApplications = applications.length;

    const pendingApplications = applications.filter(
        app => app.status?.toLowerCase() === 'pending'
    ).length;

    const approvedApplications = applications.filter(
        app => app.status?.toLowerCase() === 'approved'
    ).length;

    const rejectedApplications = applications.filter(
        app => app.status?.toLowerCase() === 'rejected'
    ).length;

    const applicationTypes = [...new Set(applications.map(app => app.application_type).filter(Boolean))].sort();

    const filteredApplications = applications.filter(app => {
        const search = filters.search.toLowerCase();

        const studentName =
            app.student?.full_name?.toLowerCase() || '';

        const matchesSearch =
            !search ||
            app.subject?.toLowerCase().includes(search) ||
            app.content?.toLowerCase().includes(search) ||
            studentName.includes(search) ||
            app.student?.student_number?.toLowerCase().includes(search);

        const normalizedStatus = app.status?.toLowerCase();
        const matchesStatus = showAllApplications
            ? filters.status === 'all' || normalizedStatus === filters.status
            : app.status?.toLowerCase() === 'pending';

        const matchesType =
            filters.type === 'all' ||
            app.application_type === filters.type;

        const matchesUrgency =
            filters.urgency === 'all' ||
            normalizeUrgency(app.urgency) === filters.urgency;

        const applicationDate = dateInputValue(app.created_at);

        const matchesDate =
            !filters.date || applicationDate === filters.date;

        return (
            matchesSearch &&
            matchesStatus &&
            matchesType &&
            matchesUrgency &&
            matchesDate
        );
    });

    function updateFilter(name, value) {
        setFilters(previous => ({
            ...previous,
            [name]: value
        }));
    }

    function clearFilters() {
        setFilters({
            search: '',
            status: 'all',
            type: 'all',
            urgency: 'all',
            date: ''
        });
    }

    function formatDate(value) {
        if (!value) return '—';

        return new Date(value).toLocaleDateString('en-PK', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        });
    }

    function statusClass(status) {
        return (status || 'pending')
            .toLowerCase()
            .replace(/\s+/g, '-');
    }

    if (loading) {
        return (
            <div className="teacher-loading">
                Loading teacher dashboard...
            </div>
        );
    }

    return (
        <div className="teacher-dashboard">

            <aside className="teacher-sidebar">

                <div className="teacher-brand">
                    <img src={uetLogo} alt="UET Logo" />

                    <div>
                        <h2>UET Portal</h2>
                        <span>Teacher Panel</span>
                    </div>
                </div>

                <nav className="teacher-nav">

                    <Link to="/tdashboard" className={`teacher-nav-link${showAllApplications ? '' : ' active'}`}>
                        <span>▦</span> Dashboard
                    </Link>

                    <Link to="/tdashboard/all-applications" className={`teacher-nav-link${showAllApplications ? ' active' : ''}`}>
                        <span>▤</span> Applications
                    </Link>

                </nav>

                <div className="teacher-sidebar-bottom">
                    <button
                        type="button"
                        className="teacher-logout"
                        onClick={handleLogout}
                    >
                        <span>↪</span> Logout
                    </button>
                </div>

            </aside>

            <main className="teacher-main">

                <header className="teacher-topbar">

                    <div>
                        <span className="teacher-eyebrow">
                            TEACHER PORTAL
                        </span>

                        <h1>Dashboard</h1>
                    </div>

                    <div className="teacher-topbar-actions">

                        <NotificationBell role="teacher" />

                        <div className="teacher-user">
                            <div className="teacher-avatar">
                                {teacherName.charAt(0).toUpperCase()}
                            </div>

                            <span>{teacherName}</span>
                        </div>

                    </div>

                </header>

                {error && (
                    <div className="teacher-error" role="alert">
                        {error}
                    </div>
                )}

                <section className="teacher-welcome">

                    <div>
                        <span>WELCOME BACK</span>

                        <h2>Hello, {teacherName}!</h2>

                        <p>
                            Manage student applications and review requests
                            from your dashboard.
                        </p>
                    </div>

                    <div className="teacher-welcome-icon">✦</div>

                </section>

                <section className="teacher-stats">

                    <div className="teacher-stat-card">
                        <span className="teacher-stat-label">
                            Total Applications
                        </span>

                        <h2>{totalApplications}</h2>

                        <p>Assigned to you</p>
                    </div>

                    <div className="teacher-stat-card">
                        <span className="teacher-stat-label">Pending</span>

                        <h2>{pendingApplications}</h2>

                        <p>Awaiting review</p>
                    </div>

                    <div className="teacher-stat-card">
                        <span className="teacher-stat-label">Approved</span>

                        <h2>{approvedApplications}</h2>

                        <p>Approved applications</p>
                    </div>

                    <div className="teacher-stat-card">
                        <span className="teacher-stat-label">Rejected</span>

                        <h2>{rejectedApplications}</h2>

                        <p>Rejected applications</p>
                    </div>

                </section>

                <section className="teacher-card teacher-applications">

                    <div className="teacher-section-heading">

                        <div>
                            <h2>{showAllApplications ? 'All Applications' : 'Pending Applications'}</h2>
                            <p>{showAllApplications ? 'Review your complete assigned application list.' : 'Your latest unapproved applications.'}</p>
                        </div>

                        <Link to="/tdashboard/all-applications" className="teacher-view-all">
                            {showAllApplications ? 'All Applications' : 'View All'}
                        </Link>

                    </div>

                    <div className={`teacher-filters ${showAllApplications ? 'teacher-filters-all' : 'teacher-filters-dashboard'}`}>

                        <input
                            type="search"
                            placeholder="Search student or application..."
                            value={filters.search}
                            onChange={e =>
                                updateFilter('search', e.target.value)
                            }
                        />

                        {showAllApplications ? (
                            <select
                                value={filters.status}
                                onChange={e => updateFilter('status', e.target.value)}
                                aria-label="Filter by application status"
                            >
                                <option value="all">All Statuses</option>
                                <option value="pending">Pending / Unapproved</option>
                                <option value="approved">Approved</option>
                                <option value="rejected">Rejected</option>
                            </select>
                        ) : null}

                        <select
                            value={filters.type}
                            onChange={e =>
                                updateFilter('type', e.target.value)
                            }
                        >
                            <option value="all">All Types</option>
                            {applicationTypes.map(type => <option key={type} value={type}>{type}</option>)}
                        </select>

                        <select
                            value={filters.urgency}
                            onChange={e =>
                                updateFilter('urgency', e.target.value)
                            }
                        >
                            <option value="all">All Urgency</option>
                            <option value="high">High</option>
                            <option value="normal">Normal</option>
                            <option value="low">Low</option>
                        </select>

                        <input
                            type="date"
                            aria-label="Filter by date"
                            value={filters.date}
                            onChange={e =>
                                updateFilter('date', e.target.value)
                            }
                        />

                        <button
                            type="button"
                            onClick={clearFilters}
                            className="teacher-clear-filters"
                        >
                            Clear
                        </button>

                    </div>

                    <div className="teacher-table-wrapper">

                        <table className="teacher-table">

                            <thead>
                                <tr>
                                    <th>Student</th>
                                    <th>Application</th>
                                    <th>Type</th>
                                    <th>Date</th>
                                    <th>Urgency</th>
                                    <th>Status</th>
                                    <th aria-label="View"></th>
                                </tr>
                            </thead>

                            <tbody>

                                {filteredApplications.length === 0 ? (

                                    <tr>
                                        <td colSpan="7" className="teacher-empty">
                                            No applications found.
                                        </td>
                                    </tr>

                                ) : (

                                    (showAllApplications ? filteredApplications : filteredApplications.slice(0, 8)).map(app => (

                                        <tr key={app.id}>

                                            <td>
                                                {app.student?.full_name || 'Student'}
                                            </td>

                                            <td className="teacher-subject">
                                                {app.subject || 'Untitled'}
                                            </td>

                                            <td>
                                                {app.application_type || '—'}
                                            </td>

                                            <td>{formatDate(app.created_at)}</td>

                                            <td>{urgencyLabel(app.urgency)}</td>

                                            <td>
                                                <span
                                                    className={`teacher-status ${statusClass(app.status)}`}
                                                >
                                                    {app.status || 'Pending'}
                                                </span>
                                            </td>

                                            <td>
                                                <Link
                                                    to={`/tdashboard/applications/${app.id}`}
                                                    className="teacher-detail-link teacher-application-view"
                                                >
                                                    View
                                                </Link>
                                            </td>

                                        </tr>

                                    ))

                                )}

                            </tbody>

                        </table>

                    </div>

                    <div className="teacher-table-footer">
                        Showing {showAllApplications ? filteredApplications.length : Math.min(filteredApplications.length, 8)} of{' '}
                        {filteredApplications.length} applications
                    </div>

                </section>

            </main>

        </div>
    );
}

export default TDashboard;
