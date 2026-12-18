import './tdashboard.css';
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

function TDashboard() {
    const navigate = useNavigate();

    const [applications, setApplications] = useState([]);
    const [filters, setFilters] = useState({ search: '', status: '', type: '', urgency: '', fromDate: '', toDate: '' });
    const [teacherName, setTeacherName] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;

        async function fetchTeacherApplications() {
            try {
                const { data: authData, error: authError } = await supabase.auth.getUser();
                if (authError || !authData.user) {
                    navigate('/teacher', { replace: true });
                    return;
                }

                const [profileResult, applicationsResult] = await Promise.all([
                    supabase
                        .from('teachers')
                        .select('full_name')
                        .eq('id', authData.user.id)
                        .maybeSingle(),
                    supabase
                        .from('applications')
                        .select('id, application_type, subject, description, urgency, created_at, status, students(full_name)')
                        .eq('teacher_id', authData.user.id)
                        .order('created_at', { ascending: false }),
                ]);

                if (profileResult.error) throw profileResult.error;
                if (applicationsResult.error) throw applicationsResult.error;
                if (!profileResult.data) {
                    navigate('/teacher', { replace: true });
                    return;
                }

                if (active) {
                    setTeacherName(profileResult.data.full_name ?? '');
                    setApplications(applicationsResult.data ?? []);
                }
            } catch (err) {
                if (active) setError(err.message || 'Could not load assigned applications.');
            } finally {
                if (active) setLoading(false);
            }
        }

        fetchTeacherApplications();
        return () => { active = false; };
    }, [navigate]);

    async function handleLogout() {
        const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
        if (signOutError) {
            setError('Could not clear this session. Please try again.');
            return;
        }
        navigate('/teacher', { replace: true });
    }

    // Calculate statistics
    const totalApplications = applications.length;

    const pendingApplications = applications.filter(
        app => app.status === 'Pending'
    ).length;
    const filteredApplications = applications.filter(app => {
        const searchText = filters.search.trim().toLocaleLowerCase();
        const matchesSearch = !searchText || [app.subject, app.description, app.students?.full_name]
            .some(value => String(value ?? '').toLocaleLowerCase().includes(searchText));
        const applicationDate = dateInputValue(app.created_at);
        return matchesSearch
            && (!filters.status || app.status === filters.status)
            && (!filters.type || app.application_type === filters.type)
            && (!filters.urgency || app.urgency === filters.urgency)
            && (!filters.fromDate || applicationDate >= filters.fromDate)
            && (!filters.toDate || applicationDate <= filters.toDate);
    });
    const updateFilter = event => setFilters(current => ({ ...current, [event.target.name]: event.target.value }));
    const hasFilters = Object.values(filters).some(Boolean);

    return (
        <div className="teacher-dashboard">

            {/* Sidebar */}
            <aside className="teacher-sidebar">
                <img className="teacher-portal-logo" src={uetLogo} alt="University of Engineering and Technology Lahore" />
                <h2>Teacher Portal</h2>

                <nav>
                    <Link to="/tdashboard" className="active">
                        Dashboard
                    </Link>
                    <Link to="/teacher">
                        Applications
                    </Link>
                    <button type="button" onClick={handleLogout}>
                        Logout
                    </button>
                </nav>
            </aside>

            {/* Main Content */}
            <main className="teacher-main">

                <header className="teacher-header">
                    <div>
                        <p className="teacher-welcome-label">Welcome back,</p>
                        <h1>{teacherName || 'Teacher'} <span aria-hidden="true">👋</span></h1>
                        <p>Review and manage student applications.</p>
                    </div>
                    <div className="teacher-header-actions">
                        <NotificationBell role="teacher" />
                        <span className="teacher-avatar">{teacherName || 'T'}</span>
                    </div>
                </header>

                {/* Statistics */}
                <section className="teacher-stats">

                    <div className="teacher-card">
                        <h3>Total Applications</h3>
                        <p className="teacher-number">
                            {loading ? '...' : totalApplications}
                        </p>
                        <span>Received from students</span>
                    </div>

                    <div className="teacher-card">
                        <h3>Pending Requests</h3>
                        <p className="teacher-number">
                            {loading ? '...' : pendingApplications}
                        </p>
                        <span>Require your attention</span>
                    </div>

                    {/* <div className="teacher-card">
                        <h3>Approved</h3>
                        <p className="teacher-number">
                            {loading ? '...' : approvedApplications}
                        </p>
                        <span>Successfully processed</span>
                    </div> */}

                </section>

                {/* Recent Applications */}
                <section className="teacher-applications">
                    <h2>Recent Student Applications</h2>
                    {!loading && !error && applications.length > 0 && <div className="application-filters" role="search" aria-label="Filter applications">
                        <label>Search<input name="search" value={filters.search} onChange={updateFilter} placeholder="Subject, description, student" /></label>
                        <label>Status<select name="status" value={filters.status} onChange={updateFilter}><option value="">All statuses</option>{['Pending', 'Approved', 'Rejected'].map(value => <option key={value}>{value}</option>)}</select></label>
                        <label>Application type<select name="type" value={filters.type} onChange={updateFilter}><option value="">All types</option>{[...new Set(applications.map(app => app.application_type).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></label>
                        <label>Urgency<select name="urgency" value={filters.urgency} onChange={updateFilter}><option value="">All urgency levels</option>{[...new Set(applications.map(app => app.urgency).filter(Boolean))].sort().map(value => <option key={value}>{value}</option>)}</select></label>
                        <label>From date<input type="date" name="fromDate" value={filters.fromDate} onChange={updateFilter} /></label>
                        <label>To date<input type="date" name="toDate" value={filters.toDate} onChange={updateFilter} /></label>
                        {hasFilters && <button type="button" className="application-filter-clear" onClick={() => setFilters({ search: '', status: '', type: '', urgency: '', fromDate: '', toDate: '' })}>Clear filters</button>}
                    </div>}

                    {loading ? (
                        <p>Loading applications...</p>
                    ) : error ? (
                        <p>{error}</p>
                    ) : applications.length === 0 ? (
                        <p>No applications assigned to you yet.</p>
                    ) : filteredApplications.length === 0 ? (
                        <p className="application-filter-empty">No applications match your search and filters. Adjust or clear the filters to see applications.</p>
                    ) : (
                        <table>
                            <thead>
                                <tr>
                                    <th>Student</th>
                                    <th>Application Type</th>
                                    <th>Date</th>
                                    <th>Status</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredApplications.map(app => (
                                    <tr key={app.id}>
                                        <td>
                                            <Link className="teacher-application-link" to={`/tdashboard/applications/${app.id}`}>
                                                {app.students?.full_name || 'Student'}
                                            </Link>
                                        </td>

                                        <td>{app.application_type}</td>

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
                                            <span className={`teacher-status ${app.status.toLowerCase()}`}>
                                                {app.status}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}

                    <Link to="/teacher" className="teacher-view-btn">
                        View Applications
                    </Link>
                </section>

            </main>
        </div>
    );
}

export default TDashboard;
