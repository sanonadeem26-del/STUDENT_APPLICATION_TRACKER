import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import uetLogo from './assets/logo.png';
import './admindashboard.css';
import './adminTeachers.css';

function AdminAllApplications() {
    const navigate = useNavigate();
    const [admin, setAdmin] = useState(null);
    const [applications, setApplications] = useState([]);
    const [teachers, setTeachers] = useState([]);
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        async function load() {
            try {
                const { data: { user }, error: authError } = await supabase.auth.getUser();
                if (authError) throw authError;
                if (!user) { navigate('/admin', { replace: true }); return; }
                const [adminResult, departmentAdminResult] = await Promise.all([
                    supabase.from('admins').select('id, full_name').eq('id', user.id).maybeSingle(),
                    supabase.from('department_admins').select('department').eq('id', user.id).maybeSingle(),
                ]);
                if (adminResult.error) throw adminResult.error;
                if (departmentAdminResult.error) throw departmentAdminResult.error;
                if (!adminResult.data || !departmentAdminResult.data) { navigate('/admin', { replace: true }); return; }
                const adminData = { ...adminResult.data, department: departmentAdminResult.data.department };
                const [{ data: students, error: studentsError }, { data: teacherData, error: teachersError }] = await Promise.all([
                    supabase.from('students').select('id, full_name, student_number, department').eq('department', adminData.department),
                    supabase.from('teachers').select('id, full_name, department').eq('department', adminData.department).order('full_name'),
                ]);
                if (studentsError) throw studentsError;
                if (teachersError) throw teachersError;
                const studentMap = Object.fromEntries((students || []).map(student => [student.id, student]));
                const ids = Object.keys(studentMap);
                let rows = [];
                if (ids.length) {
                    const { data, error: appsError } = await supabase.from('applications').select('*').in('student_id', ids).order('created_at', { ascending: false });
                    if (appsError) throw appsError;
                    rows = (data || []).map(app => ({ ...app, student: studentMap[app.student_id] || null }));
                }
                if (active) { setAdmin(adminData); setApplications(rows); setTeachers(teacherData || []); }
            } catch (loadError) {
                if (active) setError(loadError.message || 'Could not load applications.');
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        return () => { active = false; };
    }, [navigate]);

    const visibleApplications = useMemo(() => applications.filter(app => {
        const query = search.trim().toLowerCase();
        const matchesStatus = status === 'all' || (app.status || 'pending').toLowerCase() === status;
        const matchesSearch = !query || [app.subject, app.application_type, app.student?.full_name, app.student?.student_number]
            .some(value => String(value || '').toLowerCase().includes(query));
        return matchesStatus && matchesSearch;
    }), [applications, search, status]);

    async function logout() {
        await supabase.auth.signOut({ scope: 'local' });
        navigate('/admin', { replace: true });
    }

    if (loading) return <main className="admin-loading-page">Loading all applications…</main>;

    return <div className="admin-layout">
        <aside className="admin-sidebar">
            <div className="admin-brand"><img className="admin-teacher-logo" src={uetLogo} alt="UET Lahore" /><div><h2>UET Lahore</h2><span>Department Admin</span></div></div>
            <div className="admin-profile"><div className="admin-avatar">{admin?.full_name?.[0] || 'A'}</div><div><strong>{admin?.full_name}</strong><span>Department Admin</span></div></div>
            <nav className="admin-navigation">
                <Link to="/admin/dashboard"><span>▦</span> Recent Applications</Link>
                <Link to="/admin/applications" className="active"><span>▤</span> All Applications</Link>
                <Link to="/admin/teachers"><span>♙</span> Teachers</Link>
                <Link to="/admin/dashboard" state={{ openAdminNameEditor: true }}><span>♙</span> Profile</Link>
            </nav>
            <button className="admin-logout" onClick={logout}>↪ Logout</button>
        </aside>
        <main className="admin-main">
            <header className="admin-topbar"><div><h1>All Applications</h1><p>{admin?.department} Department · {applications.length} total</p></div></header>
            {error && <div className="admin-error" role="alert">{error}</div>}
            <section className="admin-section">
                <div className="admin-toolbar">
                    <input type="search" placeholder="Search student or application..." value={search} onChange={event => setSearch(event.target.value)} />
                    <select aria-label="Filter applications by status" value={status} onChange={event => setStatus(event.target.value)}>
                        <option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
                    </select>
                </div>
                <div className="admin-table-wrapper">
                    <table className="admin-table">
                        <thead><tr><th>Student</th><th>Application</th><th>Submitted</th><th>Status</th><th>Assigned Teacher</th></tr></thead>
                        <tbody>
                            {visibleApplications.map(app => <tr key={app.id}>
                                <td><strong>{app.student?.full_name || 'Unknown student'}</strong><small>{app.student?.student_number || 'No student ID'}</small></td>
                                <td><strong>{app.subject || 'Untitled application'}</strong><small>{app.application_type || 'Application'}</small></td>
                                <td>{app.created_at ? new Date(app.created_at).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                                <td><span className={`admin-status ${(app.status || 'pending').toLowerCase()}`}>{app.status || 'Pending'}</span></td>
                                <td>{teachers.find(teacher => teacher.id === app.assigned_to)?.full_name || 'Not assigned'}</td>
                            </tr>)}
                            {!visibleApplications.length && <tr><td colSpan="5" className="admin-empty">No applications match this search or status.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </section>
        </main>
    </div>;
}

export default AdminAllApplications;
