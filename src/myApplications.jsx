
import './sdashboard.css';
import { Link, useNavigate } from 'react-router-dom';
import { useState, useEffect, useMemo } from 'react';
import { supabase } from './lib/supabaseClient';
import uetLogo from './assets/logo.png';
import NotificationBell from './components/NotificationBell.jsx';

function getStatusClass(status) {
    const value = (status || 'Pending')
        .toLowerCase()
        .replace(/\s+/g, '-');

    if (value === 'approved') return 'approved';
    if (value === 'rejected') return 'rejected';

    if (
        value === 'under-review' ||
        value === 'in-review'
    ) {
        return 'review';
    }

    return 'pending';
}

function formatDate(date) {
    if (!date) return 'Not available';

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
        return 'Not available';
    }

    return parsedDate.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
}

function MyApplications() {
    const navigate = useNavigate();

    const [studentName, setStudentName] = useState('');
    const [applications, setApplications] = useState([]);
    const [teacherNames, setTeacherNames] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('All');

    // Fetch student profile and applications
    useEffect(() => {
        let active = true;

        async function fetchApplications() {
            try {
                const {
                    data: authData,
                    error: authError
                } = await supabase.auth.getUser();

                if (authError || !authData.user) {
                    navigate('/student', { replace: true });
                    return;
                }

                const userId = authData.user.id;

                const [
                    profileResult,
                    applicationsResult
                ] = await Promise.all([

                    // Student profile
                    supabase
                        .from('students')
                        .select('id, full_name')
                        .eq('id', userId)
                        .maybeSingle(),

                    // Student applications
                    supabase
                        .from('applications')
                        .select(`
                            id,
                            student_id,
                            assigned_to,
                            application_type,
                            subject,
                            content,
                            urgency,
                            status,
                            ai_category,
                            ai_summary,
                            created_at,
                            updated_at
                        `)
                        .eq('student_id', userId)
                        .order('created_at', {
                            ascending: false
                        })
                ]);

                if (profileResult.error) {
                    throw profileResult.error;
                }

                if (applicationsResult.error) {
                    throw applicationsResult.error;
                }

                if (!profileResult.data) {
                    navigate('/student', { replace: true });
                    return;
                }

                const applicationRows = applicationsResult.data || [];
                const assignedTeacherIds = [...new Set(
                    applicationRows
                        .map(application => application.assigned_to)
                        .filter(Boolean)
                )];
                let teacherNameById = {};

                if (assignedTeacherIds.length > 0) {
                    const { data: teacherRows, error: teacherError } =
                        await supabase
                            .from('teachers')
                            .select('id, full_name')
                            .in('id', assignedTeacherIds);

                    if (teacherError) {
                        console.warn('Could not load assigned teacher names.');
                    } else {
                        teacherNameById = Object.fromEntries(
                            (teacherRows || []).map(teacher => [
                                teacher.id,
                                teacher.full_name,
                            ])
                        );
                    }
                }

                if (active) {
                    setStudentName(
                        profileResult.data.full_name || ''
                    );

                    setApplications(applicationRows);
                    setTeacherNames(teacherNameById);
                }

            } catch (err) {
                console.error(
                    'Applications loading error:',
                    err
                );

                if (active) {
                    setError(
                        err.message ||
                        'Could not load your applications.'
                    );
                }

            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        fetchApplications();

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
            setError('Could not log out. Please try again.');
            return;
        }

        navigate('/student', { replace: true });
    }

    // Search and filter applications
    const filteredApplications = useMemo(() => {
        return applications.filter(app => {
            const searchValue = search.toLowerCase();

            const matchesSearch =
                (app.application_type || '')
                    .toLowerCase()
                    .includes(searchValue) ||

                (app.subject || '')
                    .toLowerCase()
                    .includes(searchValue) ||

                (app.content || '')
                    .toLowerCase()
                    .includes(searchValue);

            const normalizedStatus = (
                app.status || 'Pending'
            ).toLowerCase();

            const matchesStatus =
                statusFilter === 'All' ||
                normalizedStatus === statusFilter.toLowerCase();

            return matchesSearch && matchesStatus;
        });
    }, [applications, search, statusFilter]);

    // Statistics
    const pendingCount = applications.filter(app =>
        ['pending', 'under review', 'in review'].includes(
            (app.status || 'Pending').toLowerCase()
        )
    ).length;

    const approvedCount = applications.filter(app =>
        (app.status || '').toLowerCase() === 'approved'
    ).length;

    // Student information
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

                    <Link to="/sdashboard">
                        <span className="student-nav-icon">⌂</span>
                        Dashboard
                    </Link>

                    <Link
                        to="/my-applications"
                        className="active"
                    >
                        <span className="student-nav-icon">▤</span>
                        My Applications
                    </Link>

                    <Link to="/new-application">
                        <span className="student-nav-icon">＋</span>
                        New Application
                    </Link>

                </nav>

                <div className="student-sidebar-bottom">

                    <div className="student-sidebar-help">
                        <span className="student-help-icon">✦</span>

                        <div>
                            <strong>Stay on track</strong>
                            <p>
                                Keep an eye on your application updates.
                            </p>
                        </div>
                    </div>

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
                        <strong>My Applications</strong>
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

                {/* Overview */}
                <section className="student-overview-section">

                    <div className="student-section-heading">

                        <div>
                            <span className="student-section-eyebrow">
                                APPLICATION MANAGEMENT
                            </span>

                            <h2>My Applications</h2>

                            <p>
                                View and track all your submitted applications.
                            </p>
                        </div>

                        <Link
                            to="/new-application"
                            className="student-create-button"
                        >
                            ＋ New Application
                        </Link>

                    </div>

                    {/* Statistics */}
                    <div className="student-stats">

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
                                {loading ? '—' : applications.length}
                            </p>

                            <h3>All Applications</h3>
                        </div>

                        <div className="student-card student-pending-card">
                            <div className="student-stat-top">
                                <div className="student-stat-icon pending-icon">
                                    ◷
                                </div>

                                <span className="student-stat-label">
                                    PENDING
                                </span>
                            </div>

                            <p className="student-number">
                                {loading ? '—' : pendingCount}
                            </p>

                            <h3>In Progress</h3>
                        </div>

                        <div className="student-card student-approved-card">
                            <div className="student-stat-top">
                                <div className="student-stat-icon approved-icon">
                                    ✓
                                </div>

                                <span className="student-stat-label">
                                    APPROVED
                                </span>
                            </div>

                            <p className="student-number">
                                {loading ? '—' : approvedCount}
                            </p>

                            <h3>Approved</h3>
                        </div>

                    </div>
                </section>

                {/* Application History */}
                <section className="student-applications">

                    <div className="student-applications-heading">
                        <div>
                            <span className="student-section-eyebrow">
                                YOUR RECORDS
                            </span>

                            <h2>Application History</h2>

                            <p>
                                Your newest and previous applications appear here.
                            </p>
                        </div>
                    </div>

                    {/* Search and Filters */}
                    <div className="student-filter-bar">

                        <input
                            type="search"
                            className="student-filter-input"
                            placeholder="Search by subject or application type..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />

                        <select
                            className="student-filter-input"
                            value={statusFilter}
                            onChange={e => setStatusFilter(e.target.value)}
                        >
                            <option value="All">All statuses</option>
                            <option value="Pending">Pending</option>
                            <option value="Under Review">Under Review</option>
                            <option value="Approved">Approved</option>
                            <option value="Rejected">Rejected</option>
                        </select>

                    </div>

                    {/* Error */}
                    {error && (
                        <div className="student-error-state">
                            <span>!</span>
                            <p>{error}</p>
                        </div>
                    )}

                    {/* Application List */}
                    {loading ? (

                        <div className="student-empty-state">
                            Loading your applications...
                        </div>

                    ) : applications.length === 0 ? (

                        <div className="student-empty-state">
                            <div className="student-empty-icon">▤</div>

                            <h3>No applications yet</h3>

                            <p>
                                You have not submitted any applications.
                                Your new applications will appear here.
                            </p>

                            <Link
                                to="/new-application"
                                className="student-create-button"
                            >
                                Create your first application
                            </Link>
                        </div>

                    ) : filteredApplications.length === 0 ? (

                        <div className="student-empty-state">
                            <h3>No matching applications</h3>

                            <p>
                                Try changing your search or status filter.
                            </p>
                        </div>

                    ) : (

                        <div className="student-table-container">

                            <table className="student-applications-table">

                                <thead>
                                    <tr>
                                        <th>Application</th>
                                        <th>Subject</th>
                                        <th>Submitted On</th>
                                        <th>Assigned Teacher</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {filteredApplications.map(app => (

                                        <tr key={app.id}>

                                            <td>
                                                <strong>
                                                    {app.application_type || 'Application'}
                                                </strong>
                                            </td>

                                            <td>
                                                <div>
                                                    <strong>
                                                        {app.subject || 'No subject'}
                                                    </strong>

                                                    <p>
                                                        {app.content
                                                            ? app.content.substring(0, 100) +
                                                            (app.content.length > 100 ? '...' : '')
                                                            : 'No description'}
                                                    </p>
                                                </div>
                                            </td>

                                            <td>
                                                {formatDate(app.created_at)}
                                            </td>

                                            <td>
                                                {app.assigned_to
                                                    ? teacherNames[app.assigned_to] || 'Teacher details unavailable'
                                                    : 'Head of department'}
                                            </td>

                                            <td>
                                                <span
                                                    className={`student-status-badge ${getStatusClass(app.status)}`}
                                                >
                                                    {app.status || 'Pending'}
                                                </span>
                                            </td>

                                            <td>
                                                <Link
                                                    to={`/sdashboard/applications/${app.id}`}
                                                    className="student-view-link"
                                                >
                                                    View Details →
                                                </Link>
                                            </td>

                                        </tr>

                                    ))}
                                </tbody>

                            </table>

                        </div>
                    )}

                    {!loading && applications.length > 0 && (
                        <div className="student-table-footer">
                            Showing {filteredApplications.length} of{' '}
                            {applications.length} applications
                        </div>
                    )}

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

export default MyApplications;
