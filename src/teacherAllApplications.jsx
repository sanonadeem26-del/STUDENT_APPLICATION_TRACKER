import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import uetLogo from './assets/logo.png';
import './tdashboard.css';

function normalizeUrgency(value) {
    const urgency = (value || 'Normal').trim().toLowerCase();
    if (['high', 'urgent', 'high urgency'].includes(urgency)) return 'High';
    if (['low', 'low urgency'].includes(urgency)) return 'Low';
    if (['normal', 'moderate', 'moderately urgent', 'medium'].includes(urgency)) return 'Normal';
    return value || 'Normal';
}

function TeacherAllApplications() {
    const navigate = useNavigate();
    const [applications, setApplications] = useState([]);
    const [teacherName, setTeacherName] = useState('Teacher');
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('all');
    const [type, setType] = useState('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        async function load() {
            try {
                const { data: { user }, error: authError } = await supabase.auth.getUser();
                if (authError) throw authError;
                if (!user) { navigate('/teacher', { replace: true }); return; }
                const { data: teacher, error: teacherError } = await supabase
                    .from('teachers')
                    .select('full_name')
                    .eq('id', user.id)
                    .maybeSingle();
                if (teacherError) throw teacherError;
                if (!teacher) { navigate('/teacher', { replace: true }); return; }

                const allApplications = [];
                const pageSize = 500;
                let from = 0;
                while (true) {
                    const { data, error: appsError } = await supabase
                        .from('applications')
                        .select('id, application_type, subject, content, urgency, created_at, status, assigned_to, student:students(full_name, student_number)')
                        .eq('assigned_to', user.id)
                        .order('created_at', { ascending: false })
                        .order('id', { ascending: false })
                        .range(from, from + pageSize - 1);
                    if (appsError) throw appsError;

                    const page = data || [];
                    allApplications.push(...page);
                    if (page.length < pageSize) break;
                    from += pageSize;
                }

                if (active) {
                    setTeacherName(teacher.full_name || 'Teacher');
                    setApplications(allApplications);
                }
            } catch (loadError) {
                if (active) setError(loadError.message || 'Could not load assigned applications.');
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        return () => { active = false; };
    }, [navigate]);

    const filtered = useMemo(() => applications.filter(app => {
        const query = search.trim().toLowerCase();
        const statusValue = (app.status || 'pending').toLowerCase();
        const matchesStatus = status === 'all' || statusValue === status;
        const matchesSearch = !query || [app.subject, app.application_type, app.student?.full_name, app.student?.student_number]
            .some(value => String(value || '').toLowerCase().includes(query));
        const matchesType = type === 'all' || app.application_type === type;
        return matchesStatus && matchesSearch && matchesType;
    }), [applications, search, status, type]);

    const applicationTypes = [...new Set(applications.map(app => app.application_type).filter(Boolean))].sort();

    async function logout() {
        await supabase.auth.signOut({ scope: 'local' });
        navigate('/teacher', { replace: true });
    }

    if (loading) return <div className="teacher-loading">Loading all applications…</div>;

    return <div className="teacher-dashboard">
        <aside className="teacher-sidebar">
            <div className="teacher-brand"><img src={uetLogo} alt="UET Logo" /><div><h2>UET Portal</h2><span>Teacher Panel</span></div></div>
            <nav className="teacher-nav">
                <Link to="/tdashboard" className="teacher-nav-link"><span>▦</span> Dashboard</Link>
                <Link to="/tdashboard/all-applications" className="teacher-nav-link active"><span>▤</span> Applications</Link>
            </nav>
            <div className="teacher-sidebar-bottom"><button type="button" className="teacher-logout" onClick={logout}><span>↪</span> Logout</button></div>
        </aside>
        <main className="teacher-main">
            <header className="teacher-header"><div><p className="teacher-welcome-label">Teacher Panel</p><h1>All Applications</h1><p>All applications assigned to {teacherName}.</p></div></header>
            {error && <p className="teacher-message-error" role="alert">{error}</p>}
            <section className="teacher-card teacher-applications">
                <div className="teacher-filters teacher-filters-all-page">
                    <input type="search" placeholder="Search student or application..." value={search} onChange={event => setSearch(event.target.value)} />
                    <select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value)}>
                        <option value="all">All statuses</option><option value="pending">Pending / Unapproved</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
                    </select>
                    <select aria-label="Filter by application type" value={type} onChange={event => setType(event.target.value)}>
                        <option value="all">All application types</option>
                        {applicationTypes.map(value => <option key={value} value={value}>{value}</option>)}
                    </select>
                </div>
                <div className="teacher-table-wrapper">
                    <table className="teacher-table">
                        <thead><tr><th>Student</th><th>Application</th><th>Type</th><th>Date</th><th>Urgency</th><th>Status</th></tr></thead>
                        <tbody>
                            {filtered.map(app => <tr key={app.id}>
                                <td>{app.student?.full_name || 'Student'}</td>
                                <td className="teacher-subject">{app.subject || 'Untitled'}</td>
                                <td>{app.application_type || '—'}</td>
                                <td>{app.created_at ? new Date(app.created_at).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                                <td>{normalizeUrgency(app.urgency)}</td>
                                <td><span className={`teacher-status ${(app.status || 'pending').toLowerCase()}`}>{app.status || 'Pending'}</span></td>
                            </tr>)}
                            {!filtered.length && <tr><td colSpan="6" className="teacher-empty">No applications match your filters.</td></tr>}
                        </tbody>
                    </table>
                </div>
                <div className="teacher-table-footer">Showing {filtered.length} applications</div>
            </section>
        </main>
    </div>;
}

export default TeacherAllApplications;
