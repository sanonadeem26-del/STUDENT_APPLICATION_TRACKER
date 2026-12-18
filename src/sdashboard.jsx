
import './sdashboard.css';
import { Link, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { supabase } from './lib/supabaseClient';
import uetLogo from './assets/logo.png';
import NotificationBell from './components/NotificationBell.jsx';

function dateInputValue(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function Dashboard() {
    const navigate = useNavigate();

    const [applications, setApplications] = useState([]);
    const [filters, setFilters] = useState({ search: '', status: '', type: '', fromDate: '', toDate: '' });
    const [studentName, setStudentName] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;

        async function fetchStudentData() {
            try {
                const { data: authData, error: authError } = await supabase.auth.getUser();
                if (authError || !authData.user) {
                    navigate('/student', { replace: true });
                    return;
                }

                const [profileResult, applicationsResult] = await Promise.all([
                    supabase
                        .from('students')
                        .select('full_name')
                        .eq('id', authData.user.id)
                        .maybeSingle(),
                    supabase
                        .from('applications')
                        .select('id, application_type, subject, description, created_at, status')
                        .eq('student_id', authData.user.id)
                        .order('created_at', { ascending: false }),
                ]);

                if (profileResult.error) throw profileResult.error;
                if (applicationsResult.error) throw applicationsResult.error;
                if (!profileResult.data) {
                    navigate('/student', { replace: true });
                    return;
                }

                if (active) {
                    setStudentName(profileResult.data.full_name ?? '');
                    setApplications(applicationsResult.data ?? []);
                }
            } catch (err) {
                if (active) setError(err.message || 'Could not load your applications.');
            } finally {
                if (active) setLoading(false);
            }
        }

        fetchStudentData();
        return () => { active = false; };
    }, [navigate]);

    async function handleLogout() {
        const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
        if (signOutError) {
            setError('Could not clear this session. Please try again.');
            return;
        }
        navigate('/student', { replace: true });
    }

    // Calculate dashboard statistics
    const totalApplications = applications.length;

    const pendingApplications = applications.filter(
        app => app.status === 'Pending'
    ).length;

    const approvedApplications = applications.filter(
        app => app.status === 'Approved'
    ).length;
    const filteredApplications = applications.filter(app => {
        const searchText = filters.search.trim().toLocaleLowerCase();
        const matchesSearch = !searchText || [app.subject, app.description, app.application_type]
            .some(value => String(value ?? '').toLocaleLowerCase().includes(searchText));
        const applicationDate = dateInputValue(app.created_at);
        return matchesSearch
            && (!filters.status || app.status === filters.status)
            && (!filters.type || app.application_type === filters.type)
            && (!filters.fromDate || applicationDate >= filters.fromDate)
            && (!filters.toDate || applicationDate <= filters.toDate);
    });
    const updateFilter = event => setFilters(current => ({ ...current, [event.target.name]: event.target.value }));
    const hasFilters = Object.values(filters).some(Boolean);

    return (
        <div className="student-dashboard">

            {/* Sidebar */}
            <aside className="student-sidebar">
                <img className="student-portal-logo" src={uetLogo} alt="University of Engineering and Technology Lahore" />
                <h2>Student Portal</h2>

                <nav>
                    <Link to="/sdashboard" className="active">
                        Dashboard
                    </Link>

                    <Link to="/new-application">
                        New Application
                    </Link>

                    <button type="button" onClick={handleLogout}>
                        Logout
                    </button>
                </nav>
            </aside>

            {/* Main Content */}
            <main className="student-main">

                <header className="student-header">
                    <div>
                        <p className="student-welcome-label">Welcome back,</p>
                        <h1>{studentName || 'Student'} <span aria-hidden="true">👋</span></h1>
                        <p>Manage your applications and stay updated.</p>
                    </div>

                    <div className="student-header-actions">
                        <NotificationBell role="student" />
                        <span className="student-avatar">{studentName || 'S'}</span>
                    </div>
                </header>

                {/* Statistics */}
                <section className="student-stats">

                    <div className="student-card student-total-card">
                        <h3>Total Applications</h3>
                        <p className="student-number">
                            {loading ? '...' : totalApplications}
                        </p>
                        <span>Applications submitted</span>
                    </div>

                    <div className="student-card student-pending-card">
                        <h3>Pending</h3>
                        <p className="student-number">
                            {loading ? '...' : pendingApplications}
                        </p>
                        <span>Awaiting a response</span>
                    </div>

                    <div className="student-card student-approved-card">
                        <h3>Approved</h3>
                        <p className="student-number">
                            {loading ? '...' : approvedApplications}
                        </p>
                        <span>Successfully approved</span>
                    </div>

                </section>

                {/* Recent Applications */}
                <section className="student-applications">
                    <div className="student-applications-heading">
                        <h2><span aria-hidden="true">☷</span> Recent Applications</h2>
                        <Link to="/new-application" className="student-create-button">+ Create New Application <span aria-hidden="true">➤</span></Link>
                    </div>

                    {!loading && !error && applications.length > 0 && <div className="application-filters" role="search" aria-label="Filter applications">
                        <label>Search<input name="search" value={filters.search} onChange={updateFilter} placeholder="Subject, description, application type" /></label>
                        <label>Status<select name="status" value={filters.status} onChange={updateFilter}><option value="">All statuses</option>{['Pending', 'Approved', 'Rejected'].map(value => <option key={value}>{value}</option>)}</select></label>
                        <label>Application type<select name="type" value={filters.type} onChange={updateFilter}><option value="">All types</option>{[...new Set(applications.map(app => app.application_type).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></label>
                        <label>From date<input type="date" name="fromDate" value={filters.fromDate} onChange={updateFilter} /></label>
                        <label>To date<input type="date" name="toDate" value={filters.toDate} onChange={updateFilter} /></label>
                        {hasFilters && <button type="button" className="application-filter-clear" onClick={() => setFilters({ search: '', status: '', type: '', fromDate: '', toDate: '' })}>Clear filters</button>}
                    </div>}

                    {loading ? (
                        <p>Loading applications...</p>
                    ) : error ? (
                        <p>{error}</p>
                    ) : applications.length === 0 ? (
                        <p>No applications submitted yet.</p>
                    ) : filteredApplications.length === 0 ? (
                        <p className="application-filter-empty">No applications match your search and filters. Adjust or clear the filters to see applications.</p>
                    ) : (
                        <table>
                            <thead>
                                <tr>
                                    <th>Application Type</th>
                                    <th>Date</th>
                                    <th>Status</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredApplications.map(app => (
                                    <tr key={app.id}>
                                        <td><Link className="student-application-link" to={`/sdashboard/applications/${app.id}`}>{app.application_type}</Link></td>

                                        <td>
                                            {new Date(app.created_at).toLocaleDateString(
                                                'en-GB',
                                                {
                                                    day: '2-digit',
                                                    month: 'short',
                                                    year: 'numeric'
                                                }
                                            )}
                                        </td>

                                        <td>
                                            <span className={`status ${app.status.toLowerCase()}`}>
                                                {app.status}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}

                </section>

            </main>
        </div>
    );
}

export default Dashboard;
